import {useState} from 'react';
import {useWorkspace} from '../state/WorkspaceProvider';
import {SimulationCanvas} from './SimulationCanvas';
import {SnapshotChanges} from './SnapshotChanges';
import {experienceText as t} from '../i18n/experience';
export function ExecutionReview(){
 const w=useWorkspace(),r=w.intelligence.receipt,[view,setView]=useState<'before'|'after'|'split'>('split');
 if(!r?.beforeCheckpoint)return <p>当前没有包含执行前快照的有效回执。请先完成分析、人工审批与模拟执行。</p>;
 const before=r.beforeCheckpoint.frame,after=r.checkpoint.frame;
 return <section className="execution-review" aria-label="同次执行前后观察"><header><div><strong>同次执行前后 · 即时回执</strong><p>第{r.simulationTime}秒，未推进未来时间；不是独立反事实实验。</p></div><div role="tablist" aria-label="执行快照视图">{(['before','after','split'] as const).map(v=><button role="tab" aria-selected={view===v} onClick={()=>setView(v)} key={v}>{t.modes[v]}</button>)}</div></header><div className={`receipt-canvases ${view!=='split'?'single':''}`}>
 {(view==='split'||view==='before')&&<div><strong>决策执行前</strong><SimulationCanvas snapshot={before} layout={w.active.config.layout} routes paused showPending compact/></div>}
 {(view==='split'||view==='after')&&<div><strong>决策执行后</strong><SimulationCanvas snapshot={after} layout={w.active.config.layout} routes paused showPending compact/></div>}
 </div><p>已执行操作：{r.action.description} · {r.outcome==='succeeded'?'执行成功':'以已验证回执为准'}</p><p className="small">执行前快照：<code>{r.beforeVersion.slice(0,12)}</code> · 执行后快照：<code>{r.afterVersion.slice(0,12)}</code>；全部人物 {before.agents.length} → {after.agents.length}。</p><SnapshotChanges before={before} after={after}/><p>路线、岗位目标与设施状态来自已验证回执；人员继续移动与服务结果要回到当前演练后推进观察。</p></section>;
}
