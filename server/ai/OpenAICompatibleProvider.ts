import { createHash } from 'node:crypto';
import OpenAI from 'openai';
import type { ResponseClient, ProviderRequest, ResponseEnvelope, ProviderStatus } from './AIProvider';
import { AIServiceError } from './AIProvider';
import { observedFetch, traceTransport } from './TransportDiagnostic';
import { aiConfig, aiRequestTimeoutMs } from './config';
import { DEFAULT_GPT_API_BASE_URL, DEFAULT_GPT_PROVIDER } from '../../src/config/ai';

export const GPT_MODEL = 'gpt-6.1-sol';

export function canonicalGPTModel(value: string) {
  if (!['GPT-6.1 Sol', GPT_MODEL].includes(value)) {
    throw new AIServiceError('model_unavailable', '生产模型仅允许 GPT-6.1 Sol。', 503);
  }
  return GPT_MODEL;
}

export type GPTConfiguration = {
  model: string;
  apiKey: string;
  apiBaseURL: string;
  timeoutMs?: number;
};

export function resolveGPTApiBaseURL() {
  const configured = process.env.AI_API_BASE_URL || process.env.AI_BASE_URL || DEFAULT_GPT_API_BASE_URL;
  const normalized = configured.trim().replace(/\/+$/, '');
  return normalized.endsWith('/v1') ? normalized : `${normalized}/v1`;
}

type GPTRuntimeState = {
  fingerprint: string;
  reachable: boolean | null;
  lastRequestSucceeded: boolean | null;
  lastLatencyMs: number | null;
};
let runtimeState: GPTRuntimeState | null = null;

function currentFingerprint() {
  const config = aiConfig();
  return createHash('sha256')
    .update(JSON.stringify([config.apiKey, config.provider, config.model, resolveGPTApiBaseURL()]))
    .digest('hex');
}

function currentState(): GPTRuntimeState {
  const fingerprint = currentFingerprint();
  if (!runtimeState || runtimeState.fingerprint !== fingerprint) {
    runtimeState = {
      fingerprint,
      reachable: null,
      lastRequestSucceeded: null,
      lastLatencyMs: null,
    };
  }
  return runtimeState;
}

function recordGPTRequest(
  succeeded: boolean,
  durationMs: number,
  reachable: boolean,
) {
  const state = currentState();
  state.reachable = reachable;
  state.lastRequestSucceeded = succeeded;
  state.lastLatencyMs = durationMs;
}

export function gptProviderStatus(): ProviderStatus & {
  configurationValid: boolean;
  lastLatencyMs: number | null;
} {
  const config = aiConfig();
  const baseURL = resolveGPTApiBaseURL();
  const state = currentState();
  let modelValid = false;
  let urlValid = false;
  try {
    canonicalGPTModel(config.model);
    modelValid = true;
  } catch {
    modelValid = false;
  }
  try {
    urlValid = new URL(baseURL).protocol === 'https:';
  } catch {
    urlValid = false;
  }
  const configurationValid = config.provider === DEFAULT_GPT_PROVIDER && modelValid && urlValid;
  const configured = !!config.apiKey;
  const availability = !configured
    ? 'local_only'
    : !configurationValid
      ? 'unavailable'
      : state.lastRequestSucceeded === true
        ? 'verified'
        : state.reachable === false
          ? 'unavailable'
          : 'not_verified';

  return {
    configured,
    provider: config.provider,
    model: config.model,
    baseURL,
    mode: configured && configurationValid && state.lastRequestSucceeded === true ? 'LIVE_AI' : 'LOCAL_DEMO',
    providerReachable: configured && configurationValid ? state.reachable : null,
    availability,
    search: {
      modelCapability: 'documented_protocol_only',
      gatewayCapability: 'unavailable',
      lastRequestSucceeded: null,
      state: 'NOT_REQUESTED',
    },
    configurationValid,
    lastLatencyMs: state.lastLatencyMs,
  };
}

export class OpenAICompatibleProvider implements ResponseClient {
  private client: OpenAI;
  private model: string;

  constructor(config: GPTConfiguration, fetcher: typeof fetch = globalThis.fetch) {
    this.model = canonicalGPTModel(config.model);
    if (!config.apiKey) throw new AIServiceError('missing_key', '未配置服务端密钥。', 503);
    const url = new URL(config.apiBaseURL);
    if (url.protocol !== 'https:') throw new AIServiceError('invalid_context', 'API地址必须使用HTTPS。', 400);
    const timeout = config.timeoutMs ?? 45000;
    if (!Number.isInteger(timeout) || timeout < 45000 || timeout > 90000) {
      throw new AIServiceError('invalid_context', '超时配置无效。', 400);
    }
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.apiBaseURL,
      maxRetries: 0,
      timeout,
      fetch: observedFetch(fetcher, [config.apiKey]),
    });
  }

  create(params: ProviderRequest, options: { signal: AbortSignal }): Promise<ResponseEnvelope> {
    const began = Date.now();
    return (async () => {
      try {
        const response = await traceTransport(options.signal, async () => {
          if (params.tools?.length) {
            throw new AIServiceError('invalid_context', '当前 GPT 适配器不支持模型原生网页搜索工具；请使用本地知识库证据模式。', 400);
          }
          if (params.text?.format?.type !== 'json_schema') {
            throw new AIServiceError('invalid_context', '必须提供严格JSON Schema。', 400);
          }
          const schema = params.text.format.schema;
          const check = (value: any) => {
            if (!value || typeof value !== 'object') return;
            if (
              value.type === 'object' &&
              (value.additionalProperties !== false ||
                Object.keys(value.properties ?? {}).some((key) => !value.required?.includes(key)))
            ) {
              throw new AIServiceError('invalid_output', 'Wire Schema对象必须严格且属性全部必填。');
            }
            if (value.properties) Object.values(value.properties).forEach(check);
            if (value.items) check(value.items);
            for (const key of ['anyOf', 'oneOf', 'allOf']) value[key]?.forEach(check);
          };
          check(schema);

          const response = await this.client.chat.completions.create(
            {
              model: this.model,
              stream: false,
              messages: [
                { role: 'system', content: params.instructions ?? '' },
                { role: 'user', content: typeof params.input === 'string' ? params.input : JSON.stringify(params.input) },
              ],
              max_completion_tokens: params.max_output_tokens ?? 6500,
              response_format: {
                type: 'json_schema',
                json_schema: {
                  name: params.text.format.name,
                  strict: true,
                  schema,
                },
              },
              ...(params.reasoning?.effort ? { reasoning_effort: params.reasoning.effort } : {}),
            },
            { signal: options.signal },
          );

          if (options.signal.aborted) {
            throw new AIServiceError('cancelled', '请求已取消，拒绝迟到响应。', 499);
          }
          if (response.model !== this.model) throw new AIServiceError('invalid_output', '返回模型标识不一致。');
          const choice = response.choices[0];
          if (!choice) throw new AIServiceError('invalid_output', '缺少模型选择结果。');
          if (choice.message.refusal) throw new AIServiceError('refusal', '模型拒绝请求。');
          if (choice.finish_reason === 'length') throw new AIServiceError('incomplete', '模型输出达到长度限制。');
          if (choice.finish_reason === 'content_filter') throw new AIServiceError('refusal', '模型输出被内容安全策略拦截。');
          if (choice.finish_reason !== 'stop' || choice.message.tool_calls?.length || !choice.message.content) {
            throw new AIServiceError('invalid_output', '模型未正常结束或返回未授权工具调用。');
          }

          const usage = response.usage;
          return {
            id: response.id,
            model: response.model,
            status: 'completed',
            output: [{ type: 'message', content: [{ type: 'output_text', text: choice.message.content, annotations: [] }] }],
            usage: usage
              ? {
                  input_tokens: usage.prompt_tokens,
                  output_tokens: usage.completion_tokens,
                  total_tokens: usage.total_tokens,
                }
              : null,
          };
        });

        recordGPTRequest(true, Date.now() - began, true);
        return response;
      } catch (error) {
        const diagnostic = (error as { transportDiagnostic?: { fetchAttempts?: number; httpStatus?: number | null } })?.transportDiagnostic;
        if (diagnostic?.fetchAttempts) {
          recordGPTRequest(false, Date.now() - began, diagnostic.httpStatus !== null);
        }
        throw error;
      }
    })();
  }
}

export function productionGPTClient(): ResponseClient {
  const config = aiConfig();
  const model = canonicalGPTModel(config.model);
  const provider = config.provider;
  const baseURL = resolveGPTApiBaseURL();

  if (provider !== DEFAULT_GPT_PROVIDER || (process.env.AI_PROTOCOL && process.env.AI_PROTOCOL !== 'chat-completions')) {
    throw new AIServiceError('model_unavailable', 'GPT网关协议配置不符；请将 AI_PROVIDER 设置为 openai-compatible、AI_PROTOCOL 设置为 chat-completions。未发送请求。', 503);
  }

  return new OpenAICompatibleProvider({
    model,
    apiKey: config.apiKey,
    apiBaseURL: baseURL,
    timeoutMs: aiRequestTimeoutMs(),
  });
}
