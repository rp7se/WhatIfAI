import type { SimulationEngine } from '../../simulation/engine/SimulationEngine';
import type { EngineCheckpoint } from '../../types/world';
import { simText } from '../../i18n/simulation';
import { DEFAULT_JURISDICTION,type EvidenceRegion } from '../../types/evidence';

// Stable across browser/server, independent of object insertion order.
export function canonicalJSON(value:unknown):string {
  if(Array.isArray(value))return `[${value.map(canonicalJSON).join(',')}]`;
  if(value!==null&&typeof value==='object')return `{${Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${JSON.stringify(k)}:${canonicalJSON(v)}`).join(',')}}`;
  return JSON.stringify(value)??'null';
}
export async function checkpointVersion(scenarioId:string,checkpoint:EngineCheckpoint){
  const bytes=new TextEncoder().encode(canonicalJSON({scenarioId,checkpoint}));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
export function scenarioContext(engine:SimulationEngine,scenarioId:string,snapshotVersion:string,region:EvidenceRegion|null=null,userEventDescription=''){
  const w=engine.worldState(),s=engine.snapshot(),m=w.metrics;
  const staff=s.agents.filter(a=>a.role!=='attendee');
  const significant=w.activeEvents.filter(e=>e.eventType!=='WORLD_INITIALIZED').map(e=>({eventId:e.eventId,eventType:e.eventType,occurredAt:e.occurredAt,affectedEntities:e.affectedEntities,affectedZones:e.affectedZones,causedBy:e.causedBy}));
  const current=significant.at(-1)??null;
  const entrance=w.entrances.map(e=>({...e,passableCells:e.cells.filter(p=>engine.isTraversable(p)).length}));
  return {
    ...DEFAULT_JURISDICTION,region,eventType:'campus_welcome',
    scenarioId,snapshotVersion,simulationTime:w.simulationTime,randomSeed:w.randomSeed,userEventDescription,
    currentEvent:current,activeEvents:significant,
    totalParticipants:s.agents.filter(a=>a.role==='attendee').length,arrivedParticipants:m.arrived,
    waitingParticipants:m.waiting,completedParticipants:m.checkedIn,totalStaff:staff.length,
    metricUnits:{averageWait:'seconds',scheduleDelay:'seconds',simulationTime:'seconds',zoneOccupancyRate:'percent',zoneArea:'model_square_meters'},
    availableStaff:m.staffAvailable,assignedStaff:w.staffAssignments,
    staffPositions:staff.map(a=>({id:a.id,role:a.role,position:a.position,state:a.state,station:a.station,qualifiedForCheckIn:a.qualifiedForCheckIn,destination:a.target})),
    resources:{budget:engine.config.budget,reserveSpaceAvailable:engine.config.reserveSpaceAvailable,reserveEquipmentAvailable:engine.config.reserveEquipmentAvailable},
    zones:w.zones.map(({cells,...zone})=>zone),zoneOccupancy:m.zonePopulation,
    checkInStations:w.serviceStations,queueMetrics:{waiting:m.waiting,awaitingCheckIn:m.awaitingCheckIn,movingToQueue:m.movingToQueue,inService:m.inService,averageWait:m.averageWait,maxQueue:m.maxQueue},
    entranceStatus:entrance,exitStatus:w.exits.map(e=>({...e,passable:engine.isTraversable(e.position)})),
    obstacles:w.obstacles,closedZones:null,closedServiceStations:w.serviceStations.filter(station=>!station.enabled).map(station=>station.id),
    currentDecisionState:{decisions:s.decisions.map(({id,time,approval})=>({id,time,approval})),actions:s.decisionActions.map(({actionType,status,requestedAt,appliedAt,prerequisites})=>({actionType,status,requestedAt,appliedAt,prerequisites}))},
    existingAssumptions:['固定网格用于简化演练，每格按一平方米建模，非实地测绘。','资格及设备可用性来自当前场景配置，实际活动需要现场复核。','室外签到服务关闭不等于整个室外区域禁止通行。'],
    unknownValues:[{field:'localJurisdiction',label:'省市及地方规定',value:null,reason:region?`已指定${region.name}，地方文件仍须逐项核实现行效力和适用范围。`:'默认中国大陆，未指定省市；地方规定不作直接依据。'},{field:'verifiedVenueCapacity',label:'认证场地容量',value:null,reason:'没有经过安全认证的实际场地容量。'},{field:'weatherForecast',label:'实时天气预报',value:null,reason:'天气来自本地演练脚本，不是实时预报。'},{field:'closedZones',label:'整个区域关闭状态',value:null,reason:'引擎提供服务点开闭状态，未建模整个区域关闭。'}],
    observedFacts:[`模拟时间为 ${s.time} 秒；参与者 ${m.total} 名，已到场 ${m.arrived} 名，已签到 ${m.checkedIn} 名。`,`当前实际排队 ${m.waiting} 人，工作人员 ${staff.length} 名。`,`室外签到${s.rain?'已关闭':'开放'}；平均等待时间${m.averageWait===null?'未知（暂无完成样本）':`${m.averageWait} 秒`}。`,...(current?[`当前事件：${simText.eventTypes[current.eventType]}。`]:[])],
  };
}
export type ScenarioContext=ReturnType<typeof scenarioContext>;
