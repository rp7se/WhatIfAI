import { randomUUID } from 'node:crypto';
import { SimulationEngine } from '../../src/simulation/engine/SimulationEngine';
import type { AIApplyReceipt,DecisionAnalysis,DecisionOption } from '../../src/types/intelligence';
import { checkpointVersion,canonicalJSON } from '../../src/services/decision/scenarioContext';
import { AIServiceError } from './OpenAIGateway';
import { DecisionValidator,registeredAction } from './DecisionValidator';

export class SimulationCommandAdapter{
  async apply(engine:SimulationEngine,analysis:DecisionAnalysis,option:DecisionOption,operator:string,confirmed:boolean):Promise<AIApplyReceipt>{
    if(!confirmed||!operator.trim())throw new AIServiceError('confirmation_required','必须勾选明确确认，并填写操作人后才能执行。',409);
    if(!registeredAction(option.actionType))throw new AIServiceError('unsupported_action','不支持执行该操作类型。',409);
    const validation=new DecisionValidator().validate(engine,option);
    if(!validation.ok)throw new AIServiceError('prerequisite_failed',validation.reasons.join(' '),409);
    const beforeMetrics=engine.metrics(),beforeCheckpoint=engine.exportCheckpoint();
    if(await checkpointVersion(analysis.scenarioId,beforeCheckpoint)!==analysis.snapshotVersion)throw new AIServiceError('stale_snapshot','执行前快照与分析不一致。',409);
    const action=engine.requestAction(option.actionType,{reasoning:option.rationale,assumptions:option.prerequisites,risks:option.risks,evidenceReferences:option.evidenceIds});
    const result=engine.confirmAction(action.actionId,operator,true);
    if(!result.ok)throw new AIServiceError('prerequisite_failed',result.reason,409);
    const checkpoint=engine.exportCheckpoint();
    if(!checkpoint||canonicalJSON(SimulationEngine.fromCheckpoint(checkpoint).worldState())!==canonicalJSON(checkpoint.world))throw new AIServiceError('execution_failed','引擎执行回执无法重建，未接收该回执。',502);
    const afterMetrics=engine.metrics(),beforeWorld=beforeCheckpoint.world,afterWorld=checkpoint.world;
    return {commandId:randomUUID(),analysisId:analysis.analysisId,decisionId:option.decisionId,beforeVersion:analysis.snapshotVersion,afterVersion:await checkpointVersion(analysis.scenarioId,checkpoint),simulationTime:engine.time,
      beforeMetrics,afterMetrics,checkpoint,beforeCheckpoint,outcome:'succeeded',changes:{
        zones:afterWorld.zones.filter(z=>beforeMetrics.zonePopulation[z.id]!==afterMetrics.zonePopulation[z.id]).map(z=>({id:z.id,before:beforeMetrics.zonePopulation[z.id],after:afterMetrics.zonePopulation[z.id]})),
        staff:afterWorld.staffAssignments.filter(s=>{const prev=beforeWorld.staffAssignments.find(p=>p.agentId===s.agentId);return !prev||canonicalJSON(prev)!==canonicalJSON(s);}).map(s=>({id:s.agentId,before:beforeWorld.staffAssignments.find(p=>p.agentId===s.agentId)?.station??'unavailable',after:s.station,beforePosition:beforeWorld.staffAssignments.find(p=>p.agentId===s.agentId)!.position,afterPosition:s.position,destination:s.destination})),
        eventsAdded:afterWorld.activeEvents.filter(e=>!beforeWorld.activeEvents.some(b=>b.eventId===e.eventId)).map(e=>e.eventId),
        stations:afterWorld.serviceStations.filter(s=>{const prev=beforeWorld.serviceStations.find(p=>p.id===s.id)!;return prev.enabled!==s.enabled||prev.ready!==s.ready;}).map(s=>{const p=beforeWorld.serviceStations.find(p=>p.id===s.id)!;return {id:s.id,beforeEnabled:p.enabled,afterEnabled:s.enabled,beforeReady:p.ready,afterReady:s.ready};}),
        people:{before:beforeMetrics.total,after:afterMetrics.total},queue:{before:beforeMetrics.waiting,after:afterMetrics.waiting},actions:[{actionType:option.actionType,status:'succeeded',reason:null}],
      },action:engine.snapshot().decisionActions.find(a=>a.actionId===action.actionId)!,comparisonKind:'before_after_actual'};
  }
}
