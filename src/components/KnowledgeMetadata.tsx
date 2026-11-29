import type { EvidenceItem } from '../types/intelligence';
import type { KnowledgeScenario } from '../types/evidence';
import { assessEvidence,defaultKnowledgeScenario,isDirectLegalBasis } from '../services/knowledge/policy';
import { knowledgeText as t } from '../i18n/knowledge';
import { dateTime } from '../i18n/zh';
import { legalDocumentType } from '../services/knowledge/legalTypes';

export function KnowledgeMetadata({item,scenario=defaultKnowledgeScenario()}:{item:EvidenceItem;scenario?:KnowledgeScenario}){
  const e=assessEvidence(item,scenario);
  const historical=e.documentNumber==='中华人民共和国主席令第二十五号'&&e.expiresAt==='2026-11-06';
  const region=e.region?.name??(e.country==='China'?'中国大陆 · 全国':e.jurisdiction==='UK'?'英国':'国际或待核实');
  return <div className="knowledge-metadata">
    <dl className="source-dates">
      <dt>{t.authority}</dt><dd>{e.issuingAuthority??e.publisher}</dd>
      <dt>{t.number}</dt><dd>{e.documentNumber??t.unknown}</dd>
      <dt>{t.published}</dt><dd>{e.publishedAt??t.unknown}</dd>
      <dt>{t.effective}</dt><dd>{e.effectiveAt??t.unknown}</dd>
      {e.expiresAt&&<><dt>{historical?'版本被修正日期':t.expires}</dt><dd>{e.expiresAt}</dd></>}
      <dt>{t.status}</dt><dd>{historical?'历史文本已被修正（不代表整部法律失效）':t.legalStatuses[e.legalStatus]}</dd>
      <dt>{t.sourceRegion}</dt><dd>{region}</dd>
      <dt>{t.type}</dt><dd>{legalDocumentType(e,t.sourceTypes[e.sourceType])} · {t.forces[e.legalForce??'unknown']}</dd>
      <dt>{t.verified}</dt><dd>{e.lastVerifiedAt??t.unknown}</dd>
      {e.retrievedAt&&<><dt>检索记录时间</dt><dd>{dateTime(e.retrievedAt)}</dd></>}
    </dl>
    <p><strong>{t.applicability[e.applicability]}</strong> · {isDirectLegalBasis(e,scenario)?'可作为总体法律框架，具体条款须复核':'不作为已确认的直接法律依据'}</p>
    <p>{historical?'该条为被后续修正的历史完整文本，不能冒充当前整编法律依据。':e.applicabilityReason}</p><p>{t.scopeNote}：{e.scopeNote??e.relevanceToScenario}</p>
    <small>{t.linkStatuses[e.linkStatus??'not_checked']}{e.linkCheckedAt?` · ${e.linkCheckedAt}`:''}；核对日期不代表本次联网检索。</small>
  </div>;
}
