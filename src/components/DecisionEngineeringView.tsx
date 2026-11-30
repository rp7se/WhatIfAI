import {useState} from 'react';
import type {AnalysisProgress,DecisionAnalysis,AIApplyReceipt,ExecutionFailureReceipt} from '../types/intelligence';
import {aiText as t} from '../i18n/intelligence';

export function DecisionProgress({progress,localDemo=false,modelLabel='Claude 分析'}:{progress:AnalysisProgress|null|undefined;localDemo?:boolean;modelLabel?:string}){
  if(!progress)return null;
  return <section aria-label={t.engineering.progress}><strong>{t.engineering.lifecycle[progress.state]}</strong><ol>{(Object.keys(t.engineering.steps) as AnalysisProgress['steps'][number]['step'][]).map(step=>{
    const status=progress.steps.find(s=>s.step===step)?.status;
    return <li key={step}>{step==='claude'&&localDemo?'外部模型':step==='claude'&&modelLabel?modelLabel:t.engineering.steps[step]}：{step==='claude'&&localDemo?'本地演示未调用':step==='review'&&status==='completed'&&progress.state==='READY_FOR_REVIEW'?'已具备审核条件，尚未批准':status?t.engineering.stepStatus[status]:t.engineering.notStarted}</li>;
  })}</ol></section>;
}
export function DecisionEngineeringView({analysis:a}:{analysis:DecisionAnalysis}){
  const [compared,setCompared]=useState(a.decisionOptions.map(o=>o.decisionId)),[focused,setFocused]=useState(a.recommendedOptionId??a.decisionOptions[0]?.decisionId);
  if(!a.context)return null;
  const c=a.context,p=c.people,option=a.decisionOptions.find(o=>o.decisionId===focused);
  return <section aria-label={t.engineering.context}>
    <h3>{t.engineering.context}</h3><p>{t.engineering.population(p)}</p><p>{t.engineering.unavailableNote}</p><p>演练地区：{c.region?.name??'未指定省市'}；未指定具体区县或学校。学校应急预案、官方预警接收、工作人员收悉及传播延迟均尚未提供，不能由降雨脚本或模型推断。</p>
    <details><summary>{t.engineering.contextIdentity}</summary><p>{c.simulationId} · {c.snapshotTimestamp}</p><p>{a.contextHash}</p><p>{t.engineering.modelBoundary}</p></details>
    <h4>{t.engineering.admission}</h4><ul>{a.evidenceBundle.admission?.map(item=><li key={item.sourceId}>{item.title}：{t.engineering.admissionStates[item.status]}。{item.reason}</li>)}</ul>
    <h3>{t.engineering.compare}</h3><div>{a.decisionOptions.map(o=><label key={o.decisionId}><input type="checkbox" checked={compared.includes(o.decisionId)} onChange={()=>setCompared(previous=>previous.includes(o.decisionId)?previous.filter(id=>id!==o.decisionId):[...previous,o.decisionId])}/>{o.title} </label>)}</div>
    {compared.length<2?<p>{t.engineering.selectTwo}</p>:<div className="table-wrap"><table><thead><tr><th>{t.engineering.dimension}</th>{a.decisionOptions.filter(o=>compared.includes(o.decisionId)).map(o=><th key={o.decisionId}>{o.title}{a.recommendedOptionId===o.decisionId?` · ${t.engineering.recommended}`:''}</th>)}</tr></thead><tbody>{(Object.keys(t.engineering.dimensions) as (keyof typeof t.engineering.dimensions)[]).map(key=><tr key={key}><th>{t.engineering.dimensions[key]}</th>{a.decisionOptions.filter(o=>compared.includes(o.decisionId)).map(o=><td key={o.decisionId}>{a.decisionReasoning?.comparison.find(row=>row.optionId===o.decisionId)?.[key]??t.engineering.unavailable}</td>)}</tr>)}</tbody></table></div>}
    <div role="tablist" aria-label={t.engineering.optionTabs}>{a.decisionOptions.map(o=><button type="button" role="tab" aria-selected={o.decisionId===focused} key={o.decisionId} className="button secondary small-button" onClick={()=>setFocused(o.decisionId)}>{o.title}</button>)}</div>
    {option?.details&&<div role="tabpanel"><h4>{option.title} · {t.engineering.resources}</h4><ul>{option.details.resourceRequirements.map((v,i)=><li key={i}>{v}</li>)}</ul>
      <p>{t.engineering.action}：{c.capabilities.find(cap=>cap.actionType===option.actionType)?.description??t.engineering.manualOnly}</p>
      <h4>{t.engineering.chain}</h4>{option.details.chainEvents.map((chain,i)=><article key={i}><p>{chain.expectedChange} → {chain.possibleEvent}</p><p>{chain.rationale}</p><p>{t.engineering.hypothesis} · {t.confidenceLabels[chain.confidence]}</p><ul>{chain.risks.map((v,j)=><li key={j}>{v}</li>)}</ul><p>{chain.monitoringIndicators.join('；')}</p></article>)}
      <h4>{t.engineering.claims}</h4>{option.details.claims.map((claim,i)=><p key={i}>{t.engineering.claimTypes[claim.kind]}：{claim.text} {claim.rationale}</p>)}
    </div>}
    {a.decisionReasoning&&<><h4>{t.engineering.tradeoffs}</h4><ul>{a.decisionReasoning.rejectedAlternatives.map(row=><li key={row.optionId}>{a.decisionOptions.find(o=>o.decisionId===row.optionId)?.title}：{row.reason}</li>)}</ul><h4>{t.engineering.revisit}</h4><ul>{a.decisionReasoning.revisitConditions.map((v,i)=><li key={i}>{v}</li>)}</ul></>}
  </section>;
}
export function ExecutionChanges({receipt}:{receipt:AIApplyReceipt}){
  if(!receipt.changes)return null;const d=receipt.changes;
  return <section aria-label={t.engineering.receipt}><h4>{t.engineering.receipt}</h4><p>{t.engineering.simulationOnly}</p>
    <p>{t.engineering.delta(d.people,d.queue)}</p><p>当前指标：队列状态人数，不是全部等待需求。队列减少可能来自改道；未签到人数、服务中人数和人员目标需分别检查。</p><h4>尚未发生或尚不能确认的预期变化</h4><p>{d.stations.some(s=>s.afterEnabled&&!s.afterReady)?'备用设施已启用但尚未就绪；不能认定通道已具备服务能力。':'设施是否就绪以逐项回执为准；不推定现场容量。'}{d.staff.length?'已记录岗位和目标变更，工作人员到岗仍需后续推进确认。':'本次未记录工作人员岗位变化。'}</p><p>仍存风险：人员改道可能将压力转移到其他区域。真实等待时长、疏散成功率和事故概率不可用，不能由本次模拟回执推断。</p>
    {d.stations.map(s=><p key={s.id}>{t.station[s.id as keyof typeof t.station]??s.id}：{t.engineering.stationStatus(s.beforeEnabled,s.beforeReady)} → {t.engineering.stationStatus(s.afterEnabled,s.afterReady)}</p>)}
    {d.staff.map(s=><p key={s.id}>{s.id}：{t.station[s.before as keyof typeof t.station]??s.before} → {t.station[s.after as keyof typeof t.station]??s.after}；{t.engineering.destination}（{s.destination.x}，{s.destination.y}）。{t.engineering.arrivalPending}</p>)}
    {d.zones.length?d.zones.map(z=><p key={z.id}>{z.id}：{z.before} → {z.after}</p>):<p>{t.engineering.noImmediateZoneChange}</p>}
    <p>{t.engineering.eventCount(d.eventsAdded.length)}</p>
  </section>;
}
export function ExecutionFailureView({receipt}:{receipt:ExecutionFailureReceipt}){
  return <section className="ai-error" aria-label={t.engineering.failedReceipt}><h3>{t.engineering.failedReceipt}</h3>
    <p>{receipt.reportedOutcome==='partial'?t.engineering.partialRejected:receipt.reportedOutcome==='failed'?t.engineering.allFailed:t.engineering.resultUnavailable}</p>
    <p>{t.engineering.noChangesAccepted}</p><p>{t.engineering.beforeFailure(receipt.beforeMetrics.total,receipt.beforeMetrics.arrived,receipt.beforeMetrics.waiting)}</p>
    <p>{t.engineering.afterFailureUnavailable}</p><p>{t.engineering.successUnavailable}</p>
    <ul>{receipt.failedActions.map((action,i)=><li key={i}>{t.engineering.failedAction}：{t.engineering.actionNames[action.actionType as keyof typeof t.engineering.actionNames]??t.engineering.unavailable}；{action.message}</li>)}</ul>
  </section>;
}
