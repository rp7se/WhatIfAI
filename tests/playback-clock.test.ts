import {expect,it} from 'vitest';
import {PlaybackClock,SimulationUpdateMeter,SIMULATION_TICKS_PER_SECOND} from '../src/simulation/runtime/PlaybackClock';
import {SimulationEngine} from '../src/simulation/engine/SimulationEngine';
import {DEFAULT_CONFIG} from '../src/types/simulation';
import {groupTimelineMarkers} from '../src/components/timelineMarkers';
it('advances real model ticks at 24 per second and scales actual work at 2x and 4x',()=>{
 for(const speed of [1,2,4]){const clock=new PlaybackClock();let actual=0;for(let i=0;i<200;i++)actual+=clock.consume(.05,speed);expect(actual).toBe(10*SIMULATION_TICKS_PER_SECOND*speed);}
});
it('preserves the complete deterministic world at the same simulated time despite irregular playback intervals',()=>{
 const baseline=new SimulationEngine(DEFAULT_CONFIG),played=new SimulationEngine(DEFAULT_CONFIG),clock=new PlaybackClock();
 baseline.step(720);
 for(let i=0;i<60;i++)for(const dt of [.017,.033,.05,.1,.3])played.step(clock.consume(dt));
 expect(played.time).toBe(720);expect(played.exportCheckpoint()).toEqual(baseline.exportCheckpoint());
},15000);
it('bounds a stalled callback and preserves its bounded backlog without inventing steps',()=>{
 const clock=new PlaybackClock();const counts=[clock.consume(2,4),clock.consume(0,4),clock.consume(0,4),clock.consume(0,4)];expect(counts.every(n=>n<=12)).toBe(true);expect(counts.reduce((a,b)=>a+b,0)).toBe(48);
});
it('collects individual simulation update samples rather than repeating CPU costs for render frames',()=>{
 const meter=new SimulationUpdateMeter();for(const value of [1,2,3,4,20])meter.record(value);expect(meter.summary()).toEqual({count:5,meanMs:6,p95Ms:20});
});
it('keeps all simultaneous and nearby event choices in a single non-overlapping timeline marker',()=>{
 const source=[0,17,25,25,25,40,45,60].map((time,index)=>({id:String(index),time,title:String(time)}));
 const grouped=groupTimelineMarkers(source,7200);expect(grouped).toHaveLength(1);expect(grouped[0].items.map(item=>item.id)).toEqual(source.map(item=>item.id));
});
it('keeps separated markers spaced and includes boundary-time events',()=>{
 const grouped=groupTimelineMarkers([0,50,99,100].map((time,index)=>({id:String(index),time,title:'事件'})),100);
 expect(grouped.flatMap(group=>group.items)).toHaveLength(4);expect(grouped.at(-1)?.position).toBe(98);
 expect(new Set(grouped.map(group=>group.position)).size).toBe(grouped.length);
});
