import { useCallback, useEffect, useRef, useState } from "react";
import { SimulationEngine } from "../simulation/engine/SimulationEngine";
import type { EngineCheckpoint } from '../types/world';
import { PlaybackClock, SimulationUpdateMeter, type SimulationTimingSummary } from '../simulation/runtime/PlaybackClock';
import {isInitialRehearsal, restoreInitialRehearsal} from '../simulation/runtime/RehearsalLifecycle';
import {
  DEFAULT_CONFIG,
  type ScenarioConfig,
  type Snapshot,
} from "../types/simulation";
export function useSimulation(initial?: () => SimulationEngine) {
  const engineRef = useRef<SimulationEngine | null>(null);
  if (!engineRef.current)
    engineRef.current = initial?.() ?? new SimulationEngine(DEFAULT_CONFIG);
  const [snapshot, setSnapshot] = useState<Snapshot>(() =>
    engineRef.current!.snapshot(),
  );
  const [playing, setPlayingState] = useState(false);
  const autoPlayAllowed=useRef(false);
  const [started,setStarted]=useState(false);
  const startedRef=useRef(false), playingRef=useRef(false), generation=useRef(0);
  const setPlaying=useCallback((value:boolean)=>{
    const engine=engineRef.current!;
    if(value&&(!startedRef.current||engine.halted||engine.complete))return;
    if(!value)generation.current++;
    playingRef.current=value;
    setPlayingState(value);
  },[]);
  const start=useCallback(()=>{
    if(startedRef.current)return {ok:false,reason:'当前演练已经开始，请使用继续。'};
    if(!engineRef.current||!isInitialRehearsal(engineRef.current))return {ok:false,reason:'当前不是初始状态，请先重置演练。'};
    startedRef.current=true;setStarted(true);setPlaying(true);
    return {ok:true,reason:''};
  },[setPlaying]);
  const [speed, setSpeed] = useState(1);
  const [revision, setRevision] = useState(0);
  const renderRef = useRef(snapshot);
  const updateCost = useRef(0);
  const updateMeter = useRef(new SimulationUpdateMeter());
  const updateTimings = useRef<SimulationTimingSummary>({count:0,meanMs:0,p95Ms:0});
  const lastUi = useRef(0);
  const publish = useCallback((force = true) => {
    const next = engineRef.current!.snapshot();
    renderRef.current = next;
    const now=performance.now();
    if(force || now-lastUi.current>=250){lastUi.current=now;setSnapshot(next);}
  }, []);
  useEffect(() => {
    if (!playing) return;
    const clock=new PlaybackClock();
    const run=generation.current;
    let last = performance.now(), lastTimingReport=last;
    const timer = setInterval(() => {
      if(!playingRef.current||generation.current!==run)return;
      const now = performance.now();
      const steps=clock.consume((now-last)/1000,speed);
      last = now;
      if (steps) {
        for(let i=0;i<steps;i++){
          const engine=engineRef.current!, tick=engine.time, began=performance.now();
          engine.step();
          if(engine.time!==tick){updateCost.current=performance.now()-began;updateMeter.current.record(updateCost.current);}
        }
        if(now-lastTimingReport>=1000){updateTimings.current=updateMeter.current.summary();lastTimingReport=now;}
        publish(false);
        if (engineRef.current!.halted || engineRef.current!.complete)
          {setPlaying(false);publish();}
      }
    }, 50);
    return () => clearInterval(timer);
  }, [playing, speed, revision, publish]);
  const reset = useCallback(
    (config?: ScenarioConfig) => {
      setPlaying(false);
      engineRef.current = config ? new SimulationEngine(config) : restoreInitialRehearsal(engineRef.current!);
      startedRef.current=false;setStarted(false);setSpeed(1);
      updateMeter.current=new SimulationUpdateMeter();
      updateTimings.current={count:0,meanMs:0,p95Ms:0};
      setRevision((n) => n + 1);
      publish();
    },
    [publish],
  );
  const seek = useCallback(
    (time: number) => {
      setPlaying(false);
      const current = engineRef.current!;
      const next = current.rewind(Math.floor(time));
      engineRef.current = next;
      updateMeter.current=new SimulationUpdateMeter();
      updateTimings.current={count:0,meanMs:0,p95Ms:0};
      publish();
    },
    [publish],
  );
  const adoptCheckpoint=useCallback((checkpoint:EngineCheckpoint)=>{
    setPlaying(false);
    engineRef.current=SimulationEngine.fromCheckpoint(checkpoint);
    publish();
  },[publish,setPlaying]);
  return {
    engineRef,
    started,
    start,
    autoPlayAllowed,
    renderRef,
    updateCost,
    updateTimings,
    snapshot,
    playing,
    setPlaying,
    speed,
    setSpeed,
    reset,
    seek,
    publish,
    revision,
    adoptCheckpoint,
  };
}
