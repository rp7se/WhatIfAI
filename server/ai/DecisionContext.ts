import {createHash} from 'node:crypto';
import type {SimulationEngine} from '../../src/simulation/engine/SimulationEngine';
import {canonicalJSON,type ScenarioContext} from '../../src/services/decision/scenarioContext';
import {zoneAt} from '../../src/game/maps/venue';
import {actionCapabilities} from './DecisionValidator';
import {AIServiceError} from './AIProvider';

export type CaptureMetadata={simulationId?:string;paused?:boolean;snapshotTimestamp?:string;snapshotSequence?:number};
export function buildDecisionContext(engine:SimulationEngine,base:ScenarioContext,evidenceVersion:string,capture:CaptureMetadata={}){
  const frame=engine.snapshot(),world=engine.worldState(),attendees=frame.agents.filter(a=>a.role==='attendee'),staff=frame.agents.filter(a=>a.role!=='attendee');
  const arrived=attendees.filter(a=>a.state!=='pending'),checked=attendees.filter(a=>a.checkedIn);
  const capabilities=actionCapabilities(engine);
  if(capture.snapshotTimestamp&&!Number.isFinite(Date.parse(capture.snapshotTimestamp)))throw new AIServiceError('invalid_context','快照采集时间格式无效。',400);
  if(attendees.length!==engine.config.attendees||staff.length!==engine.config.staff||base.totalParticipants!==attendees.length||base.arrivedParticipants!==arrived.length||base.completedParticipants!==checked.length||checked.some(a=>a.state==='pending'))throw new AIServiceError('invalid_context','现场人员口径与引擎配置不一致，已拒绝分析。',400);
  const payload={...base,schemaVersion:2 as const,simulationId:capture.simulationId??base.scenarioId,
    snapshotTimestamp:capture.snapshotTimestamp??new Date().toISOString(),eventId:base.currentEvent?.eventId??null,evidenceVersion,
    playback:{paused:capture.paused??'unavailable',source:capture.paused===undefined?'unavailable':'client_control'},
    people:{total:attendees.length,arrived:arrived.length,notArrived:attendees.length-arrived.length,checkedIn:checked.length,notCheckedIn:attendees.length-checked.length,
      arrivedNotCheckedIn:arrived.filter(a=>!a.checkedIn).length,queued:attendees.filter(a=>a.state==='queue').length,
      moving:attendees.filter(a=>['walking','rerouting','toHall'].includes(a.state)).length,departed:'unavailable' as const,staff:staff.length,totalAgents:frame.agents.length},
    areaStates:world.zones.map(z=>({id:z.id,name:z.label,type:'unavailable',population:world.metrics.zonePopulation[z.id],participantPopulation:arrived.filter(a=>zoneAt(a.position)===z.id).length,
      capacity:z.capacity??'unavailable',remainingCapacity:z.capacity===null?'unavailable':z.capacity-world.metrics.zonePopulation[z.id],open:'unavailable',
      restrictions:z.reserved?'保留区域，遵循引擎通行限制':'整体区域开闭未建模；服务点开闭另列',emergencyArea:z.reserved,capacityKind:'simulation_model_only'})),
    staffState:staff.map(a=>({id:a.id,role:a.role,position:a.position,destination:a.target,task:a.station,state:a.state,
      dispatchable:capabilities.some(c=>c.staffIds.includes(a.id)&&c.preconditions.every(p=>p.satisfied))&&a.state==='station',
      resourceConflict:a.state!=='station',qualification:a.qualifiedForCheckIn})),
    serviceState:world.serviceStations.map(s=>({...s,queueCount:s.queue.length,serviceCapacity:{value:s.enabled&&s.ready?60/s.serviceSeconds:0,unit:'model_people_per_minute',basis:'配置服务时间；不是实地测定容量'},reserve:s.id==='extra'})),
    activityState:frame.halted?'halted':frame.complete?'completed':'active',weather:{rain:frame.rain,source:'local_rehearsal_script'},
    appliedMeasures:frame.decisions,capabilities,
    userEvent:{originalDescription:base.userEventDescription,structured:'unavailable',source:'manager_report_not_engine_fact'},
    warningReception:{officialWarning:'unavailable',staffReceived:'unavailable',transmissionDelay:'unavailable',schoolEmergencyPlan:'unavailable'},
    unavailableFields:['schoolEmergencyPlan','officialWarning','staffWarningReception','warningTransmissionDelay','realWaitingTime','realEvacuationSuccessRate','realCasualties','realAccidentProbability','departed','zoneType','zoneOpen','verifiedVenueCapacity','realWeather','userEventStructured'],
  };
  const contextHash=createHash('sha256').update(canonicalJSON(payload)).digest('hex');
  return {...payload,contextHash};
}
export type DecisionContext=ReturnType<typeof buildDecisionContext>;
