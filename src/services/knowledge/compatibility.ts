import type { Evidence } from '../../types/decision';
import type { EvidenceItem } from '../../types/intelligence';
import { catalogSource } from './policy';

export function toLegacyEvidence(item:EvidenceItem):Evidence{
  const {evidenceId,publisher,relevantFinding,relevanceToScenario,supportingClaims,sourceType,peerReviewStatus,...metadata}=item;
  return {...metadata,id:evidenceId,organization:publisher,summary:relevantFinding,knowledgeType:sourceType,
    sourceType:sourceType==='official_incident_report'?'Case material · unverified':['peer_reviewed_research','preprint','international_research'].includes(sourceType)?'Research · unverified':sourceType==='other'?'Industry · unverified':'Official guidance',mode:item.retrievedAt?'live':'built-in'};
}
export function toEvidenceItem(e:Evidence):EvidenceItem{
  const found=catalogSource(e.url),known=e.knowledgeType||e.title===found?.title?found:undefined,host=new URL(e.url).hostname;
  const uk=host==='hse.gov.uk'||host.endsWith('.hse.gov.uk')||host.endsWith('policeconduct.gov.uk');
  return {...known,evidenceId:e.id,title:e.title,publisher:e.organization,url:e.url,publishedAt:e.publishedAt,retrievedAt:e.retrievedAt,
    sourceType:e.knowledgeType??known?.sourceType??(e.id==='helbing-2000'?'preprint':e.sourceType==='Official guidance'?'official_guidance':e.sourceType==='Research · unverified'?'international_research':e.sourceType==='Case material · unverified'?'official_incident_report':'other'),
    peerReviewStatus:e.sourceType==='Official guidance'?'not_applicable':'unverified',jurisdiction:uk?'UK':e.jurisdiction??known?.jurisdiction??null,
    country:uk?'United Kingdom':e.country??known?.country??null,region:e.region??known?.region??null,
    sourceCategory:uk?'international_supplementary':e.sourceCategory??known?.sourceCategory??'international_supplementary',
    legalStatus:e.legalStatus??known?.legalStatus??'unknown',legalForce:e.legalForce??known?.legalForce??(e.sourceType==='Research · unverified'?'research_evidence':'unknown'),
    applicability:uk?'indirect_reference':e.applicability??known?.applicability??'unknown',
    issuingAuthority:host.endsWith('hse.gov.uk')?'英国健康与安全执行局':e.issuingAuthority??known?.issuingAuthority??e.organization,documentNumber:e.documentNumber??known?.documentNumber??null,
    effectiveAt:e.effectiveAt??known?.effectiveAt??null,expiresAt:e.expiresAt??known?.expiresAt??null,lastVerifiedAt:e.lastVerifiedAt??known?.lastVerifiedAt??null,
    applicableEventTypes:e.applicableEventTypes??known?.applicableEventTypes??[],scenarioTags:e.scenarioTags??known?.scenarioTags??[],originalUrl:e.originalUrl??known?.originalUrl??e.url,
    linkStatus:e.linkStatus??known?.linkStatus??'not_checked',linkCheckedAt:e.linkCheckedAt??known?.linkCheckedAt??null,scopeNote:e.scopeNote??known?.scopeNote??(uk?'英国经验补充，不是中国法律法规。':'适用范围待核实。'),
    relevantFinding:e.summary,relevanceToScenario:known?.relevanceToScenario??'旧资料兼容索引，尚未独立核实其对中国校园的适用性。',
    limitations:e.limitations??known?.limitations??['现行状态及链接未在本轮独立核验。','国际经验不能作为中国法律或当地管理要求。'],supportingClaims:[{claimId:`${e.id}-source`,text:e.summary}],
  };
}
