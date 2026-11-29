import type {Snapshot,Agent} from '../../types/simulation';
import type {Point} from '../../game/maps/venue';

/** Receipt inspection stays on the applied checkpoint even after live playback
 * or a hypothetical branch has advanced. This never mutates an engine. */
export function cockpitSnapshot(mode:'live'|'before'|'after'|'split'|'receipt',current:Snapshot,frames:Snapshot[]|undefined,index:number,receipt:Snapshot|undefined):Snapshot{
 if(mode==='receipt')return receipt??current;
 // The nested split view owns its own timeline. Parent inspectors must not
 // claim its independently selected frame; keep explicitly current facts.
 if(mode==='split')return current;
 return mode!=='live'&&frames?frames[index]??current:current;
}

/** Display-only selection: use the last actual observation, never interpolate metrics. */
export function frameAt(frames:Snapshot[],time:number):Snapshot|null{
 let chosen:Snapshot|null=null;
 for(const frame of frames){if((frame.observedAt??frame.time)<=time&&(!chosen||(frame.observedAt??frame.time)>=(chosen.observedAt??chosen.time)))chosen=frame;}
 return chosen;
}
export function snapshotDelta(before:Snapshot,after:Snapshot){
 const earlier=new Map(before.agents.map(a=>[a.id,a]));
 const changed=after.agents.flatMap(a=>{const b=earlier.get(a.id);return b&&JSON.stringify([b.target,b.station,b.state,b.route])!==JSON.stringify([a.target,a.station,a.state,a.route])?[{id:a.id,role:a.role,before:b,after:a}]:[];});
 return {zones:[...new Set([...Object.keys(before.metrics.zonePopulation),...Object.keys(after.metrics.zonePopulation)])].map(id=>({id,before:before.metrics.zonePopulation[id]??null,after:after.metrics.zonePopulation[id]??null})),
  changed,moving:{before:before.agents.filter(a=>['walking','rerouting','toHall'].includes(a.state)).length,after:after.agents.filter(a=>['walking','rerouting','toHall'].includes(a.state)).length},
  queue:{before:before.metrics.waiting,after:after.metrics.waiting},
  stations:after.serviceStations.map(a=>({id:a.id,before:before.serviceStations.find(b=>b.id===a.id)??null,after:a})),
  newEvents:after.causalEvents.filter(e=>!before.causalEvents.some(b=>b.eventId===e.eventId)),
 };
}
export const facilityState=(station:{enabled:boolean;ready:boolean}|null|undefined)=>!station?'当前不可用':!station.enabled?'未启用或已关闭':station.ready?'已启用且就绪':'已启用，尚未就绪';
/** Hit-test an existing route in grid coordinates; never edits or replans it. */
export function routeAt(agents:Agent[],point:Point,tolerance=.3):string|null{
 for(const a of agents){const nodes=[a.position,...a.route];for(let i=1;i<nodes.length;i++){
  const p=nodes[i-1],q=nodes[i],dx=q.x-p.x,dy=q.y-p.y,len=dx*dx+dy*dy,t=len?Math.max(0,Math.min(1,((point.x-p.x)*dx+(point.y-p.y)*dy)/len)):0;
  if(Math.hypot(point.x-p.x-t*dx,point.y-p.y-t*dy)<=tolerance)return a.id;
 }}return null;
}
export type JourneyFacts={started:boolean;rain:boolean;analysis:boolean;compared:boolean;approved:boolean;executed:boolean;failed:boolean};
export function journeyStage(f:JourneyFacts){return f.executed?5:f.approved?4:f.analysis?(f.compared?4:3):f.rain?2:f.started?1:0;}
export function keyMoments(frames:Snapshot[],at:number){
 const seen=new Map<number,string>();seen.set(frames[0]?.observedAt??frames[0]?.time??0,'初始观测');
 for(const f of frames)for(const e of f.causalEvents)if(['RAIN_START','OUTDOOR_CHECKIN_CLOSED','SECOND_DESK_OPENED','DECISION_APPROVED'].includes(e.eventType))seen.set(e.occurredAt,e.eventType==='SECOND_DESK_OPENED'?'备用台就绪':e.eventType==='DECISION_APPROVED'?'方案干预':'暴雨与关闭');
 seen.set(at,'方案干预');const last=frames.at(-1);if(last)seen.set(last.observedAt??last.time,'观测末尾');
 return [...seen].sort((a,b)=>a[0]-b[0]).map(([time,label])=>({time,label}));
}
