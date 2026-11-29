import {useEffect,useState} from 'react';
import type {KnowledgeAudit,KnowledgeStage} from '../types/knowledgeAudit';
import type {EvidenceRegion} from '../types/evidence';
export const knowledgeStageLabels:Record<KnowledgeStage,string>={METADATA_ONLY:'仅有索引',FULL_TEXT_IMPORTED:'正文已导入，版本待核实',VERIFIED_VERSION_ONLY:'仅公布版本已核对',VERIFIED_CURRENT:'现行版本已核对',VERIFIED_HISTORICAL:'历史版本',DRAFT_ONLY:'仅草案动态',NOT_FOUND:'尚未取得',NOT_APPLICABLE:'当前地区不适用'};
const flag=(value:boolean)=>value?'是':'否';
export function KnowledgeIntegrityPanel({region}:{region:EvidenceRegion|null}){
 const [data,setData]=useState<KnowledgeAudit|null>(null),[error,setError]=useState('');
 useEffect(()=>{const controller=new AbortController();setData(null);setError('');void fetch('/api/ai/knowledge/audit?region='+encodeURIComponent(region?.code??'CN'),{signal:controller.signal}).then(async r=>{if(!r.ok)throw new Error();return r.json();}).then(d=>{if(!controller.signal.aborted)setData(d);}).catch(()=>{if(!controller.signal.aborted)setError('无法读取完整性核验结果，未沿用历史状态冒充本次通过。');});return ()=>controller.abort();},[region?.code]);
 return <section aria-label="知识库独立核验"><h3>知识库完整性与证据准入</h3><p>原件、网页抓取、正文、版本、现行效力、检索和决策准入分别核验。文件哈希通过不代表法规现行有效。</p>{error&&<p role="alert">{error}</p>}{!data&&!error&&<p role="status">正在按实际文件核对…</p>}{data&&<>
  <p>原始索引 {data.counts.originalIndexCount} 条 · 当前旧索引 {data.counts.currentLegacyIndexCount} 条 · 正文记录 {data.counts.documentRecordCount} 份 · 已取得正文 {data.counts.fullTextCount} 份 · 当前地区可检索 {data.counts.indexedForRetrievalCount} 份 · 决策准入 {data.counts.decisionAdmittedCount} 份。</p>
  <p>历史记录中的 {data.counts.historicalMetadataSubsetCount} 行是当时未导入正文的子集，不是完整索引。当前旧索引中 {data.counts.legacyWithOwnBody} 条已有独立正文，{data.counts.legacyWithoutOwnBody} 条没有独立正文；另有 {data.counts.legacyAliasCount} 条附件别名，不重复计数。</p>
  {data.issues.map((e,i)=><p className="warning-text" key={i}>{e}</p>)}
  <details><summary>逐份查看原文、版本与准入</summary>{data.records.map(r=><article className="evidence-item" key={r.sourceId}><h4>{r.title}</h4><p>{r.issuingAuthority??'机构尚未提供'} · {r.documentType} · {r.documentNumber??'文号未核实'}</p><strong>{knowledgeStageLabels[r.status]}</strong><p>原件取得：{flag(r.originalFileObtained)}；正文取得：{flag(r.fullTextObtained)}；正文哈希：{flag(r.bodyHashVerified)}；原件哈希：{flag(r.documentHashVerified)}；网页抓取哈希：{flag(r.captureHashVerified)}；公布版本：{flag(r.versionVerified)}；现行效力：{flag(r.currentValidityConfirmed)}；进入检索：{flag(r.indexedForRetrieval)}；决策准入：{flag(r.decisionAdmitted)}。</p>
   {r.applicability==='indirect'&&<p>仅间接组织协调参考，不能直接转换为校园执行措施。</p>}{r.aliasOf&&<p>附件别名，对应来源：{r.aliasOf}</p>}
   <p>原件：{r.originalFilePath??'未取得'}；原件实际 SHA256：{r.originalDocumentSha256??'未取得'}。</p>{r.captureFilePath&&<p>网页抓取：{r.captureFilePath}；SHA256：{r.captureSha256}。{r.captureRole==='filing_directory'?'这是备案目录，不是该文件原件。':'载体为官方网页，不冒充官方PDF。'}</p>}
   {r.pageMapping.length>0&&<p>PDF 页码映射：{r.pageMapping.map(p=>p.page).join('、')}。</p>}{r.articleMapping.length>0&&<p>官方网页条款映射：{r.articleMapping.map(a=>a.label).join('、')}；不虚构 PDF 页码。</p>}
   {r.notes.map((note,i)=><p key={i}>{note}</p>)}{r.officialSourceUrl&&<a target="_blank" rel="noopener noreferrer" href={r.officialSourceUrl}>查看官方来源</a>}
  </article>)}</details>
  <details><summary>查看原始索引与正文对照</summary>{data.legacyCrosswalk.map(r=><p key={r.sourceId}>{r.sourceId}：{r.hasOwnBody?'有独立正文':'无独立正文'}{r.aliasOf?' · 附件别名':''} · {knowledgeStageLabels[r.status]}</p>)}</details>
 </>}</section>;
}
