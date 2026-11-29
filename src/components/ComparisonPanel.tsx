import { CausalityGraph } from "./CausalityGraph";
import type { CausalEvent } from "../types/causality";
import { simText } from "../i18n/simulation";
import { useEffect, useState } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import type { ComparisonResult } from "../simulation/engine/comparison";
import { SimulationCanvas } from "./SimulationCanvas";
import type { ScenarioConfig } from "../types/simulation";
import { zh } from "../i18n/zh";
import { clock } from "../utils/format";
import { decisionText } from "../i18n/domain";
import {frameAt,keyMoments} from '../services/presentation/simulationView';
import {SnapshotChanges} from './SnapshotChanges';
import {experienceText} from '../i18n/experience';
export function ComparisonPanel({
  result,
  config,
}: {
  result: ComparisonResult;
  config: ScenarioConfig;
}) {
  const [eventBranch, setEventBranch] = useState<"before" | "after">("after"),
    [focus, setFocus] = useState<{
      branch: "before" | "after";
      event: CausalEvent;
    } | null>(null);
  const [frame, setFrame] = useState(0),
    [view,setView]=useState<'before'|'after'|'split'>('split'),
    [showCausality,setShowCausality]=useState(false),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1);
  useEffect(() => {
    setFrame(0);
    setPlaying(false);
  }, [result]);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () => setFrame((f) => Math.min(result.beforeFrames.length - 1, f + 1)),
      500 / speed,
    );
    return () => clearInterval(timer);
  }, [playing, speed, result]);
  useEffect(() => {
    if (frame >= result.beforeFrames.length - 1) setPlaying(false);
  }, [frame, result]);
  const time=result.beforeFrames[frame]?.observedAt??result.beforeFrames[frame]?.time??0;
  const before = frameAt(result.beforeFrames,time) ?? result.before,
    after = frameAt(result.afterFrames,time) ?? result.after;
  return (
    <>
      <div className="comparison-view-toolbar"><div><strong>同一时刻，两种决策</strong><p>共享初始快照与随机种子 · 只读分支推演，不授权当前现场</p></div><div role="tablist" aria-label="分支观察模式">{(['before','after','split'] as const).map(v=><button role="tab" key={v} aria-selected={view===v} onClick={()=>setView(v)}>{experienceText.branchModes[v]}</button>)}</div></div>
      <div className={`comparison-canvases ${view!=='split'?'single':''}`}>
        <div hidden={view==='after'}>
          <div className="replay-label">
            <strong>{zh.ui.before}</strong>
            <time>{clock(before.observedAt ?? before.time)}</time>
          </div>
          <SimulationCanvas
            focusEvent={focus?.branch === "before" ? focus.event : null}
            snapshot={before}
            routes={true}
            layout={config.layout}
          />
        </div>
        <div hidden={view==='before'}>
          <div className="replay-label">
            <strong>{zh.ui.after}</strong>
            <time>{clock(after.observedAt ?? after.time)}</time>
          </div>
          <SimulationCanvas
            focusEvent={focus?.branch === "after" ? focus.event : null}
            snapshot={after}
            routes={true}
            layout={config.layout}
          />
        </div>
      </div>
      <div className="key-moments" aria-label="关键时刻">{keyMoments([...result.beforeFrames,...result.afterFrames],result.at).map(moment=><button key={moment.time} onClick={()=>{const chosen=frameAt(result.beforeFrames,moment.time);if(chosen){setFrame(result.beforeFrames.indexOf(chosen));setPlaying(false);}}}>{clock(moment.time)} · {moment.label}</button>)}</div>
      <div className="simulation-controls">
        <button
          className="icon-button"
          aria-label={zh.ui.replayRestart}
          onClick={() => {
            setFrame(0);
            setPlaying(false);
          }}
        >
          <RotateCcw size={17} />
        </button>
        <button
          className="button primary"
          aria-label={playing ? zh.ui.replayPause : zh.ui.replayPlay}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <time>{clock(before.observedAt ?? before.time)}</time>
        <input
          type="range"
          aria-label={zh.ui.replayTimeline}
          min="0"
          max={result.beforeFrames.length - 1}
          value={frame}
          onChange={(e) => {
            setFrame(Number(e.target.value));
            setPlaying(false);
          }}
        />
        <select
          aria-label={zh.ui.speed}
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
        >
          <option value="1">1×</option>
          <option value="2">2×</option>
          <option value="4">4×</option>
        </select>
      </div>
      <p className="muted small">
        {zh.ui.replayNote}{" "}
        回放保留实际事件发生帧；工作人员与抽样人物保留路线，其余仅保留位置和状态。
      </p>
      <SnapshotChanges before={before} after={after}/>
      <details className="branch-causality" onToggle={e=>setShowCausality(e.currentTarget.open)}><summary>展开实际事件因果链与风险依据</summary><h3>{simText.causalTitle}</h3>
      <div className="tabs" role="tablist" aria-label="选择分支事件">
        <button
          role="tab"
          aria-selected={eventBranch === "before"}
          onClick={() => setEventBranch("before")}
        >
          原始方案事件
        </button>
        <button
          role="tab"
          aria-selected={eventBranch === "after"}
          onClick={() => setEventBranch("after")}
        >
          干预方案事件
        </button>
        {focus && <button onClick={() => setFocus(null)}>恢复全景</button>}
      </div>
      {showCausality&&<CausalityGraph
        events={result[eventBranch].causalEvents}
        onJump={(e) => {
          const frames = result.beforeFrames;
          const index = frames.findIndex(
            (f) => (f.observedAt ?? f.time) === e.occurredAt,
          );
          if (index >= 0) {
            setFrame(index);
            setPlaying(false);
          }
        }}
        onLocate={(e) => {
          const index = result.beforeFrames.findIndex(
            (f) => (f.observedAt ?? f.time) === e.occurredAt,
          );
          if (index >= 0) {
            setFrame(index);
            setPlaying(false);
          }
          setFocus({ branch: eventBranch, event: e });
        }}
      />}

      <div className="notice">
        <strong>{zh.ui.tradeoffs}</strong>
        <ul>
          {decisionText()[result.action].risks.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div></details>
    </>
  );
}
