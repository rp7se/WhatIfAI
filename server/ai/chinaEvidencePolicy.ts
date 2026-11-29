import type { EvidenceItem } from '../../src/types/intelligence';
import type { KnowledgeScenario } from '../../src/types/evidence';
import { assessEvidence,catalogSource,defaultKnowledgeScenario,knowledgePriority } from '../../src/services/knowledge/policy';

export const CHINA_OFFICIAL_DOMAINS=['www.gov.cn','flk.npc.gov.cn','xzfg.moj.gov.cn','mem.gov.cn','cma.gov.cn','moe.gov.cn','samr.gov.cn','std.samr.gov.cn','openstd.samr.gov.cn','sport.gov.cn','policy.mofcom.gov.cn','moj.gov.cn'];
export const LOCAL_DOMAINS=['shanghai.gov.cn','sh.gov.cn','gd.gov.cn','jiangmen.gov.cn'];
export const INTERNATIONAL_DOMAINS=['hse.gov.uk','gov.uk','fema.gov','who.int','policeconduct.gov.uk'];
export const RESEARCH_SOURCE_DOMAINS=['pubmed.ncbi.nlm.nih.gov','pmc.ncbi.nlm.nih.gov','nature.com','sciencedirect.com','link.springer.com','journals.sagepub.com','tandfonline.com','frontiersin.org','arxiv.org'];
const matches=(host:string,domain:string)=>host===domain||host.endsWith(`.${domain}`);
export function researchDomains(scenario:KnowledgeScenario){
  const code=scenario.region?.code;
  const local=code==='CN-31'?['shanghai.gov.cn','sh.gov.cn']:code?.startsWith('CN-44')?['gd.gov.cn',...(code==='CN-44-07'?['jiangmen.gov.cn']:[])]:[];
  return [...CHINA_OFFICIAL_DOMAINS,...local,...RESEARCH_SOURCE_DOMAINS,...INTERNATIONAL_DOMAINS];
}
export function sourceMetadata(url:string,title:string):Partial<EvidenceItem>{
  const known=catalogSource(url);
  if(known){const {evidenceId,retrievedAt,relevantFinding,supportingClaims,...metadata}=known;return metadata;}
  const host=new URL(url).hostname,uk=['hse.gov.uk','gov.uk','policeconduct.gov.uk'].some(d=>matches(host,d));
  const cn=CHINA_OFFICIAL_DOMAINS.some(d=>matches(host,d))||LOCAL_DOMAINS.some(d=>matches(host,d));
  const region=matches(host,'shanghai.gov.cn')||matches(host,'sh.gov.cn')?{code:'CN-31',name:'上海市',level:'province' as const}:matches(host,'jiangmen.gov.cn')?{code:'CN-44-07',name:'江门市',level:'city' as const}:matches(host,'gd.gov.cn')?{code:'CN-44',name:'广东省',level:'province' as const}:null;
  const incident=!cn&&INTERNATIONAL_DOMAINS.some(d=>matches(host,d))&&/investigat|inquir|hillsborough|after.action.report|operation.resolve/i.test(`${url} ${title}`);
  return {country:cn?'China':uk?'United Kingdom':null,jurisdiction:cn?'CN':uk?'UK':null,region,publisher:host,issuingAuthority:null,
    sourceType:cn?'official_guidance':incident?'official_incident_report':matches(host,'arxiv.org')?'preprint':RESEARCH_SOURCE_DOMAINS.some(d=>matches(host,d))?'peer_reviewed_research':'official_guidance',
    sourceCategory:cn?region?'local_reference':'china_primary':'international_supplementary',legalStatus:'unknown',legalForce:incident?'case_observation':cn?'unknown':uk?'administrative_guidance':'research_evidence',
    publishedAt:null,effectiveAt:null,expiresAt:null,lastVerifiedAt:null,documentNumber:null,applicability:cn?'unknown':'indirect_reference',
    originalUrl:url,linkStatus:'not_checked',linkCheckedAt:null,applicableEventTypes:[],scenarioTags:[],
    peerReviewStatus:cn||uk?'not_applicable':'unverified',scopeNote:'新检索来源元数据尚未独立核实，不推断现行效力、文号或直接适用性。'};
}
export function assessForScenario(item:EvidenceItem,scenario=defaultKnowledgeScenario()) {return assessEvidence(item,scenario);}
export function prioritizedEvidence(items:EvidenceItem[],scenario:KnowledgeScenario){return items.map(e=>assessForScenario(e,scenario)).sort((a,b)=>knowledgePriority(a,scenario)-knowledgePriority(b,scenario));}
