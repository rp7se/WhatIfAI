import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

// An allowlisted projection only. Never retain a request body, headers, error
// message/cause, response text, credentials or SDK debug logs.
export type TransportDiagnostic = {
  correlationId: string;
  durationMs: number;
  fetchAttempts: number;
  httpStatus: number | null;
  providerRequestId: string;
  responseId: string;
  phase: 'created' | 'fetch_started' | 'headers_received' | 'body_parsed' | 'failed';
  callerAborted: boolean;
  abortKind: 'USER' | 'DEADLINE' | 'UNSPECIFIED' | null;
  networkAbortObserved: boolean;
  networkFailureKind: 'CONNECT_TIMEOUT' | 'FETCH_ABORT' | 'FETCH_FAILURE' | null;
  phaseAtFailure: string | null;
  failureKind: 'HTTP_ERROR' | 'SDK_TIMEOUT' | 'SIGNAL_TIMEOUT' | 'CALLER_ABORT' | 'CONNECTION_ERROR' | 'INVALID_RESPONSE' | null;
  usage: 'KNOWN' | 'UNKNOWN';
  billing: 'UNKNOWN';
  upstreamCompletion: 'UNKNOWN';
};

const active = new AsyncLocalStorage<{ diagnostic: TransportDiagnostic; cleanup: (() => void)[] }>();

const abortKind = (signal: AbortSignal): TransportDiagnostic['abortKind'] =>
  !signal.aborted
    ? null
    : signal.reason?.name === 'TimeoutError'
      ? 'DEADLINE'
      : signal.reason?.name === 'AbortError'
        ? 'USER'
        : 'UNSPECIFIED';

export const safeRequestId = (value: unknown, secrets: string[] = []) =>
  typeof value === 'string' &&
  /^[A-Za-z0-9_-]{1,160}$/.test(value) &&
  !/^sk-/i.test(value) &&
  !secrets.some((secret) => secret && value.includes(secret))
    ? value
    : 'NOT_AVAILABLE';

export function publicTransportDiagnostic(diagnostic: TransportDiagnostic): TransportDiagnostic {
  const choice = <T extends string>(value: unknown, values: readonly T[]): T | null =>
    values.includes(value as T) ? (value as T) : null;
  const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0);

  return {
    correlationId: safeRequestId(diagnostic.correlationId),
    durationMs: number(diagnostic.durationMs),
    fetchAttempts: Math.floor(number(diagnostic.fetchAttempts)),
    httpStatus:
      typeof diagnostic.httpStatus === 'number' &&
      Number.isInteger(diagnostic.httpStatus) &&
      diagnostic.httpStatus >= 100 &&
      diagnostic.httpStatus <= 599
        ? diagnostic.httpStatus
        : null,
    providerRequestId: safeRequestId(diagnostic.providerRequestId),
    responseId: safeRequestId(diagnostic.responseId),
    phase: choice(diagnostic.phase, ['created', 'fetch_started', 'headers_received', 'body_parsed'] as const) ?? 'failed',
    phaseAtFailure: choice(diagnostic.phaseAtFailure, ['created', 'fetch_started', 'headers_received', 'body_parsed', 'failed'] as const),
    callerAborted: diagnostic.callerAborted === true,
    networkAbortObserved: diagnostic.networkAbortObserved === true,
    abortKind: choice(diagnostic.abortKind, ['USER', 'DEADLINE', 'UNSPECIFIED'] as const),
    networkFailureKind: choice(diagnostic.networkFailureKind, ['CONNECT_TIMEOUT', 'FETCH_ABORT', 'FETCH_FAILURE'] as const),
    failureKind: choice(diagnostic.failureKind, ['HTTP_ERROR', 'SDK_TIMEOUT', 'SIGNAL_TIMEOUT', 'CALLER_ABORT', 'CONNECTION_ERROR', 'INVALID_RESPONSE'] as const),
    usage: diagnostic.usage === 'KNOWN' ? 'KNOWN' : 'UNKNOWN',
    billing: 'UNKNOWN',
    upstreamCompletion: 'UNKNOWN',
  };
}

export function observedFetch(fetcher: typeof fetch, secrets: string[] = []): typeof fetch {
  return async (input, init) => {
    const scope = active.getStore();
    const diagnostic = scope?.diagnostic;
    if (diagnostic) {
      diagnostic.fetchAttempts++;
      diagnostic.phase = 'fetch_started';
    }

    const onAbort = () => {
      if (diagnostic) diagnostic.networkAbortObserved = true;
    };
    if (init?.signal?.aborted) onAbort();
    init?.signal?.addEventListener('abort', onAbort, { once: true });
    const cleanup = () => init?.signal?.removeEventListener('abort', onAbort);
    scope?.cleanup.push(cleanup);

    try {
      const response = await fetcher(input, init);
      if (diagnostic) {
        diagnostic.httpStatus = response.status;
        diagnostic.providerRequestId = safeRequestId(
          response.headers.get('request-id') ?? response.headers.get('x-request-id'),
          secrets,
        );
        diagnostic.phase = 'headers_received';
      }
      return response;
    } catch (error) {
      const value = error as { name?: string; cause?: { code?: string } };
      if (diagnostic) {
        diagnostic.networkFailureKind =
          value?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT'
            ? 'CONNECT_TIMEOUT'
            : value?.name === 'AbortError'
              ? 'FETCH_ABORT'
              : 'FETCH_FAILURE';
      }
      throw error;
    } finally {
      if (!scope) cleanup();
    }
  };
}

export async function traceTransport<T extends { id?: string; usage?: unknown; transportDiagnostic?: TransportDiagnostic }>(
  signal: AbortSignal,
  operation: () => Promise<T>,
  secrets: string[] = [],
): Promise<T & { transportDiagnostic: TransportDiagnostic }> {
  const began = Date.now();
  const diagnostic: TransportDiagnostic = {
    correlationId: randomUUID(),
    durationMs: 0,
    fetchAttempts: 0,
    httpStatus: null,
    providerRequestId: 'NOT_AVAILABLE',
    responseId: 'NOT_AVAILABLE',
    phase: 'created',
    callerAborted: signal.aborted,
    abortKind: abortKind(signal),
    networkAbortObserved: false,
    networkFailureKind: null,
    phaseAtFailure: null,
    failureKind: null,
    usage: 'UNKNOWN',
    billing: 'UNKNOWN',
    upstreamCompletion: 'UNKNOWN',
  };
  const onAbort = () => {
    diagnostic.callerAborted = true;
    diagnostic.abortKind = abortKind(signal);
  };
  signal.addEventListener('abort', onAbort, { once: true });

  const cleanup: (() => void)[] = [];
  return active.run({ diagnostic, cleanup }, async () => {
    try {
      const result = await operation();
      // Some custom transports ignore AbortSignal. Never admit a late response.
      if (signal.aborted) {
        const error = new Error('Cancelled');
        error.name = 'APIUserAbortError';
        throw error;
      }
      diagnostic.phase = 'body_parsed';
      diagnostic.responseId = safeRequestId(result.id, secrets);
      diagnostic.usage = result.usage ? 'KNOWN' : 'UNKNOWN';
      diagnostic.durationMs = Date.now() - began;
      return Object.assign(result, { transportDiagnostic: { ...diagnostic } });
    } catch (error) {
      const value = error as {
        name?: string;
        status?: number;
        request_id?: string;
        transportDiagnostic?: TransportDiagnostic;
      };
      if (value?.request_id) diagnostic.providerRequestId = safeRequestId(value.request_id, secrets);
      const sdkTimedOut = diagnostic.networkAbortObserved && !diagnostic.callerAborted;
      diagnostic.failureKind = signal.aborted
        ? diagnostic.abortKind === 'DEADLINE'
          ? 'SIGNAL_TIMEOUT'
          : 'CALLER_ABORT'
        : sdkTimedOut
          ? 'SDK_TIMEOUT'
          : diagnostic.httpStatus !== null && diagnostic.httpStatus >= 400
            ? 'HTTP_ERROR'
            : value?.name?.includes('Timeout')
              ? 'SDK_TIMEOUT'
              : value?.name?.includes('Connection')
                ? 'CONNECTION_ERROR'
                : 'INVALID_RESPONSE';
      diagnostic.phaseAtFailure = diagnostic.phase;
      diagnostic.phase = 'failed';
      diagnostic.durationMs = Date.now() - began;
      if (error && typeof error === 'object') {
        Object.assign(error, { transportDiagnostic: { ...diagnostic } });
      }
      throw error;
    } finally {
      signal.removeEventListener('abort', onAbort);
      for (const dispose of cleanup) dispose();
    }
  });
}
