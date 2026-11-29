import {useState} from 'react';
import type {DecisionValidationRecord as RecordType} from '../../server/ai/decisionValidationRecord';
import type {DecisionAnalysis} from '../types/intelligence';
import {DecisionEngineeringView} from './DecisionEngineeringView';
import {LocalEvidenceList} from './LocalKnowledgePanel';
import {ApprovalDialog} from './ApprovalDialog';
import {dateTime} from '../i18n/zh';

export function DecisionValidationRecord(){
  const [record,setRecord]=useState<RecordType|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[review,setReview]=useState<DecisionAnalysis['decisionOptions'][number]|null>(null);
  const load=async()=>{setBusy(true);setError('');setReview(null);try{const response=await fetch('/api/ai/validation-result');if(!response.ok)throw new Error();setRecord(await response.json());}catch{setError('无法读取本地联调记录；未发起模型调用。');}finally{setBusy(false);}};
  const a=record?.analysis;
  return <section className="panel" aria-label="真实决策联调记录"><div className="panel-heading"><h2>真实决策联调记录</h2><button className="button secondary" onClick={()=>void load()} disabled={busy}>{busy?'正在核验记录…':'查看本次真实联调记录'}</button></div>
    <p className="muted small">仅按需读取并重新校验已保存的响应，不调用模型，不改变当前演练。真实结果不会替换为预设演示。</p>
    {error&&<p role="alert">{error}</p>}
    {record&&!record.available&&<p role="status">尚无本次真实联调记录。</p>}
    {record?.available&&<><p role="status">{record.realAPI?'真实接口调用记录':'未发起真实模型请求'} · {record.status==='PASS'&&record.revalidated?'严格校验通过':record.status==='BLOCKED'?'调用被阻塞':'未通过完整验证'}</p><p>实际返回模型：{record.model??'不可用'}；输入标记：{record.usage?.inputTokens??'未知'}；输出标记：{record.usage?.outputTokens??'未知'}；耗时：{record.durationMs===null?'不可用':`${record.durationMs} 毫秒`}。</p><p>上游请求编号：{record.usage?.responseIds?.length?record.usage.responseIds.join('、'):'未获得'}；计费：未知；客户端超时不能证明上游已经终止。此记录未包含取消阶段和网关排队证据。</p>{record.failureMessage&&<p role="alert">{record.failureMessage}</p>}</>}
    {a&&<><p>只读快照 · {dateTime(a.generatedAt)} · 模拟第 {a.simulationTime} 秒；与当前演练分别展示，不能直接应用。</p><h3>{a.situationSummary}</h3><DecisionEngineeringView analysis={a}/><h3>本地官方证据</h3><LocalEvidenceList hits={a.evidenceBundle.localEvidence??[]}/><details><summary>查看核验后的逐字引用</summary>{a.localReasoning?.evidenceCitations.map(c=><blockquote key={c.citationId}>{c.quote}<small>{a.evidenceBundle.localEvidence?.find(h=>h.sourceId===c.sourceId)?.title} · {c.pageNumber?`PDF第${c.pageNumber}页`:'官方网页'} · {c.clause}</small></blockquote>)}</details><h3>推荐与不确定性</h3><p>{a.recommendationRationale}</p><ul>{a.unknowns.map((s,i)=><li key={i}>{s}</li>)}</ul>{a.decisionOptions.map(o=><article key={o.decisionId}><h3>{o.title}</h3><p>{o.rationale}</p><p>潜在代价：{o.sideEffects.join('；')}</p><button className="button secondary" onClick={()=>setReview(o)}>查看人工审核内容：{o.title}</button></article>)}</>}
    {a&&review&&<ApprovalDialog readOnly analysis={a} action={{actionId:'read-only-validation-record',actionType:review.actionType as 'add-lane',description:review.title,reasoning:review.rationale,prerequisites:review.validation?.checks??[],effects:review.expectedEffects,assumptions:review.prerequisites,risks:review.risks,evidenceReferences:review.evidenceIds,requiresApproval:true,status:'awaiting-approval',requestedAt:a.simulationTime,appliedAt:null,operator:null,rejectionReason:null}} onCancel={()=>setReview(null)} onConfirm={()=>{}}/>}
  </section>;
}
