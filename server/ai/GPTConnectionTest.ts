import { AIServiceError, readResponse, responseCall } from './OpenAIGateway';
import type { ResponseClient } from './AIProvider';
import { productionGPTClient, GPT_MODEL } from './OpenAICompatibleProvider';
import { aiRequestTimeoutMs } from './config';

const connectionSchema = {
  type: 'object',
  properties: {
    connected: { type: 'boolean' },
    model: { type: 'string' },
  },
  required: ['connected', 'model'],
  additionalProperties: false,
};

export async function runGPTConnectionTest(
  clientFactory: () => ResponseClient = productionGPTClient,
  timeoutMs = aiRequestTimeoutMs(),
) {
  const began = Date.now();
  const response = await responseCall(
    clientFactory(),
    {
      instructions:
        '这是一次最小连接验收。只返回符合 JSON Schema 的 JSON：connected 必须为 true，model 必须严格等于 gpt-6.1-sol。不要提供其他文字。',
      input: '请确认 GPT API 已收到请求并能按指定 JSON Schema 返回结果。',
      max_output_tokens: 192,
      text: {
        format: {
          type: 'json_schema',
          name: 'gpt_connection_check',
          strict: true,
          schema: connectionSchema,
        },
      },
    },
    AbortSignal.timeout(timeoutMs),
  );

  let parsed: unknown;
  try {
    parsed = JSON.parse(readResponse(response).text);
  } catch {
    throw new AIServiceError('invalid_output', 'GPT 连接测试未返回有效 JSON。');
  }
  const value = parsed as { connected?: unknown; model?: unknown };
  if (response.model !== GPT_MODEL || value.connected !== true || value.model !== GPT_MODEL) {
    throw new AIServiceError('invalid_output', 'GPT 连接测试返回的模型或结构不匹配。');
  }

  return {
    ok: true as const,
    provider: 'openai-compatible',
    model: response.model,
    responseId: response.id ?? null,
    usage: response.usage ?? null,
    durationMs: Date.now() - began,
    transportDiagnostic: response.transportDiagnostic ?? null,
  };
}
