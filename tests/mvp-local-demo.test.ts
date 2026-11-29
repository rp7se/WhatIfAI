import {afterEach,expect,it,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {DecisionIntelligenceService} from '../server/ai/DecisionIntelligenceService';
import {handanKnowledge} from '../server/ai/handanKnowledge';
import {LocalKnowledgeService} from '../server/ai/LocalKnowledgeService';
import {SimulationEngine} from '../src/simulation/engine/SimulationEngine';
import {DEFAULT_CONFIG} from '../src/types/simulation';
import {checkpointVersion} from '../src/services/decision/scenarioContext';
import {demoEnvironment} from '../scripts/local-demo';
import {aiConfig} from '../server/ai/config';
import {EvidenceValidator} from '../server/ai/EvidenceValidator';
import {analysisModeLabel} from '../src/i18n/analysisMode';
import {cockpitSnapshot} from '../src/services/presentation/simulationView';
const input=async(e:SimulationEngine,simulationId=randomUUID(),snapshotSequence=1)=>({scenarioId:'campus',checkpoint:e.exportCheckpoint(),snapshotVersion:await checkpointVersion('campus',e.exportCheckpoint()),simulationId,snapshotSequence,paused:true,snapshotTimestamp:new Date().toISOString(),eventDescription:'校园暴雨，室外签到关闭，请比较人员转移与签到方案。'});
const setup=()=>{vi.stubEnv('OPENAI_NEXT_API_KEY','');const provider=vi.fn(()=>{throw Error('External AI forbidden');});return {provider,service:new DecisionIntelligenceService(provider,{localKnowledge:handanKnowledge()})};};
afterEach(()=>vi.unstubAllEnvs());
it('runs the production local path with admitted original quotations and no provider',async()=>{
 const {service,provider}=setup(),e=new SimulationEngine(DEFAULT_CONFIG);e.step(32);const i=await input(e),a=await service.analyze(i,undefined,true);
 expect(provider).not.toHaveBeenCalled();expect(a.mode).toBe('LOCAL_DEMO');expect(a.schemaVersion).toBe(2);expect(a.context?.people.totalAgents).toBe(210);expect(a.context?.people.total).toBe(200);
 expect(a.usage.totalTokens).toBe(0);expect(analysisModeLabel(a)).toBe('本地演示 · 未调用模型');expect(a.evidenceBundle.origin).toBe('local_knowledge');expect(a.localReasoning!.evidenceCitations.length).toBeGreaterThan(0);
 const hits=a.evidenceBundle.localEvidence!;new EvidenceValidator().localReferences(hits.map(h=>h.sourceId),a.localReasoning!.evidenceCitations,hits);
 expect(hits.some(h=>h.sourceId==='cn-emergency-law-2024')).toBe(false);expect(a.decisionOptions.filter(o=>o.executable).length).toBeGreaterThanOrEqual(2);
});
it('keeps explicit confirmation, snapshot binding, real execution and one-use approval in local demo',async()=>{
 const {service}=setup(),e=new SimulationEngine(DEFAULT_CONFIG);e.step(32);const i=await input(e),a=await service.analyze(i,undefined,true),bound={...i,contextHash:a.contextHash},o=a.decisionOptions.find(o=>o.actionType==='add-lane')!;
 const v=await service.validate(bound,a.analysisId,o.decisionId);await expect(service.apply(bound,a.analysisId,o.decisionId,v.validationToken!,false,'本地验收')).rejects.toMatchObject({code:'confirmation_required'});
 const r=await service.apply(bound,a.analysisId,o.decisionId,v.validationToken!,true,'本地验收');expect(r.outcome).toBe('succeeded');expect(r.beforeCheckpoint!.frame.agents.length).toBe(210);expect(r.checkpoint.frame.agents.length).toBe(210);expect(r.checkpoint.frame.extraLane).toBe(true);
 await expect(service.apply(bound,a.analysisId,o.decisionId,v.validationToken!,true,'本地验收')).rejects.toMatchObject({code:'expired_approval'});
});
it('binds local demo approval to the current rehearsal instance',async()=>{const {service}=setup(),e=new SimulationEngine(DEFAULT_CONFIG);e.step(32);const i=await input(e),a=await service.analyze(i,undefined,true);await expect(service.validate({...i,contextHash:a.contextHash,simulationId:randomUUID()},a.analysisId,a.decisionOptions[0].decisionId)).rejects.toMatchObject({code:'stale_snapshot'});});
it('retains a rejected local analysis as non-executable',async()=>{
 const {service}=setup(),e=new SimulationEngine(DEFAULT_CONFIG);e.step(32);const i=await input(e),a=await service.analyze(i,undefined,true);const bound={...i,contextHash:a.contextHash};await service.reject(bound,a.analysisId,'人工拒绝');await expect(service.validate(bound,a.analysisId,a.decisionOptions[0].decisionId)).rejects.toMatchObject({code:'stale_snapshot'});
});
it('shows insufficient evidence and blocks execution when no original corpus is available',async()=>{
 vi.stubEnv('OPENAI_NEXT_API_KEY','');const service=new DecisionIntelligenceService(()=>{throw Error('No provider');},{localKnowledge:new LocalKnowledgeService('artifacts/mvp/missing-corpus')});const e=new SimulationEngine(DEFAULT_CONFIG);e.step(32);const a=await service.analyze(await input(e),undefined,true);expect(a.status).toBe('insufficient_evidence');expect(a.localReasoning!.evidenceCitations).toEqual([]);expect(a.decisionOptions.every(o=>!o.executable)).toBe(true);
});
it('refuses stale snapshots after a newer observed local world',async()=>{
 const {service}=setup(),e=new SimulationEngine(DEFAULT_CONFIG);e.step(32);const i=await input(e),a=await service.analyze(i,undefined,true);e.step();await service.observe(await input(e,i.simulationId,2));await expect(service.validate({...i,contextHash:a.contextHash},a.analysisId,a.decisionOptions[0].decisionId)).rejects.toMatchObject({code:'stale_snapshot'});
});
it('prepares demo child processes without reading inherited secret or injection variables',()=>{
 const source=new Proxy({Path:'test-path',PORT:'3915'} as NodeJS.ProcessEnv,{get(target,key:string){if(/KEY|TOKEN|NODE_OPTIONS|DOTENV/.test(key))throw Error('Secret accessed');return target[key];}});const env=demoEnvironment(source);expect(env.OPENAI_NEXT_API_KEY).toBe('');expect(env.WHATIF_LOCAL_DEMO_ONLY).toBe('1');expect(env.NODE_OPTIONS).toBeUndefined();expect(env.PORT).toBe('3915');expect(env.DOTENV_CONFIG_PATH).toContain('no-env-file');
});
it('forces provider disabled in the explicit demo-only process',()=>{vi.stubEnv('WHATIF_LOCAL_DEMO_ONLY','1');vi.stubEnv('OPENAI_NEXT_API_KEY','fake-unused-secret');vi.stubEnv('AI_MODEL','claude-sonnet-5-5');expect(aiConfig().apiKey).toBe('');expect(aiConfig().model).toBe('claude-sonnet-5-5');});
it('keeps receipt inspection on the validated applied world instead of another branch or later live state',async()=>{
 const {service}=setup(),e=new SimulationEngine(DEFAULT_CONFIG);e.step(32);const i=await input(e),a=await service.analyze(i,undefined,true),bound={...i,contextHash:a.contextHash},o=a.decisionOptions.find(o=>o.actionType==='add-lane')!,v=await service.validate(bound,a.analysisId,o.decisionId),r=await service.apply(bound,a.analysisId,o.decisionId,v.validationToken!,true,'本地验收');
 const later=SimulationEngine.fromCheckpoint(r.checkpoint);later.step(60);const current=later.snapshot(),branch=new SimulationEngine(DEFAULT_CONFIG).snapshot();
 const shown=cockpitSnapshot('receipt',current,[branch],0,r.checkpoint.frame);expect(shown).toBe(r.checkpoint.frame);expect(shown.time).toBe(r.simulationTime);expect(shown.metrics).toEqual(r.afterMetrics);expect(shown.serviceStations.find(s=>s.id==='extra')?.enabled).toBe(true);expect(shown.agents.length).toBe(210);
 expect(cockpitSnapshot('live',current,[branch],0,r.checkpoint.frame)).toBe(current);expect(cockpitSnapshot('split',current,[branch],0,r.checkpoint.frame)).toBe(current);expect(cockpitSnapshot('before',current,[branch],0,r.checkpoint.frame)).toBe(branch);
});
