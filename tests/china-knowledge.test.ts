import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { CHINA_KNOWLEDGE } from '../src/services/knowledge/chinaCatalog';
import { assessEvidence,catalogSource,defaultKnowledgeScenario,filterKnowledge,isDirectLegalBasis,regionMatches,SUPPORTED_REGIONS } from '../src/services/knowledge/policy';
import { toEvidenceItem,toLegacyEvidence } from '../src/services/knowledge/compatibility';
import { EvidenceItemSchema } from '../src/types/intelligence';
import { EvidenceSchema } from '../src/types/decision';
import { BUILTIN_EVIDENCE } from '../src/services/decision/localAnalysis';
import { SimulationEngine } from '../src/simulation/engine/SimulationEngine';
import { DEFAULT_CONFIG } from '../src/types/simulation';
import { scenarioContext } from '../src/services/decision/scenarioContext';
import { evidenceQueries,EvidenceResearchService } from '../server/ai/EvidenceResearchService';
import { researchDomains,sourceMetadata } from '../server/ai/chinaEvidencePolicy';
import { EvidenceValidator } from '../server/ai/EvidenceValidator';
import { NativeSearchDecisionService as DecisionIntelligenceService } from './native-search-service';
import { aiInput,draftFixture,mockAI,researchFixture } from './ai-fixtures';

const get=(id:string)=>CHINA_KNOWLEDGE.find(e=>e.evidenceId===id)!;
const filters={search:'',category:'all',scope:'applicable',status:'all'};
beforeEach(()=>{vi.stubEnv('OPENAI_NEXT_API_KEY','unit-mock-only');vi.stubEnv('AI_MODEL','claude-sonnet-5-5');vi.stubGlobal('fetch',vi.fn(()=>{throw new Error('Real network forbidden');}));});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});

it('uses China mainland as the actual default evidence context',()=>{
  expect(scenarioContext(new SimulationEngine(DEFAULT_CONFIG),'campus','v')).toMatchObject({jurisdiction:'CN',country:'China',displayName:'中国大陆',region:null,totalParticipants:200});
});
it('validates every reviewed entry against the compatible EvidenceItem schema',()=>{
  expect(CHINA_KNOWLEDGE).toHaveLength(12);
  for(const item of CHINA_KNOWLEDGE){expect(EvidenceItemSchema.safeParse(item).success).toBe(true);expect(item.originalUrl).toBe(item.url);expect(item.linkStatus).toBe('verified');expect(item.linkCheckedAt).toBe('2026-11-28');expect(item.issuingAuthority).toBeTruthy();}
});
it('shows nationwide documents first and excludes unmatched local and international sources by default',()=>{
  const items=filterKnowledge(BUILTIN_EVIDENCE.map(toEvidenceItem),defaultKnowledgeScenario(),filters);
  expect(items).toHaveLength(7);expect(items[0].sourceType).toBe('national_law');expect(items.every(e=>e.country==='China'&&!e.region)).toBe(true);
});
it('retains every original HSE, research and real investigation ID',()=>{
  for(const id of ['hse-overview','hse-assess','hse-controls','hse-monitor','hse-emergency','helbing-2000','hillsborough-iopc'])expect(BUILTIN_EVIDENCE.some(e=>e.id===id)).toBe(true);
});
it('classifies UK guidance as international supplementary rather than Chinese law',()=>{
  const hse=toEvidenceItem(BUILTIN_EVIDENCE.find(e=>e.id==='hse-overview')!);
  expect(hse).toMatchObject({jurisdiction:'UK',sourceCategory:'international_supplementary',country:'United Kingdom'});
  expect(assessEvidence(hse).applicability).toBe('indirect_reference');expect(isDirectLegalBasis(hse,defaultKnowledgeScenario())).toBe(false);
});
it('offers province and city filters without pretending local rules apply nationally',()=>{
  expect(filterKnowledge(CHINA_KNOWLEDGE,defaultKnowledgeScenario(),{...filters,scope:'province'})).toHaveLength(4);
  expect(filterKnowledge(CHINA_KNOWLEDGE,defaultKnowledgeScenario(),{...filters,scope:'city'}).map(e=>e.region?.name)).toEqual(['江门市']);
  expect(assessEvidence(get('sh-public-gathering-rule')).applicability).toBe('not_applicable');
});
it('only includes local references matching the selected province or city',()=>{
  const sh=defaultKnowledgeScenario(200,false,SUPPORTED_REGIONS[0]);const gd=defaultKnowledgeScenario(200,false,SUPPORTED_REGIONS[1]);
  expect(filterKnowledge(CHINA_KNOWLEDGE,sh,filters).some(e=>e.region?.code==='CN-31')).toBe(true);
  expect(filterKnowledge(CHINA_KNOWLEDGE,gd,filters).some(e=>e.region?.code==='CN-31')).toBe(false);
  expect(regionMatches(SUPPORTED_REGIONS[1],SUPPORTED_REGIONS[2])).toBe(true);expect(regionMatches(SUPPORTED_REGIONS[2],SUPPORTED_REGIONS[1])).toBe(false);
});
it.each(['expired','repealed','draft'] as const)('never treats %s material as a current legal basis',legalStatus=>{
  const e=assessEvidence({...get('cn-emergency-law-2024'),legalStatus});expect(e.legalStatus).toBe(legalStatus);expect(e.applicability).toBe('not_applicable');expect(isDirectLegalBasis(e,defaultKnowledgeScenario())).toBe(false);
});
it('honors an actual expiry date even if an old import claims in_force',()=>{
  expect(assessEvidence({...get('cn-emergency-law-2024'),expiresAt:'2020-01-01'})).toMatchObject({legalStatus:'expired',applicability:'not_applicable'});
});
it('leaves unavailable legal status and document numbers unknown',()=>{
  expect(get('cn-public-gathering-notice')).toMatchObject({legalStatus:'unknown',documentNumber:null});
  expect(get('cn-university-fire-rule').legalStatus).toBe('unknown');
  expect(sourceMetadata('https://www.mem.gov.cn/unverified-page','模型声称有效')).toMatchObject({legalStatus:'unknown',documentNumber:null,issuingAuthority:null});
});
it('uses the large-event regulation only indirectly for 200 participants',()=>{
  expect(assessEvidence(get('cn-large-event-regulation'),defaultKnowledgeScenario(200)).applicability).toBe('indirect_reference');
  expect(assessEvidence(get('cn-large-event-regulation'),defaultKnowledgeScenario(1200)).applicability).toBe('indirect_reference');
});
it('limits GB/T 44694 to sports and never turns a recommended standard into binding law',()=>{
  const standard=get('cn-sports-safety-standard');expect(assessEvidence(standard).applicability).toBe('indirect_reference');
  const sports={...defaultKnowledgeScenario(),eventType:'mass_sports'};expect(assessEvidence(standard,sports).applicability).toBe('directly_applicable');expect(isDirectLegalBasis(standard,sports)).toBe(false);expect(standard.legalForce).toBe('recommended_standard');
});
it('associates actual rain events with Chinese weather-warning material',()=>{
  const engine=new SimulationEngine(DEFAULT_CONFIG);engine.step(70);const context=scenarioContext(engine,'campus','v');
  expect(evidenceQueries(context).join(' ')).toContain('中国气象局');expect(evidenceQueries(context)[0]).toContain('暴雨');expect(get('cn-rain-warning-guide').scenarioTags).toContain('RAIN_START');
});
it('prioritizes official China domains while preserving international supplements',()=>{
  const national=researchDomains(defaultKnowledgeScenario());expect(national[0]).toBe('www.gov.cn');expect(national.indexOf('cma.gov.cn')).toBeLessThan(national.indexOf('hse.gov.uk'));
  expect(national).not.toContain('shanghai.gov.cn');expect(researchDomains(defaultKnowledgeScenario(200,false,SUPPORTED_REGIONS[0]))).toContain('shanghai.gov.cn');
});
it('does not declare sufficient Chinese evidence when only international search results exist',async()=>{
  const response=researchFixture(),content=(response.output[1] as {content:{annotations:{url:string;title:string}[]}[]}).content[0];
  content.annotations[0].url='https://www.hse.gov.uk/event-safety/crowd-management.htm';content.annotations[2].url='https://www.policeconduct.gov.uk/hillsborough-report/executive-summary/operation-resolve-investigation';
  const engine=new SimulationEngine(DEFAULT_CONFIG);engine.step(70);
  const result=await new EvidenceResearchService().research(scenarioContext(engine,'campus','v'),{create:vi.fn().mockResolvedValue(response)},'mock',AbortSignal.timeout(1000));
  expect(result.bundle.status).toBe('insufficient_evidence');expect(result.bundle.missingCategories).toContain('cn_applicable_official');
});
it('refuses invented evidence identifiers after the China migration',async()=>{
  const draft=draftFixture();draft.decisionOptions[0].evidenceIds=['made-up-document'];
  await expect(new DecisionIntelligenceService(()=>mockAI(draft).client).analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
});
it('rejects legal mandates supported only by a research reference',async()=>{
  const draft=draftFixture();draft.decisionOptions[0].rationale='全国统一法律要求必须执行本方案。';draft.decisionOptions[0].evidenceIds=['ev-2'];
  await expect(new DecisionIntelligenceService(()=>mockAI(draft).client).analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
});
it('does not accept a forged in-force status or document number on an unreviewed URL',()=>{
  const base=get('cn-emergency-law-2024'),url='https://www.mem.gov.cn/unreviewed',item={...base,url,documentNumber:'模型伪造文号',legalStatus:'in_force' as const};
  const checked=new EvidenceValidator().validate([item],[{type:'url_citation',url,title:'未核实',start_index:0,end_index:0}])[0];
  expect(checked.documentNumber).toBeNull();expect(checked.legalStatus).toBe('unknown');
});
it('keeps old stored evidence valid while preserving added metadata on round-trip',()=>{
  const legacy={id:'old-user',title:'历史资料',organization:'用户已有资料',url:'https://www.hse.gov.uk/event-safety/crowd-management.htm',publishedAt:null,retrievedAt:null,summary:'已有摘要',sourceType:'Official guidance',mode:'built-in'};
  expect(EvidenceSchema.safeParse(legacy).success).toBe(true);
  const roundTrip=toEvidenceItem(EvidenceSchema.parse(toLegacyEvidence(get('cn-sports-safety-standard'))));expect(roundTrip.documentNumber).toBe('GB/T 44694—2024');expect(roundTrip.legalForce).toBe('recommended_standard');
  expect(catalogSource(get('cn-rain-warning-guide').url)?.evidenceId).toBe('cn-rain-warning-guide');
});
it('filters actual document status, numbering, categories and international references',()=>{
  expect(filterKnowledge(CHINA_KNOWLEDGE,defaultKnowledgeScenario(),{...filters,status:'in_force'}).map(e=>e.evidenceId)).toEqual(['cn-emergency-law-2024','cn-sports-safety-standard']);
  expect(filterKnowledge(CHINA_KNOWLEDGE,defaultKnowledgeScenario(),{...filters,search:'44694'})).toHaveLength(1);
  expect(filterKnowledge(BUILTIN_EVIDENCE.map(toEvidenceItem),defaultKnowledgeScenario(),{...filters,scope:'international',category:'国际参考资料'})).toHaveLength(7);
});
it('binds approvals and analysis caches to the selected region without changing engine state',async()=>{
  const service=new DecisionIntelligenceService(()=>mockAI().client),input=await aiInput(),first=await service.analyze(input),v=await service.validate(input,first.analysisId,'second-lane');
  const changed={...input,region:SUPPORTED_REGIONS[0]},second=await service.analyze(changed);expect(second.analysisId).not.toBe(first.analysisId);expect(second.snapshotVersion).toBe(first.snapshotVersion);
  await expect(service.validate(changed,first.analysisId,'second-lane')).rejects.toMatchObject({code:'stale_snapshot'});
  await expect(service.apply(changed,first.analysisId,'second-lane',v.validationToken!,true,'本机')).rejects.toMatchObject({code:'stale_snapshot'});
});
