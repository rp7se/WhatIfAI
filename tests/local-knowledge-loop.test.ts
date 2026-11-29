import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import express from 'express';
import request from 'supertest';
import {LocalKnowledgeService} from '../server/ai/LocalKnowledgeService';
import {EvidenceResearchService} from '../server/ai/EvidenceResearchService';
import {EvidenceValidator} from '../server/ai/EvidenceValidator';
import {DecisionIntelligenceService} from '../server/ai/DecisionIntelligenceService';
import {OpenAINextAnthropicProvider} from '../server/ai/OpenAINextAnthropicProvider';
import {aiConfig} from '../server/ai/config';
import {createAIRouter} from '../server/ai/routes';
import {CHINA_KNOWLEDGE} from '../src/services/knowledge/chinaCatalog';
import type {LocalDocument} from '../src/types/localKnowledge';
import {LocalAnalysisDraftSchema} from '../src/types/intelligence';
import {scenarioContext} from '../src/services/decision/scenarioContext';
import {SimulationEngine} from '../src/simulation/engine/SimulationEngine';
import {DEFAULT_CONFIG} from '../src/types/simulation';
import {aiInput,draftFixture,synthesisFixture} from './ai-fixtures';

// Synthetic text exists only in disposable test directories, never knowledge/.
const quote='持续监测入口排队和区域人员分布。';
const body=`# 仅用于 Mock 测试的章节\n这些文字不是正式法规或安全指南。暴雨发生后，核查工作人员与签到设备。${quote}`;
const roots:string[]=[];
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
function doc(index=0,id=`mock-source-${index}`):LocalDocument{
  const c=CHINA_KNOWLEDGE[index];
  return {sourceId:id,title:`仅用于 Mock 的资料 ${index}`,issuingOrganization:'模拟来源机构（Mock）',sourceType:c.sourceType,jurisdiction:'CN',publishedAt:null,originalUrl:c.url,filePath:`documents/${id}.md`,sha256:hash(body),contentKind:'original_text',reviewStatus:'verified',reviewedBy:'Mock reviewer',reviewedAt:'2026-11-28',metadata:{country:'China',region:null,legalStatus:'unknown',applicableEventTypes:['campus_welcome']}};
}
async function corpus(docs:LocalDocument[]=[doc(0),doc(4)]){
  const root=await mkdtemp(path.join(tmpdir(),'whatif-local-kb-'));roots.push(root);await mkdir(path.join(root,'documents'));
  for(const d of docs)if(d.filePath.startsWith('documents/')&&!d.filePath.includes('..'))await writeFile(path.join(root,d.filePath),body);
  await writeFile(path.join(root,'manifest.json'),JSON.stringify({version:1,documents:docs}));
  return {root,knowledge:new LocalKnowledgeService(root),docs};
}
function localDraft(ids=['mock-source-0','mock-source-4']){
  const draft=draftFixture();draft.evidenceIds=ids;draft.decisionOptions.forEach(o=>o.evidenceIds=ids);
  return {...draft,mainRisks:['室内需求集中可能增加入口压力。'],monitoringIndicators:['持续观察入口队列与工作人员岗位覆盖。'],chainEvents:['室内聚集可能向相邻通道扩散。'],confidence:'medium' as const,evidenceCitations:ids.map(sourceId=>({sourceId,quote}))};
}
async function setup(draft=localDraft(),docs?:LocalDocument[]){
  const {knowledge,root}=await corpus(docs);
  const create=vi.fn().mockResolvedValue(synthesisFixture(draft));
  const service=new DecisionIntelligenceService(()=>({create}),{localKnowledge:knowledge});
  return {knowledge,root,create,service};
}
beforeEach(()=>{vi.stubEnv('OPENAI_NEXT_API_KEY','mock-phase24-key');vi.stubEnv('AI_MODEL','claude-sonnet-5-5');vi.stubEnv('AI_PROVIDER','openai-next-anthropic');vi.stubEnv('AI_BASE_URL','https://api.openai-next.com');vi.stubGlobal('fetch',vi.fn(()=>{throw new Error('Real API/network forbidden');}));});
afterEach(async()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();for(const root of roots.splice(0)){const absolute=path.resolve(root),allowed=path.resolve(tmpdir())+path.sep+'whatif-local-kb-';if(!absolute.startsWith(allowed))throw new Error('Unsafe test cleanup');await rm(absolute,{recursive:true,force:true});}});

describe('actual local file loading and deterministic retrieval',()=>{
  it('reports an empty corpus honestly as not imported rather than treating catalog summaries as full text',async()=>{
    const {knowledge}=await corpus([]),loaded=await knowledge.load();expect(loaded.inventory).toMatchObject({status:'not_imported',indexOnlyCount:12,usableDocuments:0});expect(loaded.documents).toEqual([]);
  });
  it('loads verified file bytes and retrieves an exact excerpt with source metadata',async()=>{
    const {knowledge}=await corpus(),loaded=await knowledge.load(),hits=knowledge.search(loaded,'暴雨 入口 排队');
    expect(loaded.inventory.usableDocuments).toBe(2);expect(hits).toHaveLength(2);expect(hits[0]).toMatchObject({sourceId:'mock-source-0',filePath:'documents/mock-source-0.md',issuingOrganization:'模拟来源机构（Mock）',pageOrSection:'仅用于 Mock 测试的章节'});expect(hits[0].retrievalScore).toBeGreaterThan(0);
    expect(body.slice(hits[0].excerptStart,hits[0].excerptEnd)).toBe(hits[0].excerpt);expect(knowledge.search(loaded,'暴雨 入口 排队')).toEqual(hits);
  });
  it('ranks China official files then guidance, research and cases ahead of foreign supplementary sources',async()=>{
    const documents=[doc(0,'law'),{...doc(4,'guide')},{...doc(4,'research'),sourceType:'peer_reviewed_research' as const},{...doc(4,'case'),sourceType:'official_incident_report' as const},{...doc(4,'preprint'),sourceType:'preprint' as const},{...doc(4,'uk'),jurisdiction:'UK',metadata:{country:'United Kingdom'}}];
    const {knowledge}=await corpus(documents);expect(knowledge.search(await knowledge.load(),'暴雨').map(h=>h.sourceId)).toEqual(['law','guide','research','case','preprint','uk']);
  });
  it('excludes regional documents when scenario region does not match',async()=>{
    const regional={...doc(4),metadata:{country:'China',region:{code:'CN-31',name:'上海市',level:'province' as const}}};const {knowledge}=await corpus([regional]),loaded=await knowledge.load();
    expect(knowledge.search(loaded,'暴雨')).toEqual([]);expect(knowledge.search(loaded,'暴雨',{code:'CN-31',name:'上海市',level:'province'})).toHaveLength(1);
  });
  it('does not invent a match when query has no full-text overlap',async()=>{
    const {knowledge}=await corpus();expect(knowledge.search(await knowledge.load(),'不存在的独特检索词XYZ')).toEqual([]);
  });
  it.each(['pending','summary','hash','missing','traversal'] as const)('rejects unusable source: %s',async reason=>{
    const d=doc(0);if(reason==='pending')d.reviewStatus='pending';if(reason==='summary')d.contentKind='summary';if(reason==='hash')d.sha256='0'.repeat(64);if(reason==='traversal')d.filePath='documents/../README.md';
    const {root,knowledge}=await corpus([d]);if(reason==='missing')await rm(path.join(root,d.filePath));
    const loaded=await knowledge.load();expect(loaded.documents).toEqual([]);expect(loaded.inventory.usableDocuments).toBe(0);expect(loaded.inventory.issues.length).toBeGreaterThan(0);
  });
  it('fails closed on duplicate source IDs',async()=>{
    const {knowledge}=await corpus([doc(0),doc(0)]);expect((await knowledge.load()).inventory.status).toBe('invalid');expect((await knowledge.load()).documents).toEqual([]);
  });
  it('allows missing original URL without inventing a URL or claiming sufficiency',async()=>{
    const {knowledge}=await corpus([{...doc(4),originalUrl:null}]),loaded=await knowledge.load();const hits=knowledge.search(loaded,'暴雨');expect(hits).toHaveLength(1);expect(hits[0].originalUrl).toBeNull();expect(new EvidenceValidator().localItems(hits)).toEqual([]);
  });
  it('provides a knowledge GET endpoint without constructing an AI client',async()=>{
    const {knowledge}=await corpus([]),factory=vi.fn(()=>{throw new Error('AI forbidden');});const service=new DecisionIntelligenceService(factory,{localKnowledge:knowledge});
    const app=express().use('/api/ai',createAIRouter(service));const response=await request(app).get('/api/ai/knowledge?query=%E6%9A%B4%E9%9B%A8');expect(response.status).toBe(200);expect(response.body.inventory.usableDocuments).toBe(0);expect(factory).not.toHaveBeenCalled();
  });
});

describe('strict local provenance and exact quote validation',()=>{
  it.each(['url','excerpt','sourceId','filePath','title','metadata','publishedAt','reviewedBy','pageOrSection','retrievalScore'] as const)('rejects altered hit field %s',async field=>{
    const {knowledge}=await corpus(),loaded=await knowledge.load(),hit=knowledge.search(loaded,'暴雨')[0];
    if(field==='url')hit.originalUrl='https://www.hse.gov.uk/invented';else if(field==='metadata')hit.metadata={country:'United Kingdom'};else if(field==='retrievalScore')hit.retrievalScore=0;else hit[field]='forged';
    expect(()=>new EvidenceValidator().validateLocalHits([hit],loaded)).toThrow();
  });
  it('rejects nonexistent source IDs proposed by AI',async()=>{
    const {service}=await setup(localDraft(['invented']));await expect(service.analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
  });
  it('rejects a quote that is not in the retrieved source excerpt',async()=>{
    const draft=localDraft();draft.evidenceCitations[0].quote='这是原始资料中不存在的说法。';const {service}=await setup(draft);await expect(service.analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
  });
  it('rejects an evidence ID with no exact corresponding quote',async()=>{
    const draft=localDraft();draft.evidenceCitations=[];const {service}=await setup(draft);await expect(service.analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
  });
  it('does not accept a model-generated URL field in a local citation',async()=>{
    const draft=localDraft();Object.assign(draft.evidenceCitations[0],{url:'https://www.hse.gov.uk/invented'});const {service}=await setup(draft);await expect(service.analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
  });
});

describe('local retrieval → Claude → human approval → existing simulation engine',()=>{
  it('uses default local path with one Claude call, full actual context and no search tools',async()=>{
    const {service,create}=await setup(),input=await aiInput();const a=await service.analyze({...input,eventDescription:'用户报告暴雨导致现场签到拥挤。'});
    expect(create).toHaveBeenCalledTimes(1);const params=create.mock.calls[0][0];expect(params).not.toHaveProperty('tools');expect(params).not.toHaveProperty('tool_choice');expect(params.model).toBe('claude-sonnet-5-5');
    const sent=JSON.parse(params.input);expect(sent.context).toMatchObject({totalParticipants:200,totalStaff:10,simulationTime:70,userEventDescription:'用户报告暴雨导致现场签到拥挤。'});expect(sent.context.staffPositions).toHaveLength(10);expect(sent.context.zoneOccupancy).toEqual(input.checkpoint.world.metrics.zonePopulation);expect(sent.context.checkInStations).toHaveLength(3);expect(sent.evidenceBundle.localEvidence).toHaveLength(2);
    expect(a.evidenceBundle.origin).toBe('local_knowledge');expect(a.evidenceBundle.citations).toEqual([]);expect(a.usage.webSearchCalls).toBe(0);expect(a.status).toBe('human_review_required');expect(a.recommendedOptionId).toBe('second-lane');expect(a.decisionOptions.filter(o=>o.executable).length).toBeGreaterThanOrEqual(2);expect(a.localReasoning?.evidenceCitations[0].sourceId).toBe('mock-source-0');expect(a.observedFacts.join(' ')).toContain('200');
  });
  it('preserves the actual Anthropic Messages provider through a fully Mock SDK transport',async()=>{
    const {knowledge}=await corpus();const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify({id:'mock-native',type:'message',role:'assistant',model:'claude-sonnet-5-5',stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify(localDraft())}],usage:{input_tokens:10,output_tokens:5}}),{headers:{'Content-Type':'application/json'}}));
    const provider=new OpenAINextAnthropicProvider(aiConfig(),fetcher),service=new DecisionIntelligenceService(()=>provider,{localKnowledge:knowledge});const a=await service.analyze(await aiInput());
    expect(fetcher).toHaveBeenCalledTimes(1);const sent=JSON.parse(String(fetcher.mock.calls[0][1]?.body));expect(sent).toMatchObject({model:'claude-sonnet-5-5',output_config:{format:{type:'json_schema'}}});expect(sent).not.toHaveProperty('tools');expect(a.mode).toBe('LIVE_AI');expect(a.usage.model).toBe('claude-sonnet-5-5');
  });
  it('continues Claude gap analysis with an empty corpus but never authorizes a recommendation',async()=>{
    const {service,create}=await setup(localDraft([]),[]);const a=await service.analyze(await aiInput());expect(create).toHaveBeenCalledTimes(1);expect(a.status).toBe('insufficient_evidence');expect(a.localReasoning?.confidence).toBe('low');expect(a.recommendedOptionId).toBeNull();expect(a.decisionOptions.every(o=>!o.executable)).toBe(true);expect(a.evidenceBundle.knowledgeInventory?.status).toBe('not_imported');expect((await service.validate(await aiInput(),a.analysisId,'second-lane')).ok).toBe(false);
  });
  it('rejects malformed AI JSON and unsupported operations',async()=>{
    expect(LocalAnalysisDraftSchema.safeParse({...localDraft(),decisionOptions:[{...localDraft().decisionOptions[0],actionType:'execute-code'}]}).success).toBe(false);
    const {service,create}=await setup();create.mockResolvedValue({...synthesisFixture(),output:[{type:'message',content:[{type:'output_text',text:'not json'}]}]});await expect(service.analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
  });
  it('checks real worker/equipment conditions and prevents unsafe application',async()=>{
    const {service}=await setup();const e=new SimulationEngine({...DEFAULT_CONFIG,budget:0,reserveEquipmentAvailable:false});const input=await aiInput(e),a=await service.analyze(input);expect(a.decisionOptions.find(o=>o.actionType==='add-lane')?.executable).toBe(false);expect((await service.validate(input,a.analysisId,'second-lane')).ok).toBe(false);
  });
  it('requires explicit approval and returns an actual engine receipt after one execution',async()=>{
    const {service}=await setup(),input=await aiInput(),a=await service.analyze(input),v=await service.validate(input,a.analysisId,'second-lane');expect(v.ok).toBe(true);
    await expect(service.apply(input,a.analysisId,'second-lane',v.validationToken!,false,'测试操作人')).rejects.toMatchObject({code:'confirmation_required'});
    const receipt=await service.apply(input,a.analysisId,'second-lane',v.validationToken!,true,'测试操作人');expect(receipt.beforeVersion).toBe(input.snapshotVersion);expect(receipt.checkpoint.frame.extraLane).toBe(true);expect(receipt.afterMetrics).toEqual(SimulationEngine.fromCheckpoint(receipt.checkpoint).metrics());expect(receipt.action.operator).toBe('测试操作人');
    await expect(service.apply(input,a.analysisId,'second-lane',v.validationToken!,true,'测试操作人')).rejects.toMatchObject({code:'expired_approval'});
  });
  it('rejects concurrent approval replay',async()=>{
    const {service}=await setup(),input=await aiInput(),a=await service.analyze(input),v=await service.validate(input,a.analysisId,'second-lane');const result=await Promise.allSettled([service.apply(input,a.analysisId,'second-lane',v.validationToken!,true,'测试'),service.apply(input,a.analysisId,'second-lane',v.validationToken!,true,'测试')]);expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  });
  it('rejects a changed world snapshot',async()=>{
    const {service}=await setup(),e=new SimulationEngine(DEFAULT_CONFIG),input=await aiInput(e),a=await service.analyze(input);e.step(1);await expect(service.validate(await aiInput(e),a.analysisId,'second-lane')).rejects.toMatchObject({code:'stale_snapshot'});
  });
  it('rejects expired human approval',async()=>{
    const {service}=await setup(),input=await aiInput(),a=await service.analyze(input),v=await service.validate(input,a.analysisId,'second-lane');vi.useFakeTimers();vi.advanceTimersByTime(120001);await expect(service.apply(input,a.analysisId,'second-lane',v.validationToken!,true,'测试')).rejects.toMatchObject({code:'expired_approval'});
  });
  it('invalidates analysis and approval if local original text changes',async()=>{
    const {service,root}=await setup(),input=await aiInput(),a=await service.analyze(input),v=await service.validate(input,a.analysisId,'second-lane');await writeFile(path.join(root,'documents/mock-source-0.md'),body+'已变更。');
    await expect(service.validate(input,a.analysisId,'second-lane')).rejects.toMatchObject({code:'stale_snapshot'});await expect(service.apply(input,a.analysisId,'second-lane',v.validationToken!,true,'测试')).rejects.toMatchObject({code:'stale_snapshot'});
  });
  it('isolates cache by user event description and corpus revision',async()=>{
    const {service,create}=await setup(),input=await aiInput();const a=await service.analyze({...input,eventDescription:'暴雨'}),cached=await service.analyze({...input,eventDescription:'暴雨'});expect(cached.analysisId).toBe(a.analysisId);expect(create).toHaveBeenCalledTimes(1);await service.analyze({...input,eventDescription:'入口排队'});expect(create).toHaveBeenCalledTimes(2);
  });
});
