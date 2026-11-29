import {Link,useInRouterContext} from 'react-router-dom';
import {experienceText} from '../i18n/experience';
import {legalDocumentType} from '../services/knowledge/legalTypes';
import {analysisModeLabel} from '../i18n/analysisMode';
import { useWorkspace } from '../state/WorkspaceProvider';
import { aiText as t } from '../i18n/intelligence';
import { ApprovalDialog } from './ApprovalDialog';
import { DataList } from './ui';
import { zoneName } from './CausalityGraph';
import { dateTime } from '../i18n/zh';
import type { EvidenceItem } from '../types/intelligence';
import type { Metrics } from '../types/simulation';
import { KnowledgeMetadata } from './KnowledgeMetadata';
import { defaultKnowledgeScenario } from '../services/knowledge/policy';
import { LocalEvidenceList,LocalKnowledgeStatus } from './LocalKnowledgePanel';
import {DecisionProgress,DecisionEngineeringView,ExecutionChanges,ExecutionFailureView} from './DecisionEngineeringView';

export function EvidenceLinks({items}:{items:EvidenceItem[]}){
  return <div className="ai-evidence-links">{items.map((item,i)=><a href={item.url} target="_blank" rel="noopener noreferrer" key={item.evidenceId} title={item.title}>[{i+1}] {legalDocumentType(item,t.sources[item.sourceType])}</a>)}</div>;
}
const stationName=(id:string)=>t.station[id as keyof typeof t.station]??'其他岗位';
const metricRows=(m:Metrics):[string,string][]=>[
  ['未完成签到需求',`${m.awaitingCheckIn} 人`],['前往服务点',`${m.movingToQueue} 人`],['正在签到',`${m.inService} 人`],
  ['实际排队',`${m.waiting} 人`],['平均签到等待',m.averageWait===null?'未知':`${(m.averageWait/60).toFixed(2)} 分钟`],['历史最大排队',`${m.maxQueue} 人`],['已完成签到',`${m.checkedIn} 人`],['活动延迟',`${(m.scheduleDelay/60).toFixed(2)} 分钟`],
  ...Object.entries(m.zonePopulation).map(([id,n]):[string,string]=>[`${zoneName(id)}人数`,`${n} 人`]),
  ...Object.entries(m.zoneOccupancyRate).map(([id,n]):[string,string]=>[`${zoneName(id)}网格占用率`,n===null?'未知':`${n.toFixed(1)}%`]),
  ...Object.entries(m.staffAssignments).map(([id,staff]):[string,string]=>[stationName(id),staff.join('、')||'无在岗人员']),
];
export function AIIntelligencePanel({showTrigger=true,disabled=false}:{showTrigger?:boolean;disabled?:boolean}){
  const w=useWorkspace(),ai=w.intelligence,a=ai.analysis,inRouter=useInRouterContext();
  const canAnalyze=w.sim.started&&!w.sim.snapshot.halted&&!w.sim.snapshot.complete&&w.sim.snapshot.causalEvents.some(e=>e.eventType!=='WORLD_INITIALIZED');
  return <section className="ai-intelligence" aria-label="证据与决策分析">
    <div className="ai-mode"><strong>{a?analysisModeLabel(a):ai.busy==='analyze'?'正在分析':ai.progress?.state==='CANCELLED'?'分析已取消':ai.error?'分析失败 · '+ai.error:ai.progress?'分析已请求，等待结果':t.pending}</strong>{a&&<small>{a.usage.cached?'已复用分析缓存 · ':''}{dateTime(a.generatedAt)}</small>}</div>
    <label className="form-field"><span>{t.eventDescription}</span><textarea rows={2} maxLength={1400} placeholder={t.eventPlaceholder} value={ai.eventDescription} disabled={!!ai.busy} onChange={e=>ai.setEventDescription(e.target.value)}/></label>
    <label className="form-field"><span>{t.evidenceMode}</span><select value={ai.evidenceMode} disabled={!!ai.busy} onChange={e=>ai.setEvidenceMode(e.target.value as 'local'|'native_search')}><option value="local">{t.localKnowledgeMode}</option><option value="native_search">{t.nativeSearchMode}</option></select></label>
    <p className="muted small">{t.localBoundary}</p>
    {showTrigger&&<button className="button primary" disabled={!canAnalyze||!!ai.busy||disabled} onClick={()=>void ai.analyze(ai.providerConfigured===false)}>{ai.providerConfigured===false?'开始本地演示分析':t.analyze}</button>}
    {!canAnalyze&&<p className="muted small">{t.initial}</p>}
    {ai.busy&&<p role="status" className="ai-progress">{ai.busy==='analyze'?t.analyzing:ai.busy==='validate'?t.validating:t.applying}</p>}
    {ai.requestDiagnostic&&<details open><summary>本次真实请求诊断（不代表业务成功）</summary><dl>{Object.entries(ai.requestDiagnostic).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value??'未知'}</dd></div>)}</dl></details>}
    <DecisionProgress modelLabel="GPT 分析" progress={ai.progress} localDemo={a?.mode==='LOCAL_DEMO'||ai.localDemoRequested}/>
    {ai.busy==='analyze'&&<button className="button secondary" onClick={ai.cancelAnalysis}>{t.engineering.cancel}</button>}
    {ai.error&&<div role="alert" className="ai-error"><p>{ai.error}</p><p>请求失败或过期时不会自动改用本地结果冒充实时分析。</p><button className="button secondary small-button" disabled={!!ai.busy||!canAnalyze||disabled} onClick={()=>void ai.analyze()}>{t.retry}</button></div>}
    {a?.evidenceBundle.nativeSearchState==='EMPTY_RESULTS'&&<p role="status">原生搜索为空（EMPTY_RESULTS），没有可验证搜索来源，不能视为证据验证通过。</p>}
    {ai.executionFailure&&<ExecutionFailureView receipt={ai.executionFailure}/>}
    {canAnalyze&&<button className="button secondary demo-analysis-button" disabled={!!ai.busy||disabled} onClick={()=>void ai.analyze(true)}>{experienceText.demo}</button>}
    {ai.cachedEvidence&&<section><h3>{t.cached}</h3><p>原始检索时间：{ai.cachedEvidence.retrievedAt?dateTime(ai.cachedEvidence.retrievedAt):'未知'}。本次实时搜索失败；这些资料未用于生成可执行的新方案。</p><EvidenceLinks items={ai.cachedEvidence.evidence}/></section>}
    {a&&<>
      <h3>{t.states[a.status]}</h3><p className="analysis-scope">在当前已知状态和约束下审阅方案；推荐顺序不是数学意义的全局最优，也不是安全认证。</p><p>{a.situationSummary}</p>
      {a.eventDescription&&<p>用户事件描述（非引擎事实）：{a.eventDescription}</p>}
      <details className="analysis-context"><summary>查看当前现场、约束与方案定性比较</summary><DecisionEngineeringView key={a.analysisId} analysis={a}/></details>
      {a.evidenceBundle.origin==='local_knowledge'&&<details className="analysis-evidence"><summary>本地知识库证据 · 查看准入与原文</summary><h3>{t.localSources}</h3>{a.evidenceBundle.knowledgeInventory&&<LocalKnowledgeStatus inventory={a.evidenceBundle.knowledgeInventory}/>}<LocalEvidenceList hits={a.evidenceBundle.localEvidence??[]}/></details>}
      {a.localReasoning&&<section><h3>{a.mode==='LOCAL_DEMO'?'本地规则推演':t.reasoning}</h3><p>{t.confidence}：{t.confidenceLabels[a.localReasoning.confidence]}（非概率测算）</p><h4>{t.mainRisks}</h4><ul>{a.localReasoning.mainRisks.map((value,i)=><li key={i}>{value}</li>)}</ul><h4>{t.unverified}</h4><ul>{a.localReasoning.chainEvents.map((value,i)=><li key={i}>{value}</li>)}</ul><h4>{t.monitoring}</h4><ul>{a.localReasoning.monitoringIndicators.map((value,i)=><li key={i}>{value}</li>)}</ul><details><summary>已核对的原文引用</summary>{a.localReasoning.evidenceCitations.map((citation,i)=><blockquote key={i}>{citation.quote}<small>{a.evidenceBundle.localEvidence?.find(e=>e.sourceId===citation.sourceId)?.title??citation.sourceId}{citation.pageNumber?` · PDF第${citation.pageNumber}页 · ${citation.clause}`:citation.clause?` · 官方网页 · ${citation.clause}`:''} <a href={`#evidence-${citation.sourceId}-${citation.chunkId??''}`}>查看对应原文</a></small></blockquote>)}</details></section>}
      {ai.stale&&<p className="ai-error" role="status">{t.stale}</p>}
      <small className="ai-version">快照 {a.snapshotVersion.slice(0,12)} · 模拟第 {a.simulationTime} 秒 · {a.mode==='LIVE_AI'?`实际返回模型：${a.usage.model??'未知'}`:'未调用模型'}</small>
      <details><summary>已观察事实、未知条件与分析限制</summary><h4>引擎事实</h4><ul>{a.observedFacts.map((v,i)=><li key={i}>{v}</li>)}</ul><h4>未知条件</h4><ul>{a.unknowns.map((v,i)=><li key={i}>{v}</li>)}</ul><h4>因果假设</h4><ul>{a.causalHypotheses.map((v,i)=><li key={i}>{v}</li>)}</ul><h4>假设与限制</h4><ul>{[...a.assumptions,...a.limitations].map((v,i)=><li key={i}>{v}</li>)}</ul></details>
      <p>{a.recommendationRationale}</p>
      {a.decisionOptions.map((o,index)=><article className="cockpit-decision" key={o.decisionId}>
        <span>方案 {index+1} · {a.recommendedOptionId===o.decisionId?'建议优先审核':o.executable?'可申请人工审核':'概念或条件受限'}</span>
        <h3>{o.title}</h3><p>{o.objective}</p><p>{o.rationale}</p><EvidenceLinks items={a.evidenceBundle.evidence.filter(e=>o.evidenceIds.includes(e.evidenceId))}/>
        <details><summary>前提、风险、失效条件与连锁影响</summary><p>{o.description}</p>{(['prerequisites','expectedEffects','risks','failureConditions','sideEffects'] as const).map(key=><div key={key}><h4>{t.fields[key]}</h4><ul>{o[key].map((v,i)=><li key={i}>{v}</li>)}</ul></div>)}{o.details&&<><h4>{t.engineering.resources}</h4><ul>{o.details.resourceRequirements.map((v,i)=><li key={i}>{v}</li>)}</ul></>}</details>
        <details className="option-validation"><summary>操作条件核验（{o.validation.checks.filter(check=>check.satisfied).length}/{o.validation.checks.length}）</summary><ul className="ai-checks">{o.validation.checks.map(check=><li key={check.id} className={check.satisfied?'':'danger-text'}>{check.satisfied?'已满足':'阻塞'}：{check.satisfied?check.description:check.missingReason}</li>)}</ul></details>
        {!o.validation.ok&&<p className="warning-text">{o.validation.reasons.join(' ')}</p>}
        {o.executable?<button className="button primary small-button" disabled={ai.stale||!!ai.busy||disabled||!!ai.receipt||!!ai.executionFailure||ai.rejected} onClick={()=>void ai.validate(o)}>{t.review}</button>:<strong className="muted small">{t.conceptual}</strong>}
      </article>)}
      {!ai.receipt&&!ai.executionFailure&&!ai.rejected&&ai.rejectAnalysis&&<button className="button secondary" disabled={!!ai.busy||disabled} onClick={()=>void ai.rejectAnalysis()}>{t.engineering.reject}</button>}{ai.rejected&&<p role="status">{t.engineering.rejected}</p>}
      <details className="ai-sources"><summary>证据来源（{a.evidenceBundle.evidence.length}）· {a.evidenceBundle.origin==='local_knowledge'?'本地正文核验，非实时网页检索':a.mode==='LOCAL_DEMO'?'预置索引，未联网':a.evidenceBundle.cacheStatus==='cached'?'缓存证据，非本次实时检索':a.evidenceBundle.status==='ready'?'已返回引用，仍需人工核实':'类别不完整'}</summary>
        {a.evidenceBundle.evidence.map(e=><article key={e.evidenceId}><h4><a href={e.url} target="_blank" rel="noopener noreferrer">{e.title}</a></h4><p>{legalDocumentType(e,t.sources[e.sourceType])} · {e.publisher}</p><KnowledgeMetadata item={e} scenario={defaultKnowledgeScenario(w.sim.snapshot.agents.filter(person=>person.role==='attendee').length,w.sim.snapshot.rain,w.active?.region??null)}/><small>{t.peer[e.peerReviewStatus]}</small><p>{e.relevantFinding}</p><p>中文适用说明：{e.relevanceToScenario}</p><ul>{e.limitations.map((v,i)=><li key={i}>{v}</li>)}</ul><small>本次检索时间：{e.retrievedAt?dateTime(e.retrievedAt):'未进行实时检索'}</small></article>)}
        {a.evidenceBundle.status==='insufficient_evidence'&&<p>缺少所需证据类别，系统未补造来源或推荐方案。</p>}
      </details>
      <details><summary>本次分析使用量</summary><p>输入 {a.usage.inputTokens??'未知'} 标记 · 输出 {a.usage.outputTokens??'未知'} 标记 · 网页搜索工具调用 {a.usage.webSearchCalls} 次。缓存证据不重复搜索；标记数量不等于账单费用。</p></details>
    </>}
    {ai.receipt&&<section className="ai-receipt">{inRouter&&<Link className="button secondary" to="/simulation">返回驾驶舱 · 查看本次执行回顾</Link>}<h3>{t.confirmed}</h3><p>{t.beforeAfter}</p><ExecutionChanges receipt={ai.receipt}/><details><summary>查看引擎即时指标及岗位变化</summary><h4>应用前</h4><DataList values={metricRows(ai.receipt.beforeMetrics)}/><h4>应用后</h4><DataList values={metricRows(ai.receipt.afterMetrics)}/></details><p>已记录操作：{ai.receipt.action.description}；执行时刻为第 {ai.receipt.simulationTime} 秒。</p></section>}
    <p className="muted small">{t.boundary}</p>
    {ai.approval?.validation.action&&<ApprovalDialog action={ai.approval.validation.action} analysis={a??undefined} validation={ai.approval.validation} onReject={()=>void ai.rejectAnalysis()} onCancel={ai.cancelApproval} onConfirm={operator=>void ai.confirm(operator)} busy={!!ai.busy}/>}
  </section>;
}
