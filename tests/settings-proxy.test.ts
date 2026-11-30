import { createServer as createHTTPServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServer as createViteServer } from 'vite';
import { afterEach, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app } from '../server/app';
import { apiProxy } from '../vite.config';
import { readSettingsResponse, settingsFailureMessage } from '../src/services/settingsClient';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('preserves Host through the actual Vite proxy and still rejects foreign origins', async () => {
  vi.stubEnv('AI_MODEL', 'gpt-6.1-sol');
  vi.stubEnv('AI_PROVIDER', 'openai-compatible');
  vi.stubEnv('OPENAI_NEXT_API_KEY', 'mock-private-key');
  const backend = createHTTPServer(app);
  await new Promise<void>(resolve => backend.listen(0, '127.0.0.1', resolve));
  const port = (backend.address() as AddressInfo).port;
  const vite = await createViteServer({
    configFile: false,
    logLevel: 'silent',
    server: {
      host: '127.0.0.1',
      port: 0,
      hmr: false,
      watch: { ignored: ['**'] },
      proxy: { '/api': { ...apiProxy, target: `http://127.0.0.1:${port}` } },
    },
  });
  try {
    await vite.listen();
    const front = (vite.httpServer!.address() as AddressInfo).port;
    const url = `http://127.0.0.1:${front}`;
    expect(apiProxy.changeOrigin).toBe(false);
    const valid = await fetch(`${url}/api/settings`, {
      method: 'PATCH',
      headers: { Origin: url, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-6.1-sol', tavilyKey: '', clearSearch: false }),
    });
    expect(valid.status).toBe(200);
    expect(await valid.text()).not.toContain('mock-private-key');
    const invalid = await fetch(`${url}/api/settings`, {
      method: 'PATCH',
      headers: { Origin: 'https://foreign.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-6.1-sol' }),
    });
    expect(invalid.status).toBe(403);
  } finally {
    await vite.close();
    await new Promise<void>((resolve, reject) => backend.close(error => error ? reject(error) : resolve()));
  }
});

it('shows actual Chinese API errors including HTTP status instead of replacing them', async () => {
  await expect(readSettingsResponse(new Response(JSON.stringify({ error: '请求来源不受支持。' }), { status: 403 }))).rejects.toThrow('请求来源不受支持。（HTTP 403）');
  await expect(readSettingsResponse(new Response(JSON.stringify({ error: '模型密钥仅允许在服务端设置。' }), { status: 400 }))).rejects.toThrow('模型密钥仅允许在服务端设置。');
  expect(settingsFailureMessage(new TypeError('Failed to fetch'))).toContain('本机配置服务');
});

it('keeps invalid upstream content readable as a Chinese configuration error', async () => {
  await expect(readSettingsResponse(new Response('<html>bad proxy</html>', { status: 502 }))).rejects.toThrow('服务端未返回有效配置数据');
});

it('never returns or logs credentials and never writes them to browser storage', async () => {
  vi.stubEnv('OPENAI_NEXT_API_KEY', 'private-mock-model-key');
  vi.stubEnv('TAVILY_API_KEY', 'private-mock-search-key');
  vi.stubEnv('AI_PROVIDER', 'openai-compatible');
  vi.stubEnv('AI_MODEL', 'gpt-6.1-sol');
  const output = vi.spyOn(console, 'log').mockImplementation(() => {});
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const storage = vi.fn();
  vi.stubGlobal('localStorage', { setItem: storage });
  const result = await request(app).patch('/api/settings').send({ model: 'gpt-6.1-sol' });
  expect(result.status).toBe(200);
  await readSettingsResponse(new Response(result.text));
  expect(result.text).not.toContain('private-mock');
  expect(JSON.stringify([...output.mock.calls, ...errors.mock.calls])).not.toContain('private-mock');
  expect(storage).not.toHaveBeenCalled();
  expect(result.body).toMatchObject({ legacySearchProvider: 'Tavily', nativeSearchConfigured: false });
});
