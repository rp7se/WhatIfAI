import type { EvidenceItem } from '../../types/intelligence';
import { DEFAULT_JURISDICTION,type EvidenceRegion,type KnowledgeScenario } from '../../types/evidence';
import { CHINA_KNOWLEDGE } from './chinaCatalog';

export const HANDAN_REGION:EvidenceRegion={code:'CN-13-04',name:'河北省邯郸市',level:'city'};
export const SUPPORTED_REGIONS:EvidenceRegion[]=[{code:'CN-31',name:'上海市',level:'province'},{code:'CN-44',name:'广东省',level:'province'},{code:'CN-44-07',name:'江门市',level:'city'},{code:'CN-13',name:'河北省',level:'province'},HANDAN_REGION];
export const defaultKnowledgeScenario=(participants=200,rain=false,region:EvidenceRegion|null=null):KnowledgeScenario=>({...DEFAULT_JURISDICTION,region,eventType:'campus_welcome',participants,rain});
export const regionMatches=(scope:EvidenceRegion|null|undefined,actual:EvidenceRegion|null|undefined)=>!scope||!!actual&&(scope.code===actual.code||scope.level==='province'&&actual.code.startsWith(`${scope.code}-`));
export function canonicalSourceURL(value:string){try{const u=new URL(value);u.hash='';u.searchParams.sort();return u.toString();}catch{return '';}}
export function catalogSource(url:string){return CHINA_KNOWLEDGE.find(e=>e.url===url)??CHINA_KNOWLEDGE.find(e=>canonicalSourceURL(e.url)===canonicalSourceURL(url));}
export function assessEvidence(item:EvidenceItem,scenario:KnowledgeScenario=defaultKnowledgeScenario()){
  let legalStatus=item.legalStatus??'unknown',applicability:NonNullable<EvidenceItem['applicability']>='unknown',reason='适用范围或现行状态尚未核实，不作为直接管理依据。';
  if(item.expiresAt&&Date.parse(item.expiresAt)<=Date.now())legalStatus='expired';
  if(['expired','repealed','draft'].includes(legalStatus)){applicability='not_applicable';reason='已失效、废止或尚为草案，不能作为现行依据。';}
  else if(item.country!=='China'||!['CN','中国大陆'].includes(item.jurisdiction??'')){applicability='indirect_reference';reason='国际补充资料，不属于中国法律法规或中国官方管理依据。';}
  else if(!regionMatches(item.region,scenario.region)){applicability='not_applicable';reason=`仅适用于${item.region?.name}；当前活动所在地未匹配。`;}
  else if(item.evidenceId==='cn-large-event-regulation'||item.documentNumber==='国务院令第505号'){
    applicability='indirect_reference';reason=scenario.participants<1000?'当前参与者不足一千人，仅作背景参考，不认定条例必然适用。':'人数门槛已达到，仍须核实是否属于条例列举的公众活动及是否存在例外。';
  }else if(item.documentNumber==='GB/T 44694—2024'||item.documentNumber==='GB/T 44694-2024'){
    applicability=scenario.eventType==='mass_sports'&&legalStatus==='in_force'?'directly_applicable':'indirect_reference';reason='仅用于群众性体育赛事安全评估；属于推荐性标准，不是普通校园迎新的强制要求。';
  }else if(item.applicableEventTypes?.length&&!item.applicableEventTypes.includes(scenario.eventType)){
    applicability='indirect_reference';reason='当前活动类型未匹配资料适用类型。';
  }else if(item.effectiveAt&&Date.parse(item.effectiveAt)>Date.now()){applicability='not_applicable';reason='尚未到实施日期。';}
  else if(legalStatus==='in_force'&&item.applicability==='directly_applicable'&&item.linkStatus==='verified'){
    applicability='directly_applicable';reason='资料地域及活动范围匹配；具体义务仍须由负责人核实主体及条款。';
  }else if(item.legalForce==='administrative_guidance'||item.legalForce==='recommended_standard'){
    applicability='indirect_reference';reason='政策指导、预案或指南仅作管理参考，不自动形成全国统一的法定义务。';
  }
  return {...item,legalStatus,applicability,applicabilityReason:reason};
}
export function isDirectLegalBasis(item:EvidenceItem,scenario:KnowledgeScenario){const e=assessEvidence(item,scenario);return e.applicability==='directly_applicable'&&e.legalStatus==='in_force'&&e.legalForce==='binding'&&e.country==='China'&&!!catalogSource(e.url);}
export function knowledgePriority(item:EvidenceItem,scenario:KnowledgeScenario){
  const e=assessEvidence(item,scenario);if(e.applicability==='not_applicable')return 99;
  if(e.country!=='China'||e.sourceCategory==='international_supplementary')return 60;
  if(e.region)return 40;
  return ({national_law:10,administrative_regulation:11,departmental_policy:20,official_guidance:21,national_standard:30,industry_standard:31,peer_reviewed_research:50,official_incident_report:51} as Partial<Record<EvidenceItem['sourceType'],number>>)[e.sourceType]??55;
}
export type KnowledgeFilters={search:string;category:string;scope:string;status:string};
export function filterKnowledge(items:EvidenceItem[],scenario:KnowledgeScenario,filters:KnowledgeFilters){
  return items.map(e=>assessEvidence(e,scenario)).filter(e=>{
    const international=e.country!=='China'||e.sourceCategory==='international_supplementary';
    const scope=filters.scope==='all'||filters.scope==='international'&&international||filters.scope==='national'&&!international&&!e.region||filters.scope==='province'&&!international&&e.region?.level==='province'||filters.scope==='city'&&!international&&e.region?.level==='city'||filters.scope==='applicable'&&!international&&regionMatches(e.region,scenario.region);
    const category=filters.category==='all'||filters.category==='法律法规'&&['national_law','administrative_regulation'].includes(e.sourceType)||filters.category==='国家及行业标准'&&['national_standard','industry_standard'].includes(e.sourceType)||filters.category==='地方管理规定'&&!!e.region||filters.category==='研究论文'&&['peer_reviewed_research','international_research','preprint'].includes(e.sourceType)||filters.category==='真实事件案例'&&e.sourceType==='official_incident_report'||filters.category==='国际参考资料'&&international||e.scenarioTags?.includes(filters.category);
    const status=filters.status==='all'||e.legalStatus===filters.status;
    const search=[e.title,e.publisher,e.documentNumber,e.scopeNote,e.relevantFinding].join(' ').toLowerCase().includes(filters.search.trim().toLowerCase());
    return scope&&category&&status&&search;
  }).sort((a,b)=>knowledgePriority(a,scenario)-knowledgePriority(b,scenario));
}
