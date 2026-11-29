import {legalDocumentTypes} from '../services/knowledge/legalTypes';
import audit from '../../knowledge/handan-audit.json';
const labels:Record<string,string>={VERIFIED_CURRENT:'已核对现行版本',VERIFIED_VERSION_ONLY:'公布版本已保存，效力待核实',VERIFIED_HISTORICAL:'历史版本，不参与当前决策',METADATA_ONLY:'仅有索引，缺少完整原文',DRAFT_ONLY:'草案动态，不作现行依据',NOT_FOUND:'尚未提供'};
export function HandanKnowledgeAudit(){
  return <section aria-label="邯郸地区资料核验"><h3>河北省邯郸市 · 官方资料核验</h3><p>本次新增河北省正文一份、国家修改决定一份；邯郸市完整原文尚未取得。新增资料尚未获准进入有效决策证据，不能以备案目录或草案替代法规。</p>
    <details><summary>查看地方资料、版本和缺失项</summary>{audit.sources.filter(s=>s.jurisdiction.province||s.sourceId==='cn-emergency-law-amendment-2026').map(s=><article className="evidence-item" key={s.sourceId}><h4>{s.documentTitle}</h4><p>{s.issuingAuthority??'发布主体待提供'} · {legalDocumentTypes[s.sourceId]??'资料类型待核实'} · {s.documentNumber??'未核实文号'}</p><strong>{labels[s.legalStatus]??'待核实'}</strong><p>{s.verificationNotes}</p>{s.officialSourceUrl&&<a href={s.officialSourceUrl} target="_blank" rel="noopener noreferrer">查看官方核验入口</a>}</article>)}</details>
  </section>;
}
