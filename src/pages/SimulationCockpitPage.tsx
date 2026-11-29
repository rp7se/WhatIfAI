import {RehearsalJourney} from '../components/RehearsalJourney';
import {ExecutionReview} from '../components/ExecutionReview';
import {ComparisonPanel} from '../components/ComparisonPanel';
import {experienceText} from '../i18n/experience';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Play, Pause, RotateCcw, Maximize, Minimize, PanelRightClose, PanelRightOpen, Route, Plus, Minus, Scan, AlertTriangle, X } from 'lucide-react';
import { useWorkspace } from '../state/WorkspaceProvider';
import { SimulationCanvas, type AssetStatus, type SceneControls } from '../components/SimulationCanvas';
import { AIIntelligencePanel } from '../components/AIIntelligencePanel';
import { WorldDiagnostics } from '../components/WorldDiagnostics';
import { CausalityGraph, zoneName } from '../components/CausalityGraph';
import { Dialog, DataList } from '../components/ui';
import { decisionText, constraintText } from '../i18n/domain';
import { zh } from '../i18n/zh';
import { simText } from '../i18n/simulation';
import { cockpitText as t } from '../i18n/cockpit';
import { clock } from '../utils/format';
import { downloadText } from '../services/reports';
import type { RendererStats } from '../game/scenes/RendererStats';
import type { CausalEvent } from '../types/causality';
import type { Snapshot } from '../types/simulation';
import { groupTimelineMarkers, type TimelineMarker } from '../components/timelineMarkers';
import {cockpitSnapshot} from '../services/presentation/simulationView';
export function SimulationCockpitPage() {
  const w = useWorkspace(),
    live = w.sim.snapshot,
    container = useRef<HTMLDivElement>(null),
    controls = useRef<SceneControls | null>(null);
  const [right, setRight] = useState(() => window.innerWidth >= 1100),
    [tab, setTab] = useState(0),
    [routes, setRoutes] = useState(w.data.settings.routes),
    [view,setView]=useState<'overview'|'flows'|'distribution'>('overview'),
    [follow, setFollow] = useState(false),
    [selected, setSelected] = useState<string | null>(null),
    [inspection, setInspection] = useState<{
      kind: 'zone' | 'station';
      id: string;
    } | null>(null),
    [theater, setTheater] = useState(false),
    [detail, setDetail] = useState(false),
    [graph, setGraph] = useState(false),
    [emergency, setEmergency] = useState(false),
    [incident, setIncident] = useState('fire');
  const [assets, setAssets] = useState<AssetStatus>({
      state: 'loading',
      checks: []
    }),
    [stats, setStats] = useState<RendererStats | null>(null),
    [session, setSession] = useState(0),
    [comparePending, setComparePending] = useState(false),
    [mode, setMode] = useState<'live' | 'before' | 'after' | 'split' | 'receipt'>('live'),
    [previewTime, setPreviewTime] = useState(0);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewFocus,setPreviewFocus]=useState<CausalEvent|null>(null);
  const [eventDetail,setEventDetail]=useState<CausalEvent|null>(null);
  const [markerChoices,setMarkerChoices]=useState<TimelineMarker[]|null>(null);
  useEffect(()=>{const mq=window.matchMedia('(min-width:1100px)'),changed=(event:MediaQueryListEvent)=>setRight(event.matches);mq.addEventListener('change',changed);return()=>mq.removeEventListener('change',changed);},[]);
  const replay = useRef({
    revision: w.sim.revision,
    time: live.time
  });
  if (replay.current.revision !== w.sim.revision) replay.current = {
    revision: w.sim.revision,
    time: live.time
  };
  replay.current.time = Math.max(replay.current.time, live.time);
  const pair = w.pairs[0]?.result;
  const frames = mode === 'before' ? pair?.beforeFrames : pair?.afterFrames;
  const frameIndex = frames ? frames.reduce((found, f, index) => (f.observedAt ?? f.time) <= previewTime ? index : found, 0) : 0;
  const s: Snapshot = cockpitSnapshot(mode,live,frames,frameIndex,w.intelligence.receipt?.checkpoint.frame);
  const displayTime = mode === 'live'||mode==='receipt'||mode==='split' ? s.time : previewTime;
  const isPlaying = mode === 'live' ? w.sim.playing : previewPlaying;
  const limit = mode === 'live' ? replay.current.time : pair?.horizon ?? 0;
  const agent = s.agents.find(a => a.id === selected);
  const prepared=mode==='live'&&!w.sim.started;
  const status = prepared ? (assets.state==='ready'?t.ready:assets.state==='failed'?t.assetFailed:t.preparing) : s.halted ? t.status.halted : s.complete ? t.status.complete : isPlaying ? t.status.running : t.status.paused;
  const latest = s.causalEvents.at(-1),
    events = s.causalEvents;
  const stageReady = assets.state === 'ready';
  const markerGroups=groupTimelineMarkers([
    ...events.map(event=>({id:event.eventId,time:event.occurredAt,title:simText.eventTypes[event.eventType],event})),
    ...(mode==='live'&&w.sim.started?[{id:'recommendation',time:w.analysisAt,title:'本地规则方案更新',recommendation:true}]:[])
  ],limit);
  useEffect(() => {
    if (!pair && mode !== 'live' && mode !== 'receipt') {
      setMode('live');
      setPreviewPlaying(false);
    }
  }, [pair, mode]);
  useEffect(() => {
    if (comparePending && w.data.plans.includes('baseline') && w.data.plans.includes('add-lane')) {
      setComparePending(false);
      void w.runComparison();
    }
  }, [comparePending, w.data.plans.join('|')]);
  useEffect(() => {
    if (!previewPlaying || mode === 'live' || mode === 'split' || mode === 'receipt' || !pair) return;
    const timer = setInterval(() => setPreviewTime(time => Math.min(pair.horizon, time + 30)), 500 / w.sim.speed);
    return () => clearInterval(timer);
  }, [previewPlaying, mode, pair, w.sim.speed]);
  useEffect(() => {
    if (pair && previewTime >= pair.horizon) setPreviewPlaying(false);
  }, [previewTime, pair]);
  useEffect(() => {
    const handler = () => {
      if (!document.fullscreenElement) setTheater(false);
    };
    document.addEventListener('fullscreenchange', handler);
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTheater(false);
    };
    window.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('fullscreenchange', handler);
      window.removeEventListener('keydown', escape);
    };
  }, []);
  const start=()=>{
    if(!stageReady){w.notify('请等待人物与环境素材完成加载。');return;}
    const result=w.sim.start();
    if(!result.ok)w.notify(result.reason);
  };
  const jump = (event: CausalEvent) => {
    setPreviewPlaying(false);
    if (mode === 'live') w.sim.seek(event.occurredAt);else setPreviewTime(event.occurredAt);
  };
  const chooseMarker=(marker:TimelineMarker)=>{
    if(marker.event)jump(marker.event);
    else {w.sim.seek(marker.time);setTab(2);setRight(true);}
    setMarkerChoices(null);
  };
  const reset = () => {
    setMode('live');
    setTab(0);
    setPreviewPlaying(false);
    setSelected(null);
    setInspection(null);
    setFollow(false);
    w.reset();
    w.sim.setSpeed(1);
    setStats(null);
    controls.current?.fit();
    setPreviewFocus(null);
    setEventDetail(null);
  };
  const benchmark = () => {
    reset();
    w.sim.start();
    w.sim.engineRef.current!.step(95);
    w.sim.publish();
    setStats(null);
    setSession(n => n + 1);
  };
  const inspect = (target: {
    kind: 'zone' | 'station';
    id: string;
  }) => {
    setSelected(null);
    setInspection(target);
    setRight(true);
    setTab(0);
  };
  const choose = (id: string) => {
    setSelected(id);
    setInspection(null);
    setRight(true);
    setTab(0);
  };
  const switchMode = (next: 'live' | 'before' | 'after' | 'split' | 'receipt') => {
    setPreviewFocus(null);
    w.sim.setPlaying(false);
    setPreviewPlaying(false);
    setPreviewTime(live.time);
    setMode(next);
    setSelected(null);
    setInspection(null);
  };
  const full = async () => {
    if (theater) {
      if (document.fullscreenElement) await document.exitFullscreen();
      setTheater(false);
    } else {
      setTheater(true);
      try {
        await container.current?.requestFullscreen();
      } catch {
        w.notify('已启用应用内全屏；当前浏览器未允许原生全屏，可按退出或 Esc 返回。');
      }
    }
  };
  const station = inspection?.kind === 'station' ? s.serviceStations.find(x => x.id === inspection.id) : undefined;
  const currentZone = inspection?.kind === 'zone' ? inspection.id : undefined;
  return <div className={`simulation-cockpit ${prepared ? "is-prepared" : ""} ${right ? '' : 'panel-collapsed'} ${theater ? 'cockpit-theater' : ''}`} ref={container}>
  <header className="cockpit-heading"><div><h1>{w.active.id === 'campus' ? '校园迎新活动 · 暴雨应急演练' : w.active.name}</h1><span className={`cockpit-status ${prepared ? 'prepared' : s.halted ? 'danger' : isPlaying ? 'running' : ''}`}>{status}</span><span className="cockpit-local">{t.local}</span></div><div className="cockpit-head-numbers"><span>参与者 <b>{s.metrics.total}</b></span><span>工作人员 <b>{s.agents.length - s.metrics.total}</b></span><time>{clock(displayTime)}</time><button className="icon-button" aria-label={theater ? '退出全屏' : '全屏展示'} onClick={() => void full()}>{theater ? <Minimize size={17} /> : <Maximize size={17} />}</button><button className="icon-button" aria-label={right ? '收起信息面板' : '展开信息面板'} onClick={() => setRight(!right)}>{right ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}</button></div></header>
  <RehearsalJourney compact/><section className="cockpit-world" aria-label="活动现场工作空间">
   {prepared&&!right&&<div className="rehearsal-compact" aria-label="初始演练介绍"><p>{experienceText.introduction}</p><small>演练地区：中国 · {w.active.region?.name??'未指定省市'}；未指定具体区县或学校。</small><span>待演练事件：{t.pendingEvent} 尚未触发。</span><small>场景区域：{Object.keys(s.metrics.zonePopulation).map(zoneName).join('、')}</small></div>}
   <div className="world-switch" role="tablist" aria-label="决策前后场景">{(['live', 'before', 'after', 'split', 'receipt'] as const).map((value, i) => <button role="tab" key={value} aria-selected={mode === value} disabled={value==='receipt'?!w.intelligence.receipt?.beforeCheckpoint:value!=='live'&&!pair} onClick={() => switchMode(value)}>{['当前演练', '决策前', '决策后', '同步并排', '本次执行回顾'][i]}</button>)}{mode !== 'live' && mode!=='receipt' && <span>{mode==='split'?'独立分支 · 分支时间见下方同步时间轴':`独立分支 · ${clock(previewTime)}`}</span>}</div>
   {mode==='split'&&pair&&<div className="cockpit-review"><ComparisonPanel result={pair} config={w.active.config}/></div>}{mode==='receipt'&&<div className="cockpit-review"><ExecutionReview/></div>}<div className="cockpit-canvas" data-observation={view} hidden={mode==='split'||mode==='receipt'}>
    <SimulationCanvas key={`${w.active.config.layout}:${session}`} compact snapshot={s} view={view} showPending paused={!isPlaying} source={() => mode === 'live' ? w.sim.renderRef.current : s} routes={routes} selected={selected} follow={follow} onSelect={choose} onInspect={inspect} layout={w.active.config.layout} focusEvent={mode === 'live' ? w.focusedEvent : previewFocus} onEventSelect={event=>{w.sim.setPlaying(false);setTab(1);setRight(true);if(mode==='live')w.locateEvent(event);else setPreviewFocus(event);}} controls={controls} onStats={setStats} onAssetStatus={value => {
          setAssets(value);
          if (value.state === 'failed') w.sim.setPlaying(false);
        }} simulationCost={() => w.sim.updateCost.current} simulationTimings={() => w.sim.updateTimings.current} />
    <div className="observation-views" role="group" aria-label="观察视角">{(['overview','flows','distribution'] as const).map((v,i)=><button aria-pressed={view===v} key={v} onClick={()=>{setView(v);if(v==='flows')setRoutes(true);}}>{['现场全景','人员路线','人数分布'][i]}</button>)}</div>{view==='distribution'&&<div className="distribution-legend">颜色表示相对人数分布 · 非安全阈值</div>}<div className="world-tools" onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()} onMouseUp={e => e.stopPropagation()}><button aria-label={t.zoomIn} title={t.zoomIn} onClick={() => controls.current?.zoom(1.2)}><Plus size={16} /></button><button aria-label={t.zoomOut} title={t.zoomOut} onClick={() => controls.current?.zoom(.8)}><Minus size={16} /></button><button aria-label={t.fit} title={t.fit} onClick={() => {
            setFollow(false);
            w.clearEventFocus();
            controls.current?.fit();
          }}><Scan size={16} /></button><button aria-label="显示行走路线" aria-pressed={routes} title="显示行走路线" onClick={() => setRoutes(!routes)}><Route size={16} /></button></div>
    {latest && s.time > 0 && <button className="world-event" aria-label="查看当前事件详情" onClick={()=>setEventDetail(latest)}><span>当前事件 · {clock(latest.occurredAt)}</span><strong>{simText.eventTypes[latest.eventType]}</strong>{latest.eventType === 'ARRIVAL_REDIRECTED' && <small>{latest.affectedEntities.length} 名参与者已重新规划路线</small>}</button>}
    {w.focusedEvent && mode === 'live' && <button className="world-focus" onClick={() => {
          w.clearEventFocus();
          controls.current?.fit();
        }}>已定位：{simText.eventTypes[w.focusedEvent.eventType]} · 恢复全景</button>}
    <span className="world-hint">{prepared?t.preplacement:t.inspectHint}</span>
   </div>
  </section>
  {right && <aside className="cockpit-inspector" aria-label="现场信息面板"><div className="inspector-tabs" role="tablist" aria-label="现场信息">{t.tabs.map((label, i) => <button role="tab" key={label} aria-selected={tab === i} onClick={() => {
          setTab(i);
          setSelected(null);
          setInspection(null);
        }}>{label}</button>)}</div><div className="inspector-body" key={`${tab}:${w.sim.revision}`}>{mode==='split'&&<p className="muted small">本面板展示当前演练快照，不是分支结果。分支数据与时刻见左侧同步回放。</p>}
   {tab === 0 && <>
    {prepared&&<section className="rehearsal-intro" aria-label="初始演练介绍"><span className="rehearsal-ready">{status}</span><h2>{experienceText.positioning}</h2><p>{t.introduction}</p><small>演练地区：中国 · {w.active.region?.name??'未指定省市'}；未指定具体区县或学校。</small><div className="rehearsal-facts"><span><b>{s.agents.filter(a=>a.role==='attendee').length}</b>名参与者</span><span><b>{s.agents.filter(a=>a.role!=='attendee').length}</b>名工作人员</span><span>共<b>{s.agents.length}</b>人</span></div><p className="rehearsal-areas">场景区域：{Object.keys(s.metrics.zonePopulation).map(zoneName).join('、')}</p><div className="rehearsal-preview"><strong>待演练事件</strong><p>{t.pendingEvent}</p><small>事件预告，尚未触发。点击下方“开始应急演练”后执行原有脚本。</small></div></section>}
    {(agent || inspection) && <div className="inspect-card"><button className="text-button" onClick={() => {
              setSelected(null);
              setInspection(null);
              setFollow(false);
            }}>返回现场概况</button>
     {agent && <><h2>人物详情 · {agent.id}</h2><DataList values={[[zh.ui.role, zh.canvas.roles[agent.role]], [zh.ui.state, agent.state==='pending'?t.pendingState:zh.canvas.states[agent.state]], ['当前区域', zoneName(agent.zone)], ['当前位置', `(${agent.position.x}, ${agent.position.y})`], ['目标位置', `(${agent.target.x}, ${agent.target.y})`], ['剩余路线', `${agent.route.length} 格`]]} /><label className="check-label"><input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)} />相机跟随此人物</label><p>选中和跟随只改变显示，不暂停或修改模拟。</p></>}
     {currentZone && <><h2>{zoneName(currentZone)}</h2><DataList values={[[t.participant, s.metrics.zoneOccupancy[currentZone] ?? '当前不可用'], ['全部人员', s.metrics.zonePopulation[currentZone] ?? '当前不可用'], ['可通行面积', s.metrics.zoneAreaSquareMeters[currentZone]===undefined?'当前不可用':`${s.metrics.zoneAreaSquareMeters[currentZone]} 平方米`], ['模型密度', `${s.metrics.zoneDensity[currentZone]?.toFixed(3) ?? '未知'} 人/平方米`], ['认证容量', '未知']]} /></>}
     {station && <><h2>{t.station[station.id]}</h2><DataList values={[["当前状态", !station.enabled ? '已关闭' : station.ready ? '人员已到岗，可服务' : '等待工作人员到岗'], ['预约队列人数', station.queue.length], ['正在服务', station.servingAgent ?? '无人'], ['处理进度', `${station.progress}/${station.serviceSeconds} 秒`], ['设备状态', station.equipmentAvailable ? '可用' : '不可用']]} /></>}
    </div>}
    {!agent && !inspection && <><div className="cockpit-metrics"><button onClick={() => setDetail(true)}><span>已到场</span><strong>{s.metrics.arrived}<small> / {s.metrics.total}</small></strong></button><button onClick={() => setDetail(true)}><span>已签到</span><strong>{s.metrics.checkedIn}</strong></button><button onClick={() => setDetail(true)}><span>正在排队</span><strong>{s.metrics.waiting}</strong></button><button onClick={() => setDetail(true)}><span>平均签到等待</span><strong>{s.metrics.averageWait === null ? '未知' : `${(s.metrics.averageWait / 60).toFixed(1)}`}<small>{s.metrics.averageWait === null ? '尚无完成样本' : ' 分钟'}</small></strong></button></div>
    <h2>区域人数</h2><div className="zone-summary">{Object.entries(s.metrics.zonePopulation).map(([id, count]) => <button key={id} onClick={() => inspect({
                kind: 'zone',
                id
              })}><span>{zoneName(id)}</span><b>{count}<small> 人</small></b></button>)}</div><h2>签到服务</h2><div className="zone-summary">{s.serviceStations.map(st => <button key={st.id} onClick={() => inspect({
                kind: 'station',
                id: st.id
              })}><span>{t.station[st.id]}<small>{!st.enabled ? '已关闭' : st.ready ? '服务中' : '等待到岗'}</small></span><b>{st.queue.length}<small> 预约</small></b></button>)}</div>
    <label className="agent-picker">定位人物<select aria-label="选择人物" value="" onChange={e => choose(e.target.value)}><option value="" disabled>选择编号查看路线</option>{s.agents.filter(a => a.state !== 'pending').map(a => <option value={a.id} key={a.id}>{a.id} · {zh.canvas.roles[a.role]}</option>)}</select></label>
    </>}
    <details className="cockpit-performance"><summary>{t.performance}{stats && ` · ${stats.fps.toFixed(1)} 帧/秒`}</summary>{stats && <DataList values={[["平均渲染帧率", `${stats.fps.toFixed(2)} 帧/秒`], ['平均 / P95帧间隔', `${stats.meanFrameMs.toFixed(2)} / ${stats.p95FrameMs.toFixed(2)} 毫秒`], ['帧间隔P50 / P99', `${stats.frameAudit?.frameP50Ms?.toFixed(2)??'当前不可用'} / ${stats.frameAudit?.frameP99Ms?.toFixed(2)??'当前不可用'} 毫秒`], ['页面可见性',stats.frameAudit?.rows.at(-1)?.context.visibilityState==='visible'?'可见':'隐藏或尚无样本'], ['页面焦点',stats.frameAudit?.rows.at(-1)?.context.hasFocus?'有':'无或尚无样本'], ['实际画布尺寸',stats.frameAudit?.rows.at(-1)?`${stats.frameAudit.rows.at(-1)!.context.canvasWidth.toFixed(0)} × ${stats.frameAudit.rows.at(-1)!.context.canvasHeight.toFixed(0)}`:'当前不可用'], ['场景更新P95', `${stats.p95UpdateMs.toFixed(2)} 毫秒`], ['平均模拟更新耗时',stats.meanSimulationUpdateMs===null?'未知':`${stats.meanSimulationUpdateMs.toFixed(3)} 毫秒`],['模拟更新第95百分位',stats.p95SimulationUpdateMs===null?'未知':`${stats.p95SimulationUpdateMs.toFixed(3)} 毫秒`],['实测模拟更新样本',stats.simulationUpdateSamples],['模拟TPS', `${stats.simulationTps.toFixed(2)} 次/秒`], ['单次模拟更新', `${stats.simulationUpdateMs.toFixed(2)} 毫秒`], ['可见 / 全部人物', `${stats.visibleAgents} / ${stats.totalAgents}`], ['活跃动画', stats.activeAnimations], ['采样时长', `${stats.sampleSeconds.toFixed(1)} 秒`], ['最低分段帧率', stats.minimumSecondFps.toFixed(2)], ['验收', stats.sampleSeconds < 60 ? t.pending : stats.qualified ? t.passed : t.failed]]} />}<button className="button secondary" onClick={benchmark}>{t.benchmark}</button><button className="text-button" disabled={!stats} onClick={() => downloadText("渲染性能采样.json", JSON.stringify({
              recordedAt: new Date().toISOString(),
              seed: w.active.config.seed,
              source: "实际POST_RENDER墙钟采样",
              ...stats
            }, null, 2), "application/json")}>导出性能采样</button><p>{t.benchmarkHelp}</p></details>
    <details className="cockpit-asset-status"><summary>{assets.state === 'ready' ? t.assetReady : assets.state === 'failed' ? t.assetFailed : t.assetLoading}</summary><p>原始48×96人物，四角色；环境28张组件。完整响应、解码和纹理结果见画布左下角“素材诊断”。</p>{assets.error && <pre>{assets.error}</pre>}<Link to="/settings/assets">查看原始人物动画</Link></details>
    <div className="inspector-links"><button onClick={() => setDetail(true)}>指标与岗位明细</button><Link to="/reports">演练报告</Link></div>
   </>}
   {tab === 1 && <><h2>事件脚本</h2><p className="muted small">固定随机种子 {w.active.config.seed} · 规则触发</p>{(['rain', 'catering'] as const).map((type, i) => <div className="cockpit-disruption" key={type}><div><b>{i === 0 ? '暴雨开始' : '餐饮供应延迟'}</b><small>预设 {i === 0 ? '00:25' : '00:40'}</small></div><button className="button secondary small-button" disabled={mode !== 'live' || !w.sim.started || s.halted || s.complete || (i === 0 ? s.rain : !!s.cateringReadyAt)} onClick={() => w.triggerEvent(type)}>立即触发</button></div>)}<p className="muted small">第45秒执行已标明的场景预置流程调整，不增加签到服务能力。</p><button className="text-button" onClick={w.applyInitial} disabled={mode !== 'live' || !w.sim.started || s.reordered || s.halted || s.complete}>申请调整活动环节顺序</button><h2>真实事件记录</h2><div className="cockpit-event-list">{[...events].reverse().map(e => <button key={e.eventId} onClick={() => jump(e)}><time>{clock(e.occurredAt)}</time><span>{simText.eventTypes[e.eventType]}<small>{e.affectedEntities.length} 个影响对象</small></span></button>)}</div><button className="button secondary" onClick={() => setGraph(true)}>查看完整事件因果链</button><Link className="text-button" to="/simulation/events">打开事件分析页面</Link><button className="button danger-outline" onClick={() => {
            w.sim.setPlaying(false);
            setEmergency(true);
          }}><AlertTriangle size={15} />报告紧急情况</button></>}
   {tab === 2 && <><AIIntelligencePanel disabled={mode!=='live'}/>{!w.intelligence.analysis&&<h2>本地规则候选决策</h2>}{!w.intelligence.analysis&&<p className="muted small">本地规则与内置资料。自动演示不调用外部AI；所有应用均需人工确认。</p>}{!w.sim.started&&<p className="muted small">{t.initialAdvice}</p>}{!w.intelligence.analysis&&w.sim.started&&w.analysis.decisions.map((p, i) => <article className="cockpit-decision" key={p.id}><span>方案 {i + 1} · {p.feasible ? '条件可核验' : '待满足前提'}</span><h3>{decisionText(s.rain)[p.id as keyof ReturnType<typeof decisionText>]?.recommendedAction ?? p.recommendedAction}</h3><p>{decisionText(s.rain)[p.id as keyof ReturnType<typeof decisionText>]?.effect}</p><details><summary>理由、风险与依据（{p.evidence.length}）</summary><p>{p.reasoning}</p><ul>{p.risks.map(r => <li key={r}>{r}</li>)}</ul></details>{!p.feasible && <p className="decision-constraint">{constraintText(p.constraint ?? '', p.id)}</p>}<div><Link to={`/decisions/${p.id}`}>方案详情</Link><button className="text-button" onClick={() => w.addPlan(p.id)}>加入对比</button><button className="button primary small-button" disabled={mode !== 'live' || !p.feasible} onClick={() => w.requestApproval(p)}>申请应用</button></div></article>)}<button className="button secondary" disabled={!w.sim.started || w.progress !== null || comparePending || s.halted} onClick={() => {
            w.addPlan('baseline');
            w.addPlan('add-lane');
            setComparePending(true);
          }}>计算第二签到台对比</button>{w.progress !== null && <p role="status">独立分支计算中 {Math.round(w.progress * 100)}%</p>}{w.compareError && <p role="alert">{w.compareError}</p>}{pair && <p>对比已就绪，可在画布上方切换决策前 / 决策后。</p>}<Link to="/comparison">完整方案对比与日志解释</Link><Link to="/decisions">打开AI决策分析</Link></>}
  </div><footer>{t.boundary}</footer></aside>}
  <footer className="cockpit-controls"><div className="control-main"><button className="icon-button" aria-label={t.reset} title={t.reset} onClick={reset}><RotateCcw size={18} /></button><button className={`button primary playback-button ${prepared?"prepared-button":""}`} disabled={!stageReady || s.halted || mode==='split' || mode==='receipt'} onClick={() => {
          if(prepared){start();return;}
          if (s.complete && mode === 'live') {
            reset();
            return;
          }
          if (mode === 'live') w.sim.setPlaying(!w.sim.playing);else {
            if (previewTime >= limit) setPreviewTime(0);
            setPreviewPlaying(!previewPlaying);
          }
        }}>{isPlaying ? <Pause size={16} /> : <Play size={16} />}<span>{prepared?t.start:isPlaying?t.pause:s.complete?'准备新演练':mode==='live'?t.resume:'播放回放'}</span></button><time>{clock(displayTime)}</time><div className="speed-controls" aria-label="模拟速度">{[1, 2, 4].map(n => <button key={n} aria-pressed={w.sim.speed === n} className={w.sim.speed === n ? 'selected' : ''} onClick={() => w.sim.setSpeed(n)}>{n}×</button>)}</div><span className="control-clock-note">{t.clockNote}</span><span className={`asset-light ${stageReady ? 'ready' : 'failed'}`}>{stageReady ? '原始素材就绪' : assets.state === 'failed' ? '素材失败' : '正在加载'}</span></div><div className="cockpit-timeline"><input type="range" aria-label="模拟回放时间" min={0} max={Math.max(limit, 1)} value={displayTime} disabled={!limit || s.halted || mode==='split' || mode==='receipt'} onChange={e => {
          if (mode === 'live') w.sim.seek(Number(e.target.value));else {
            setPreviewPlaying(false);
            setPreviewTime(Number(e.target.value));
          }
        }} /><div className="timeline-marks">{markerGroups.map(group=><button key={group.position} className={group.items.some(item=>item.event?.eventType==='DECISION_APPROVED')?'decision-mark':''} style={{left:`${group.position}%`}} title={group.items.map(item=>`${clock(item.time)} ${item.title}`).join('；')} aria-label={group.items.length===1?`跳到 ${clock(group.items[0].time)} ${group.items[0].title}`:`选择时间线事件（${group.items.length}项）`} onClick={()=>group.items.length===1?chooseMarker(group.items[0]):setMarkerChoices(group.items)}/>)}</div><span>原始状态 · 突发事件 · 本地推荐 · 人工决策 · 后续事件</span><span>{t.boundary}</span></div></footer>
  {eventDetail&&<Dialog title="现场事件详情" onClose={()=>setEventDetail(null)}><h3>{simText.eventTypes[eventDetail.eventType]}</h3><DataList values={[['发生时刻',clock(eventDetail.occurredAt)],['影响区域',eventDetail.affectedZones.map(zoneName).join('、')||'未记录'],['影响对象',eventDetail.affectedEntities.length],['触发依据',eventDetail.triggerCondition.rule],['已记录因果前项',eventDetail.causedBy.length]]}/><p>这是引擎已记录事件。可能后续事件不代表已经发生。</p></Dialog>}
  {markerChoices&&<Dialog title="选择时间线事件" onClose={()=>setMarkerChoices(null)}><div className="timeline-choice-list">{markerChoices.map(marker=><button className="button secondary" key={marker.id} onClick={()=>chooseMarker(marker)}>{clock(marker.time)} · {marker.title}</button>)}</div></Dialog>}
  {detail && <Dialog title="世界状态与指标明细" wide onClose={() => setDetail(false)}><WorldDiagnostics snapshot={s} /></Dialog>}
  {graph && <Dialog title="事件因果分析" wide onClose={() => setGraph(false)}><CausalityGraph events={events} onJump={e => {
        jump(e);
        setGraph(false);
      }} onLocate={e => {
        jump(e);
        if (mode === 'live') w.locateEvent(e);else setPreviewFocus(e);
        setGraph(false);
      }} /></Dialog>}
  {emergency && <Dialog title={zh.ui.emergencyTitle} onClose={() => setEmergency(false)}><p>{zh.ui.emergencyBody}</p><label className="field">事件类型<select value={incident} onChange={e => setIncident(e.target.value)}><option value="fire">火灾</option><option value="crowd">严重人群风险</option><option value="other">其他紧急情况</option></select></label><button className="button danger" onClick={() => {
        w.sim.engineRef.current!.emergencyStop(incident === 'fire' ? 'Fire' : incident === 'crowd' ? 'Crowd crush' : 'Other emergency');
        w.sim.publish();
        setEmergency(false);
      }}>{zh.ui.stop}</button></Dialog>}
 </div>;
}



