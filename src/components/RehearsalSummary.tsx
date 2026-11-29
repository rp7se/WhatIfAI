import type {SavedReport} from '../state/storage';
import {clock} from '../utils/format';
import {experienceText as t} from '../i18n/experience';
export function RehearsalSummary({report:r}:{report:SavedReport}){
 const review=r.decisionReview;
 return <section className="report-story" aria-label="演练复盘摘要"><h3>这次演练发生了什么</h3><div className="report-proof"><span>固定种子 {r.config.seed}</span><span>观测至 {clock(r.time)}</span><span>参与者 {r.metrics.total} 人</span><span>{review?.mode??'本地模拟记录 · 未保存AI分析'}</span></div><p>已到场 {r.metrics.arrived} 人，已签到 {r.metrics.checkedIn} 人，当前队列 {r.metrics.waiting} 人。{r.complete?'引擎已记录演练完成。':'本次为阶段性观测，尚未记录引擎完成。'}</p>
 <h3>决策与执行</h3>{review?<><p>用户事件描述（待核实）：{review.eventDescription||'未补充'}</p><p>{review.summary}</p>{review.execution?<><p>第{review.execution.time}秒：{review.execution.operation}。即时队列 {review.execution.beforeQueue} → {review.execution.afterQueue}；记录岗位任务变化 {review.execution.staffTasks??'当前不可用'} 项。</p><p>{t.queueBoundary} {t.readinessBoundary}</p><small>执行前后快照：{review.execution.beforeVersion.slice(0,12)} → {review.execution.afterVersion.slice(0,12)}</small></>:<p>该分析没有匹配的已验证执行回执，不能声称方案已执行。</p>}</>:<p>已记录决策 {r.decisions.length} 项；未保存的分析、引用和执行前快照不补造。</p>}
 <h3>原文依据</h3>{review?.citations.length?review.citations.map((c,i)=><blockquote key={i}>{c.quote}<small>{c.title} · {c.page?`PDF第${c.page}页`:c.clause??'条款待核实'}{c.clause&&c.page?` · ${c.clause}`:''}{c.url&&<> · <a href={c.url} target="_blank" rel="noreferrer">原始来源</a></>}</small></blockquote>):<p>本报告没有保存可追溯的已准入逐字引用；资料索引与模型知识不能补作官方依据。</p>}
 <details><summary>剩余风险、未知条件与边界</summary><ul>{[...new Set([...(review?.risks??[]),...(review?.unknowns??[]),'整体区域开闭、实地容量、现实伤亡和事故概率当前不可用。',t.boundary])].map((v,i)=><li key={i}>{v}</li>)}</ul></details></section>;
}
