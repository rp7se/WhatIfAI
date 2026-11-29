import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { NativeSearchDecisionService as DecisionIntelligenceService } from './native-search-service';
import { AIServiceError,officialClient,type ResponseClient,readResponse } from '../server/ai/OpenAIGateway';
import { EvidenceValidator } from '../server/ai/EvidenceValidator';
import { EvidenceCache } from '../server/ai/EvidenceCache';
import { evidenceQueries } from '../server/ai/EvidenceResearchService';
import { DecisionValidator } from '../server/ai/DecisionValidator';
import { aiInput,draftFixture,mockAI,researchFixture,synthesisFixture } from './ai-fixtures';
import { SimulationEngine } from '../src/simulation/engine/SimulationEngine';
import { DEFAULT_CONFIG } from '../src/types/simulation';
import { canonicalJSON,checkpointVersion,scenarioContext } from '../src/services/decision/scenarioContext';
import { intelligenceReportEvidence } from '../src/services/reports';

beforeEach(()=>{vi.stubEnv('OPENAI_NEXT_API_KEY','mock-key-never-real');vi.stubEnv('AI_MODEL','configured-test-model');});
afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
describe('Responses research and synthesis',()=>{
  it('uses no provider when a key is missing and preserves local rehearsal execution',async()=>{
    vi.stubEnv('OPENAI_NEXT_API_KEY','');const factory=vi.fn(()=>{throw new Error('must not call');});
    const result=await new DecisionIntelligenceService(factory).analyze(await aiInput());
    expect(result.mode).toBe('LOCAL_DEMO');expect(result.usage.totalTokens).toBe(0);expect(result.evidenceBundle.citations).toEqual([]);expect(factory).not.toHaveBeenCalled();
    expect(result.decisionOptions.find(o=>o.actionType==='add-lane')?.executable).toBe(true);
    expect(()=>officialClient()).toThrowError(AIServiceError);
  });
  it('preserves the business request port, real annotation URLs and strict structured output',async()=>{
    const {client,create}=mockAI();const service=new DecisionIntelligenceService(()=>client),input=await aiInput();
    const result=await service.analyze(input);
    expect(result.mode).toBe('LIVE_AI');expect(result.decisionOptions).toHaveLength(3);expect(result.usage.model).toBe('mock-model-only');expect(result.usage.totalTokens).toBe(130);
    expect(create.mock.calls[0][0]).toMatchObject({model:'configured-test-model',tools:[{type:'web_search',filters:{allowed_domains:expect.arrayContaining(['hse.gov.uk','pubmed.ncbi.nlm.nih.gov'])}}]});
    const format=create.mock.calls[1][0].text?.format as {strict:boolean;schema:unknown};expect(format.strict).toBe(true);
    const walk=(node:unknown)=>{if(!node||typeof node!=='object')return;const n=node as Record<string,unknown>;if(n.type==='object'){expect(n.additionalProperties).toBe(false);expect(n.required).toEqual(Object.keys(n.properties as object));}Object.values(n).forEach(v=>Array.isArray(v)?v.forEach(walk):walk(v));};walk(format.schema);
    expect(result.evidenceBundle.citations).toHaveLength(3);expect(result.evidenceBundle.status).toBe('ready');
    expect(result.evidenceBundle.evidence[1].relevantFinding).not.toContain('官方指南');
    expect(result.evidenceBundle.evidence.every(e=>e.evidenceId.startsWith(`${result.analysisId}:`))).toBe(true);
    const reportSources=intelligenceReportEvidence(result.evidenceBundle.evidence);
    expect(result.decisionOptions.flatMap(o=>o.evidenceIds).every(id=>reportSources.some(e=>e.id===id))).toBe(true);
    expect(result.observedFacts.join(' ')).toContain('200');expect(result.snapshotVersion).toBe(input.snapshotVersion);expect(result.humanReviewRequired).toBe(true);
  });
  it.each([[401,'invalid_key'],[403,'model_unavailable'],[404,'model_unavailable'],[429,'rate_limit']])('classifies HTTP %s without leaking the provider message',async(status,code)=>{
    const client:ResponseClient={create:vi.fn().mockRejectedValue({status,message:'mock-key-never-real private upstream details'})};
    const result=new DecisionIntelligenceService(()=>client).analyze(await aiInput());
    await expect(result).rejects.toMatchObject({code});
    try{await result;}catch(e){expect((e as Error).message).not.toContain('mock-key-never-real');}
  });
  it('classifies an API timeout',async()=>{
    const client:ResponseClient={create:vi.fn().mockRejectedValue({name:'APIConnectionTimeoutError'})};
    await expect(new DecisionIntelligenceService(()=>client).analyze(await aiInput())).rejects.toMatchObject({code:'timeout'});
  });
  it('rejects an incomplete response',()=>expect(()=>readResponse({...researchFixture(),status:'incomplete'})).toThrow(/未完成/));
  it('rejects a refusal without parsing it as an empty success',()=>expect(()=>readResponse({status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'No'}]}]})).toThrow(/拒绝/));
  it('rejects invalid structured JSON',async()=>{
    const {client,create}=mockAI();create.mockReset().mockResolvedValueOnce(researchFixture()).mockResolvedValueOnce({...synthesisFixture(),output:[{type:'message',content:[{type:'output_text',text:'not json'}]}]});
    await expect(new DecisionIntelligenceService(()=>client).analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
  });
  it('rejects an unsupported model action and arbitrary fields',async()=>{
    const draft=draftFixture() as unknown as {decisionOptions:Record<string,unknown>[]};draft.decisionOptions[0].actionType='execute-code';draft.decisionOptions[0].coordinates={x:10,y:10};
    const {client}=mockAI(draft);
    await expect(new DecisionIntelligenceService(()=>client).analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
    const repeated=draftFixture();repeated.decisionOptions[1].actionType='add-lane';
    await expect(new DecisionIntelligenceService(()=>mockAI(repeated).client).analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
  });
  it('rejects generated metric predictions instead of presenting them as engine measurements',async()=>{
    const draft=draftFixture();draft.decisionOptions[0].expectedEffects=['等待时间将缩短 30%。'];
    await expect(new DecisionIntelligenceService(()=>mockAI(draft).client).analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
  });
  it('rejects nonexistent evidence IDs',async()=>{
    const draft=draftFixture();draft.decisionOptions[0].evidenceIds=['fabricated'];
    await expect(new DecisionIntelligenceService(()=>mockAI(draft).client).analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
  });
  it('returns insufficient evidence with no fabricated sources or executable live recommendations',async()=>{
    const draft=draftFixture();draft.evidenceIds=[];draft.decisionOptions.forEach(o=>o.evidenceIds=[]);
    const research=researchFixture();((research.output[1] as {content:{annotations:unknown[]}[]}).content[0]).annotations=[];
    const result=await new DecisionIntelligenceService(()=>mockAI(draft,research).client).analyze(await aiInput());
    expect(result.status).toBe('insufficient_evidence');expect(result.recommendedOptionId).toBeNull();expect(result.evidenceBundle.evidence).toEqual([]);expect(result.decisionOptions.every(o=>!o.executable)).toBe(true);
  });
  it('coalesces identical analysis and reuses cached results without repeating Web Search',async()=>{
    const {client,create}=mockAI();const service=new DecisionIntelligenceService(()=>client),input=await aiInput();
    const [a,b]=await Promise.all([service.analyze(input),service.analyze(input)]);const c=await service.analyze(input);
    expect(a.analysisId).toBe(b.analysisId);expect(c.usage.cached).toBe(true);expect(create).toHaveBeenCalledTimes(2);expect(service.usageLog).toHaveLength(1);
  });
  it('keeps unknown values null and generates queries from the actual current situation',async()=>{
    const a=new SimulationEngine(DEFAULT_CONFIG),b=new SimulationEngine(DEFAULT_CONFIG);b.step(70);
    const x=scenarioContext(a,'campus','initial'),y=scenarioContext(b,'campus','later');
    expect(x.unknownValues.every(v=>v.value===null)).toBe(true);expect(x.zones.every(z=>z.capacity===null)).toBe(true);
    expect(evidenceQueries(x)).not.toEqual(evidenceQueries(y));
    expect(y.checkInStations.find(s=>s.id==='outdoor')?.enabled).toBe(false);
  });
});
describe('evidence validation and cache',()=>{
  it('rejects a URL not present in actual citation annotations and never infers verified peer review',async()=>{
    const result=await new DecisionIntelligenceService(()=>mockAI().client).analyze(await aiInput());
    const item={...result.evidenceBundle.evidence[0],url:'https://www.hse.gov.uk/invented-not-in-annotations'};
    const validator=new EvidenceValidator();expect(()=>validator.validate([item],result.evidenceBundle.citations)).toThrow(/真实检索注解/);
    const checked=validator.validate([{...result.evidenceBundle.evidence.find(e=>e.sourceType==='peer_reviewed_research')!,peerReviewStatus:'verified'}],result.evidenceBundle.citations);
    expect(checked[0].peerReviewStatus).toBe('unverified');expect(checked[0].publishedAt).toBeNull();
  });
  it('expires and bounds cache entries',()=>{
    vi.useFakeTimers();const cache=new EvidenceCache<{n:number}>(10,1);cache.set('a',{n:1});cache.set('b',{n:2});expect(cache.get('a')).toBeUndefined();vi.advanceTimersByTime(11);expect(cache.get('b')).toBeUndefined();
  });
});
describe('snapshot-bound command validation and actual simulation',()=>{
  it('uses stable SHA-256 versions and rejects changed checkpoints',async()=>{
    const e=new SimulationEngine(DEFAULT_CONFIG),input=await aiInput(e);const service=new DecisionIntelligenceService(()=>mockAI().client);
    const a=await service.analyze(input);e.step();const newer=await aiInput(e);
    await expect(service.validate(newer,a.analysisId,'second-lane')).rejects.toMatchObject({code:'stale_snapshot'});
    await expect(service.world({...newer,snapshotVersion:input.snapshotVersion})).rejects.toMatchObject({code:'stale_snapshot'});
    expect(canonicalJSON({b:1,a:2})).toBe(canonicalJSON({a:2,b:1}));
    expect(await checkpointVersion('another-scenario',input.checkpoint)).not.toBe(input.snapshotVersion);
  });
  it('requires confirmation, consumes approval once, and returns a real changed engine checkpoint',async()=>{
    const e=new SimulationEngine(DEFAULT_CONFIG),input=await aiInput(e),service=new DecisionIntelligenceService(()=>mockAI().client),a=await service.analyze(input);
    const v=await service.validate(input,a.analysisId,'second-lane');expect(v.ok).toBe(true);
    await expect(service.apply(input,a.analysisId,'second-lane',v.validationToken!,false,'负责人')).rejects.toMatchObject({code:'confirmation_required'});
    expect(e.extraLane).toBe(false);
    const receipt=await service.apply(input,a.analysisId,'second-lane',v.validationToken!,true,'负责人');
    const applied=SimulationEngine.fromCheckpoint(receipt.checkpoint);
    expect(applied.extraLane).toBe(true);expect(applied.metrics()).toEqual(receipt.afterMetrics);expect(e.metrics()).toEqual(receipt.beforeMetrics);expect(receipt.comparisonKind).toBe('before_after_actual');
    expect(applied.agents.some(a=>a.role==='attendee'&&a.station==='extra')).toBe(true);
    expect(applied.agents.some(a=>a.station==='extra'&&a.role==='staff'&&a.route.length>0&&a.state==='rerouting')).toBe(true);
    const worker=applied.agents.find(a=>a.station==='extra'&&a.role==='staff')!,position={...worker.position};applied.step(20);expect(worker.position).not.toEqual(position);
    expect(applied.agents.some(a=>a.role==='attendee'&&a.station==='extra'&&JSON.stringify(a.position)!==JSON.stringify(e.agents.find(old=>old.id===a.id)!.position))).toBe(true);
    expect(applied.snapshot().causalEvents.some(e=>e.eventType==='STAFF_REASSIGNED')).toBe(true);
    await expect(service.apply(input,a.analysisId,'second-lane',v.validationToken!,true,'负责人')).rejects.toMatchObject({code:'expired_approval'});
  });
  it('refuses an approval for a different decision or world version',async()=>{
    const service=new DecisionIntelligenceService(()=>mockAI().client),input=await aiInput(),a=await service.analyze(input),v=await service.validate(input,a.analysisId,'second-lane');
    await expect(service.apply(input,a.analysisId,'entry-guide',v.validationToken!,true,'负责人')).rejects.toMatchObject({code:'expired_approval'});
    await expect(service.apply({...input,snapshotVersion:'a'.repeat(64)},a.analysisId,'second-lane',v.validationToken!,true,'负责人')).rejects.toMatchObject({code:'expired_approval'});
  });
  it('never validates conceptual or unsupported actions',async()=>{
    const service=new DecisionIntelligenceService(()=>mockAI().client),input=await aiInput(),a=await service.analyze(input);
    expect((await service.validate(input,a.analysisId,'retain-current')).ok).toBe(false);
    await expect(service.validate(input,a.analysisId,'arbitrary-code')).rejects.toMatchObject({code:'unsupported_action'});
  });
  it('checks installed desks, route, budget, equipment and qualified staff',()=>{
    const e=new SimulationEngine({...DEFAULT_CONFIG,desks:1,budget:100,reserveEquipmentAvailable:false});e.trigger('rain');
    e.agents.filter(a=>a.role==='staff').forEach(a=>a.qualifiedForCheckIn=false);
    const v=new DecisionValidator().validate(e,{actionType:'add-lane',executable:true});
    expect(v.ok).toBe(false);expect(v.checks.filter(p=>!p.satisfied).map(p=>p.id)).toEqual(expect.arrayContaining(['desk','equipment','budget','qualified','free-worker']));
    const blocked=new SimulationEngine(DEFAULT_CONFIG);blocked.trigger('rain');blocked.setDynamicObstacles([{x:27,y:14}]);
    expect(new DecisionValidator().validate(blocked,{actionType:'add-lane',executable:true}).ok).toBe(false);
  });
  it('blocks a busy worker or leaving the hall without coverage',()=>{
    const e=new SimulationEngine(DEFAULT_CONFIG),hall=e.agents.filter(a=>a.role==='staff'&&a.station==='hall');hall[0].state='rerouting';
    expect(new DecisionValidator().validate(e,{actionType:'reassign',executable:true}).reasons.join(' ')).toContain('占用');
    hall[0].state='station';hall.slice(1).forEach(a=>a.station='guide');
    expect(new DecisionValidator().validate(e,{actionType:'reassign',executable:true}).reasons.join(' ')).toContain('无人留守');
  });
  it('changes the real staff post and route through the existing confirmed command',async()=>{
    const e=new SimulationEngine(DEFAULT_CONFIG),input=await aiInput(e),service=new DecisionIntelligenceService(()=>mockAI().client),a=await service.analyze(input);
    const v=await service.validate(input,a.analysisId,'entry-guide'),receipt=await service.apply(input,a.analysisId,'entry-guide',v.validationToken!,true,'负责人');
    const applied=SimulationEngine.fromCheckpoint(receipt.checkpoint),worker=applied.agents.find(a=>a.station==='guide')!;
    expect(worker.role).toBe('staff');expect(worker.route.length).toBeGreaterThan(0);expect(worker.position).toEqual(e.agents.find(a=>a.id===worker.id)!.position);
    expect(receipt.afterMetrics.staffAssignments).not.toEqual(receipt.beforeMetrics.staffAssignments);expect(applied.commands().some(c=>c.kind==='confirm')).toBe(true);
  });
  it('rejects inconsistent worlds and high-risk halted optimization',async()=>{
    const e=new SimulationEngine(DEFAULT_CONFIG),input=await aiInput(e);input.checkpoint.world.metrics.waiting=999;
    input.snapshotVersion=await checkpointVersion(input.scenarioId,input.checkpoint);
    await expect(new DecisionIntelligenceService().world(input)).rejects.toMatchObject({code:'invalid_context'});
    e.emergencyStop('火灾');await expect(new DecisionIntelligenceService().world(await aiInput(e))).rejects.toMatchObject({code:'invalid_context'});
  });
});
