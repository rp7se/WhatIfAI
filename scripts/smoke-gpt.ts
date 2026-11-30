import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { runGPTConnectionTest } from '../server/ai/GPTConnectionTest';
import { classifyError } from '../server/ai/OpenAIGateway';
import { publicTransportDiagnostic } from '../server/ai/TransportDiagnostic';

const directory = 'artifacts/gpt-live-acceptance';
await mkdir(directory, { recursive: true });
const startedAt = new Date().toISOString();
let report: Record<string, unknown>;

try {
  const result = await runGPTConnectionTest();
  report = {
    status: 'PASS',
    realAPI: true,
    startedAt,
    provider: result.provider,
    model: result.model,
    responseId: result.responseId,
    usage: result.usage,
    durationMs: result.durationMs,
    transportDiagnostic: result.transportDiagnostic
      ? publicTransportDiagnostic(result.transportDiagnostic)
      : null,
    decisionAnalysis: false,
    approved: false,
    executed: false,
  };
} catch (error) {
  const failure = classifyError(error);
  const transport = failure.transportDiagnostic;
  report = {
    status: 'FAIL',
    realAPI: true,
    startedAt,
    code: failure.code,
    message: failure.message,
    statusCode: failure.status,
    retryable: failure.retryable,
    transportDiagnostic: transport ? publicTransportDiagnostic(transport) : null,
    usage: null,
    billing: 'UNKNOWN',
    upstreamCompletion: 'UNKNOWN',
    decisionAnalysis: false,
    approved: false,
    executed: false,
  };
}

const file = `${directory}/connection-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
await writeFile(file, JSON.stringify(report, null, 2), { flag: 'wx' });
console.log(JSON.stringify(report, null, 2));
if (report.status !== 'PASS') process.exitCode = 1;
