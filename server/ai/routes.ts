import { publicTransportDiagnostic } from './TransportDiagnostic';
import { buildKnowledgeAudit } from './KnowledgeAuditService';
import { HANDAN_REGION } from '../../src/services/knowledge/policy';
import { Router } from 'express';
import { z } from 'zod';
import type { EngineCheckpoint } from '../../src/types/world';
import { DecisionIntelligenceService } from './DecisionIntelligenceService';
import { AIServiceError, classifyError } from './OpenAIGateway';
import { aiConfig } from './config';
import { gptProviderStatus } from './OpenAICompatibleProvider';
import { runGPTConnectionTest } from './GPTConnectionTest';
import { RegionSchema } from '../../src/types/evidence';
import { SUPPORTED_REGIONS } from '../../src/services/knowledge/policy';
import { readDecisionValidationRecord } from './decisionValidationRecord';

const base = {
  scenarioId: z.string().min(1).max(80),
  snapshotVersion: z.string().regex(/^[a-f0-9]{64}$/),
  checkpoint: z.custom<EngineCheckpoint>(v => !!v && typeof v === 'object'),
  region: RegionSchema.refine(r => SUPPORTED_REGIONS.some(s => s.code === r.code && s.name === r.name && s.level === r.level)).nullable().optional(),
  simulationId: z.string().uuid().optional(),
  snapshotTimestamp: z.iso.datetime().optional(),
  paused: z.boolean().optional(),
  contextHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  snapshotSequence: z.number().int().positive().optional(),
};
const analyzeInput = z.object({
  ...base,
  objective: z.string().min(1).max(400).optional(),
  localDemo: z.boolean().optional(),
  eventDescription: z.string().trim().max(1400).optional(),
  evidenceMode: z.enum(['local', 'native_search']).optional(),
  requestId: z.string().uuid().optional(),
  requireLive: z.boolean().optional(),
}).strict();
const validationInput = z.object({ ...base, analysisId: z.string().uuid() }).strict();
const applyInput = z.object({
  ...base,
  analysisId: z.string().uuid(),
  validationToken: z.string().uuid(),
  confirmed: z.boolean(),
  operator: z.string().trim().max(80),
}).strict();

export function createAIRouter(service = new DecisionIntelligenceService()) {
  const router = Router();
  const rates = new Map<string, { time: number; count: number }>();

  router.get('/validation-result', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await readDecisionValidationRecord(undefined, undefined, service.localKnowledge));
  });
  router.get('/status', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ ...gptProviderStatus(), reasoningEffort: aiConfig().effort, serviceAvailable: true });
  });
  router.get('/knowledge/audit', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const region = req.query.region === 'CN' ? null : req.query.region ? SUPPORTED_REGIONS.find(r => r.code === req.query.region) : HANDAN_REGION;
    if (req.query.region !== 'CN' && !region) {
      res.status(400).json({ error: '知识库地区参数无效。' });
      return;
    }
    try {
      res.json(await buildKnowledgeAudit(service.localKnowledge, region));
    } catch {
      res.status(503).json({ error: '无法完成知识库完整性核验；未将缺失资料标记为通过。' });
    }
  });
  router.get('/knowledge', async (req, res) => {
    try {
      const query = z.string().max(1400).parse(req.query.query ?? '');
      const region = req.query.region ? SUPPORTED_REGIONS.find(r => r.code === req.query.region) : null;
      if (req.query.region && !region) {
        res.status(400).json({ error: '知识库地区参数无效。' });
        return;
      }
      const corpus = await service.localKnowledge.load();
      res.json({ inventory: corpus.inventory, results: service.localKnowledge.search(corpus, query, region ?? null) });
    } catch {
      res.status(400).json({ error: '无法读取本地知识库，请检查资料清单。' });
    }
  });

  router.use((req, res, next) => {
    if (req.method !== 'POST') {
      next();
      return;
    }
    let sameOrigin = !req.get('origin');
    try {
      if (req.get('origin')) sameOrigin = new URL(req.get('origin')!).host === req.get('host');
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin || req.get('sec-fetch-site') === 'cross-site') {
      res.status(403).json({ mode: 'LOCAL_DEMO', error: { code: 'invalid_context', message: '拒绝跨站 AI 请求。', retryable: false } });
      return;
    }

    const kind = req.path === '/analyze-event'
      ? 'analyze'
      : req.path === '/snapshots/observe'
        ? 'observe'
        : req.path === '/connection-test'
          ? 'connection-test'
          : 'command';
    const key = `${req.ip}:${kind}`;
    const limit = kind === 'analyze' ? 5 : kind === 'observe' ? 90 : kind === 'connection-test' ? 3 : 30;
    const now = Date.now();
    const entry = rates.get(key);
    if (rates.size > 1000) {
      for (const [k, v] of rates) if (now - v.time > 60000) rates.delete(k);
    }
    if (!entry || now - entry.time >= 60000) rates.set(key, { time: now, count: 1 });
    else if (++entry.count > limit) {
      res.set('Retry-After', '60');
      res.status(429).json({ mode: 'LOCAL_DEMO', error: { code: 'rate_limit', message: '本机请求过于频繁，请稍后重试。', retryable: true } });
      return;
    }
    next();
  });

  const failure = (error: unknown, res: import('express').Response) => {
    const e = error instanceof z.ZodError
      ? new AIServiceError('invalid_context', '请求结构无效，请重新读取当前场景。', 400)
      : classifyError(error);
    res.status(e.status).json({
      mode: 'LOCAL_DEMO',
      error: { code: e.code, message: e.message, retryable: e.retryable },
      ...(e.requestDiagnostic ? { requestDiagnostic: e.requestDiagnostic } : {}),
      ...(e.transportDiagnostic ? { transportDiagnostic: publicTransportDiagnostic(e.transportDiagnostic) } : {}),
      ...(e.cachedEvidence ? { cachedEvidence: e.cachedEvidence } : {}),
      ...(e.executionFailure ? { executionFailure: e.executionFailure } : {}),
    });
  };

  router.post('/connection-test', async (_req, res) => {
    try {
      const result = await runGPTConnectionTest();
      res.set('Cache-Control', 'no-store');
      res.json(result);
    } catch (error) {
      failure(error, res);
    }
  });

  router.get('/requests/:requestId', (req, res) => {
    const id = z.string().uuid().safeParse(req.params.requestId);
    if (!id.success) {
      res.status(400).json({ error: '请求标识无效。' });
      return;
    }
    const record = service.progress(id.data);
    if (!record) {
      res.status(404).json({ error: '分析任务尚未创建或已过期。' });
      return;
    }
    res.json(record);
  });
  router.post('/requests/:requestId/cancel', (req, res) => {
    const id = z.string().uuid().safeParse(req.params.requestId);
    if (!id.success) {
      res.status(400).json({ error: '请求标识无效。' });
      return;
    }
    service.cancel(id.data);
    res.json({ status: 'CANCELLED' });
  });
  router.post('/snapshots/observe', async (req, res) => {
    try {
      res.json(await service.observe(z.object(base).strict().parse(req.body)));
    } catch (error) {
      failure(error, res);
    }
  });
  router.post('/analyze-event', async (req, res) => {
    try {
      const input = analyzeInput.parse(req.body);
      res.on('close', () => {
        if (!res.writableEnded && input.requestId) service.cancel(input.requestId);
      });
      res.json(await service.analyze(input, input.objective, input.localDemo));
    } catch (error) {
      if (!res.destroyed) failure(error, res);
    }
  });
  router.post('/decisions/:decisionId/validate', async (req, res) => {
    try {
      const input = validationInput.parse(req.body);
      res.json(await service.validate(input, input.analysisId, String(req.params.decisionId)));
    } catch (error) {
      failure(error, res);
    }
  });
  router.post('/decisions/:decisionId/apply', async (req, res) => {
    try {
      const input = applyInput.parse(req.body);
      res.json(await service.apply(input, input.analysisId, String(req.params.decisionId), input.validationToken, input.confirmed, input.operator));
    } catch (error) {
      failure(error, res);
    }
  });
  router.post('/analyses/:analysisId/reject', async (req, res) => {
    try {
      const input = z.object({ ...base, reason: z.string().trim().min(1).max(400) }).strict().parse(req.body);
      res.json(await service.reject(input, z.string().uuid().parse(req.params.analysisId), input.reason));
    } catch (error) {
      failure(error, res);
    }
  });
  return router;
}
