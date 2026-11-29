import type {Snapshot} from '../types/simulation';
import {snapshotDelta,facilityState} from '../services/presentation/simulationView';
import {zoneName} from './CausalityGraph';
import {experienceText as t} from '../i18n/experience';

export function SnapshotChanges({before,after}:{before:Snapshot;after:Snapshot}){
 const d=snapshotDelta(before,after);
 return <section className="snapshot-changes" aria-label="真实快照差异">
  <div className="delta-strip"><div><small>队列状态人数</small><strong>{d.queue.before} → {d.queue.after}</strong></div><div><small>移动状态人数</small><strong>{d.moving.before} → {d.moving.after}</strong></div><div><small>目标、状态或已存路线不同</small><strong>{d.changed.length}<small> 人</small></strong></div><div><small>现实安全结果</small><strong className="unavailable">{t.unknown}</strong></div></div>
  <p className="comparison-boundary">{t.queueBoundary} {t.readinessBoundary}</p>
  <details><summary>区域、设施与事件差异</summary><div className="table-wrap"><table><thead><tr><th>区域（全部人员）</th><th>原始 / 执行前</th><th>干预 / 执行后</th></tr></thead><tbody>{d.zones.map(z=><tr key={z.id}><th>{zoneName(z.id)}</th><td>{z.before??t.unknown}</td><td>{z.after??t.unknown}</td></tr>)}</tbody></table></div><ul>{d.stations.map(s=><li key={s.id}>{({indoor:'室内签到台',outdoor:'室外签到台',extra:'备用签到台'} as Record<string,string>)[s.id]}：{facilityState(s.before)} → {facilityState(s.after)}</li>)}</ul><p>独立分支新增事件：{d.newEvents.length}条。整体区域开闭未建模，以具体设施状态为准。分支回放只保留部分人物路线，不能把未保存路线理解为没有路线。</p></details>
 </section>;
}
