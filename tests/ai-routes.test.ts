import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createAIRouter } from '../server/ai/routes';
import { DecisionIntelligenceService } from '../server/ai/DecisionIntelligenceService';
import { OpenAICompatibleProvider } from '../server/ai/OpenAICompatibleProvider';
import { aiInput, mockAI } from './ai-fixtures';
import { scenarioContext } from '../src/services/decision/scenarioContext';
import { SimulationEngine } from '../src/simulation/engine/SimulationEngine';
import { DEFAULT_CONFIG } from '../src/types/simulation';

beforeEach(() => {
  vi.stubEnv('OPENAI_NEXT_API_KEY', '');
  vi.stubEnv('AI_PROVIDER', 'openai-compatible');
  vi.stubEnv('AI_MODEL', 'gpt-6.1-sol');
  vi.stubEnv('AI_API_BASE_URL', 'https://api.openai-next.com/v1');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const testApp = (service = new DecisionIntelligenceService()) =>
  express().use('/api/ai', express.json({ limit: '2mb' }), createAIRouter(service));

it('reports configured status without claiming an untested GPT connection', async () => {
  vi.stubEnv('OPENAI_NEXT_API_KEY', 'never-return-secret');
  const response = await request(testApp()).get('/api/ai/status');
  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({
    configured: true,
    provider: 'openai-compatible',
    model: 'gpt-6.1-sol',
    configurationValid: true,
    providerReachable: null,
    availability: 'not_verified',
  });
  expect(response.text).not.toContain('never-return-secret');
});

it('runs the explicit GPT connection-test endpoint using one Chat Completions request', async () => {
  vi.stubEnv('OPENAI_NEXT_API_KEY', 'mock-gpt-key');
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    const sent = JSON.parse(String(init?.body));
    expect(sent.model).toBe('gpt-6.1-sol');
    expect(sent.response_format.json_schema.strict).toBe(true);
    return new Response(JSON.stringify({
      id: 'chatcmpl-test',
      model: 'gpt-6.1-sol',
      choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '{"connected":true,"model":"gpt-6.1-sol"}' } }],
      usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
    }), { headers: { 'content-type': 'application/json', 'x-request-id': 'gateway-test-id' } });
  });
  vi.stubGlobal('fetch', fetcher);
  const response = await request(testApp()).post('/api/ai/connection-test').send({});
  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({ ok: true, provider: 'openai-compatible', model: 'gpt-6.1-sol', usage: { total_tokens: 30 } });
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url, init] = fetcher.mock.calls[0];
  expect(String(url)).toBe('https://api.openai-next.com/v1/chat/completions');
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer mock-gpt-key');
});

it('connects HTTP analyze, validate, explicit approval and actual engine receipt in local demo', async () => {
  const app = testApp(), input = await aiInput();
  const analysis = await request(app).post('/api/ai/analyze-event').send(input);
  expect(analysis.status).toBe(200);
  expect(analysis.body.mode).toBe('LOCAL_DEMO');
  const validation = await request(app).post('/api/ai/decisions/add-lane/validate').send({ ...input, analysisId: analysis.body.analysisId });
  expect(validation.status).toBe(200);
  expect(validation.body.ok).toBe(true);
  const body = { ...input, analysisId: analysis.body.analysisId, validationToken: validation.body.validationToken, confirmed: true, operator: '本机验收' };
  const denied = await request(app).post('/api/ai/decisions/add-lane/apply').send({ ...body, confirmed: false });
  expect(denied.status).toBe(409);
  expect(denied.body.error.code).toBe('confirmation_required');
  const applied = await request(app).post('/api/ai/decisions/add-lane/apply').send(body);
  expect(applied.status).toBe(200);
  expect(applied.body.checkpoint.frame.extraLane).toBe(true);
  expect(applied.body.action.status).toBe('applied');
  expect(applied.body.afterMetrics).toEqual(SimulationEngine.fromCheckpoint(applied.body.checkpoint).metrics());
});

it('rejects foreign-origin AI calls before invoking a provider', async () => {
  vi.stubEnv('OPENAI_NEXT_API_KEY', 'mock');
  const { client, create } = mockAI();
  const response = await request(testApp(new DecisionIntelligenceService(() => client)))
    .post('/api/ai/analyze-event')
    .set('Origin', 'https://foreign.example')
    .send(await aiInput());
  expect(response.status).toBe(403);
  expect(create).not.toHaveBeenCalled();
});

it('rejects unsupported request fields and unknown decision IDs', async () => {
  const app = testApp(), input = await aiInput();
  expect((await request(app).post('/api/ai/analyze-event').send({ ...input, arbitraryCode: 'mutateWorld()' })).status).toBe(400);
  const response = await request(app).post('/api/ai/decisions/arbitrary-code/validate')
    .send({ ...input, analysisId: '00000000-0000-4000-8000-000000000000' });
  expect(response.status).toBe(404);
});

it('enforces bounded analysis rate without silently falling back to LIVE AI', async () => {
  const app = testApp(), input = await aiInput();
  for (let i = 0; i < 5; i++) expect((await request(app).post('/api/ai/analyze-event').send(input)).status).toBe(200);
  const limited = await request(app).post('/api/ai/analyze-event').send(input);
  expect(limited.status).toBe(429);
  expect(limited.body.mode).toBe('LOCAL_DEMO');
  expect(limited.body.error.code).toBe('rate_limit');
});

it('uses the GPT Chat Completions adapter with a mock response and no real network', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
    id: 'chatcmpl-mock',
    model: 'gpt-6.1-sol',
    choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '{"answer":"mock"}' } }],
    usage: { prompt_tokens: 2, completion_tokens: 3, total_tokens: 5 },
  }), { headers: { 'content-type': 'application/json' } }));
  const provider = new OpenAICompatibleProvider({
    model: 'gpt-6.1-sol',
    apiKey: 'mock-sdk-key',
    apiBaseURL: 'https://example.test/v1',
  }, fetcher);
  const schema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'], additionalProperties: false };
  const response = await provider.create({
    model: 'gpt-6.1-sol',
    input: 'mock transport only',
    text: { format: { type: 'json_schema', name: 'test', strict: true, schema } },
  }, { signal: AbortSignal.timeout(1000) });
  expect(response.id).toBe('chatcmpl-mock');
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url, init] = fetcher.mock.calls[0];
  expect(String(url)).toBe('https://example.test/v1/chat/completions');
  expect(JSON.parse(String(init?.body))).toMatchObject({ model: 'gpt-6.1-sol', response_format: { json_schema: { strict: true } } });
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer mock-sdk-key');
});

it('does not send operator names or action narratives to the model context', () => {
  const engine = new SimulationEngine(DEFAULT_CONFIG);
  engine.step(70);
  const action = engine.requestAction('add-lane', { reasoning: 'private-narrative-not-needed' });
  engine.confirmAction(action.actionId, 'private-operator-name', true);
  const context = scenarioContext(engine, 'campus', 'version');
  expect(JSON.stringify(context)).not.toContain('private-operator-name');
  expect(JSON.stringify(context)).not.toContain('private-narrative-not-needed');
  expect(context.closedZones).toBeNull();
});
