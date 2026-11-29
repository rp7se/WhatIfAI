import express from 'express';
import request from 'supertest';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { createAIRouter } from '../server/ai/routes';
import { DecisionIntelligenceService } from '../server/ai/DecisionIntelligenceService';
import { officialClient } from '../server/ai/OpenAIGateway';
import { aiInput,mockAI } from './ai-fixtures';
import { scenarioContext } from '../src/services/decision/scenarioContext';
import { SimulationEngine } from '../src/simulation/engine/SimulationEngine';
import { DEFAULT_CONFIG } from '../src/types/simulation';

beforeEach(()=>vi.stubEnv('OPENAI_NEXT_API_KEY',''));
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
const testApp=(service=new DecisionIntelligenceService())=>express().use('/api/ai',express.json({limit:'2mb'}),createAIRouter(service));
it('reports configured status with no credentials or fake verified connection',async()=>{
  vi.stubEnv('OPENAI_NEXT_API_KEY','never-return-secret');vi.stubEnv('AI_MODEL','configured-model');
  const r=await request(testApp()).get('/api/ai/status');
  expect(r.status).toBe(200);expect(r.body.configured).toBe(true);expect(r.body.providerReachable).toBeNull();expect(r.body.model).toBe('configured-model');expect(r.text).not.toContain('never-return-secret');
});
it('connects HTTP analyze, validate, explicit approval and actual engine receipt in local demo',async()=>{
  const app=testApp(),input=await aiInput();
  const a=await request(app).post('/api/ai/analyze-event').send(input);
  expect(a.status).toBe(200);expect(a.body.mode).toBe('LOCAL_DEMO');
  const v=await request(app).post('/api/ai/decisions/add-lane/validate').send({...input,analysisId:a.body.analysisId});
  expect(v.status).toBe(200);expect(v.body.ok).toBe(true);
  const body={...input,analysisId:a.body.analysisId,validationToken:v.body.validationToken,confirmed:true,operator:'本机验收'};
  const no=await request(app).post('/api/ai/decisions/add-lane/apply').send({...body,confirmed:false});expect(no.status).toBe(409);expect(no.body.error.code).toBe('confirmation_required');
  const applied=await request(app).post('/api/ai/decisions/add-lane/apply').send(body);
  expect(applied.status).toBe(200);expect(applied.body.checkpoint.frame.extraLane).toBe(true);expect(applied.body.action.status).toBe('applied');
  expect(applied.body.afterMetrics).toEqual(SimulationEngine.fromCheckpoint(applied.body.checkpoint).metrics());
});
it('rejects foreign-origin AI calls before invoking a provider',async()=>{
  vi.stubEnv('OPENAI_NEXT_API_KEY','mock');const {client,create}=mockAI();
  const r=await request(testApp(new DecisionIntelligenceService(()=>client))).post('/api/ai/analyze-event').set('Origin','https://foreign.example').send(await aiInput());
  expect(r.status).toBe(403);expect(create).not.toHaveBeenCalled();
});
it('rejects unsupported request fields and unknown decision IDs',async()=>{
  const app=testApp(),input=await aiInput();
  expect((await request(app).post('/api/ai/analyze-event').send({...input,arbitraryCode:'mutateWorld()'})).status).toBe(400);
  const r=await request(app).post('/api/ai/decisions/arbitrary-code/validate').send({...input,analysisId:'00000000-0000-4000-8000-000000000000'});
  expect(r.status).toBe(404);
});
it('enforces a bounded analysis rate without silently falling back to LIVE AI',async()=>{
  const app=testApp(),input=await aiInput();
  for(let i=0;i<5;i++)expect((await request(app).post('/api/ai/analyze-event').send(input)).status).toBe(200);
  const limited=await request(app).post('/api/ai/analyze-event').send(input);
  expect(limited.status).toBe(429);expect(limited.body.mode).toBe('LOCAL_DEMO');expect(limited.body.error.code).toBe('rate_limit');
});
it('uses the official SDK transport with a mock HTTP response and no real network',async()=>{
  vi.stubEnv('OPENAI_NEXT_API_KEY','mock-sdk-key');
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({id:'mock-sdk',type:'message',role:'assistant',model:'claude-sonnet-5-5',stop_reason:'end_turn',content:[{type:'text',text:'mock response'}],usage:{input_tokens:2,output_tokens:3}}),{headers:{'Content-Type':'application/json'}}));vi.stubGlobal('fetch',fetcher);
  const response=await officialClient().create({model:'claude-sonnet-5-5',input:'mock transport only'},{signal:AbortSignal.timeout(1000)});
  expect(response.id).toBe('mock-sdk');expect(fetcher).toHaveBeenCalledTimes(1);
  const [url,init]=fetcher.mock.calls[0];expect(String(url)).toBe('https://api.openai-next.com/v1/messages');expect(JSON.parse(init.body)).toMatchObject({model:'claude-sonnet-5-5'});
  const headers=new Headers(init.headers);expect(headers.get('authorization')).toBe('Bearer mock-sdk-key');expect(headers.has('x-api-key')).toBe(false);expect(headers.get('anthropic-version')).toBe('2023-06-01');
});
it('does not send operator names or action narratives to OpenAI context',()=>{
  const e=new SimulationEngine(DEFAULT_CONFIG);e.step(70);const a=e.requestAction('add-lane',{reasoning:'private-narrative-not-needed'});e.confirmAction(a.actionId,'private-operator-name',true);
  const c=scenarioContext(e,'campus','version');
  expect(JSON.stringify(c)).not.toContain('private-operator-name');expect(JSON.stringify(c)).not.toContain('private-narrative-not-needed');expect(c.closedZones).toBeNull();
});
