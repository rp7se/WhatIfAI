import { useEffect,useState } from 'react';
import type { LocalEvidenceHit,LocalKnowledgeInventory } from '../types/localKnowledge';
import type { EvidenceRegion } from '../types/evidence';
import { knowledgeText as t,knowledgeIssueText } from '../i18n/knowledge';
import { legalDocumentType } from '../services/knowledge/legalTypes';

export function LocalEvidenceList({hits}:{hits:LocalEvidenceHit[]}){
  return <div className="evidence-list">{hits.map(hit=><article className="evidence-item" key={hit.sourceId} id={`evidence-${hit.sourceId}-${hit.chunkId??''}`}>
    <h4>{hit.originalUrl?<a href={hit.originalUrl} target="_blank" rel="noopener noreferrer">{hit.title}</a>:hit.title}</h4>
    <p>{legalDocumentType(hit,t.sourceTypes[hit.sourceType])} · {hit.issuingOrganization} · {hit.jurisdiction==='CN'?'中国大陆':hit.jurisdiction==='UK'?'英国':hit.jurisdiction}</p>
    <small>{t.local.sourceId}：{hit.sourceId} · {t.published}：{hit.publishedAt??t.unknown} · {t.local.score}：{hit.retrievalScore}</small>
    <p>{t.local.file}：{hit.filePath}{hit.pageOrSection?` · ${hit.pageOrSection}`:''}</p>
    {hit.provenance&&<><p>{t.local.originalFile}：{hit.provenance.originalFile} · {t.local.pdfPages}：{hit.pdfPages?.join('、')}</p><small>{t.local.originalHash}：{hit.provenance.originalSha256}</small></>}
    {hit.provenance&&<p>{hit.provenance.originalSourceStatus==='SOURCE_UNVERIFIED'?t.local.sourcePending:t.local.sourceChecked} · {hit.provenance.versionStatus==='CURRENT'&&hit.metadata.legalStatus==='in_force'?t.local.versionChecked:t.local.versionPending}。{hit.metadata.scopeNote}</p>}
    {hit.webProvenance&&<p>官方网页原件：{hit.webProvenance.originalFile} · 无 PDF 页码 · {hit.webProvenance.versionStatus==='CURRENT'?'版本已核对':'版本待核实，不进入有效决策证据'}<small>SHA256：{hit.webProvenance.originalSha256}</small></p>}
    <blockquote>{hit.excerpt}</blockquote>
    {!hit.originalUrl&&<p className="warning-text">{t.local.noUrl}</p>}
    <small>{t.local.boundary}</small>
  </article>)}</div>;
}
export function LocalKnowledgeStatus({inventory}:{inventory:LocalKnowledgeInventory}){
  return <div className="notice"><strong>{inventory.usableDocuments?t.local.loaded:t.local.notImported}</strong>
    <p>{t.local.counts(inventory.usableDocuments,inventory.listedDocuments,inventory.indexOnlyCount)}{t.local.summaryOnly}</p>
    {inventory.issues.map((issue,i)=><p key={i}>{issue.sourceId?`${issue.sourceId}：`:''}{knowledgeIssueText(issue.reason)}</p>)}
  </div>;
}
export function LocalKnowledgeBrowser({query,region}:{query:string;region:EvidenceRegion|null}){
  const [data,setData]=useState<{inventory:LocalKnowledgeInventory;results:LocalEvidenceHit[]}|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');
    const params=new URLSearchParams({query,...(region?{region:region.code}:{})});
    void fetch(`/api/ai/knowledge?${params}`,{signal:controller.signal}).then(async r=>{if(!r.ok)throw new Error();return r.json();}).then(value=>{if(!controller.signal.aborted)setData(value);}).catch(()=>{if(!controller.signal.aborted)setError(t.local.error);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[query,region?.code]);
  return <section><h3>{t.local.title}</h3><p className="muted small">{t.local.searchHint}</p>{loading&&<p role="status">{t.local.loading}</p>}{error&&<p role="alert">{error}</p>}{!loading&&data&&<><LocalKnowledgeStatus inventory={data.inventory}/><LocalEvidenceList hits={data.results}/>{!!data.inventory.usableDocuments&&!data.results.length&&<p>{t.local.noMatch}</p>}</>}</section>;
}
