import type { SimulationEngine } from '../../src/simulation/engine/SimulationEngine';
import type { DecisionOption,DecisionValidation } from '../../src/types/intelligence';
import type { DecisionId } from '../../src/types/simulation';
import type { ActionPrerequisite } from '../../src/types/actions';
import { findPath,cellKey } from '../../src/game/pathfinding/astar';

export const DecisionActionRegistry:Readonly<Record<DecisionId,{description:string}>>=Object.freeze({
  'add-lane':{description:'启用已安装的备用签到台'},stagger:{description:'调整尚未到场人员的释放时间'},
  reassign:{description:'调配原主会场工作人员至入口引导'},reorder:{description:'调整活动流程顺序'},
});
export const registeredAction=(id:string):id is DecisionId=>Object.hasOwn(DecisionActionRegistry,id);
export function selectedWorker(engine:SimulationEngine,id:string){
  if(id==='reassign')return engine.agents.find(a=>a.role==='staff'&&a.station==='hall');
  if(id!=='add-lane')return;
  const w=engine.worldState(),target=w.serviceStations.find(s=>s.id==='extra')?.staffPosition;
  return engine.agents.find(a=>a.role==='staff'&&a.qualifiedForCheckIn&&['outdoor','spare'].includes(a.station)&&target&&(a.position.x===target.x&&a.position.y===target.y||findPath(a.position,target,new Set(),engine.config.layout,new Set(w.obstacles.map(cellKey))).length>0));
}
export function actionCapabilities(engine:SimulationEngine){
  return Object.entries(DecisionActionRegistry).map(([actionType,definition])=>({
    actionType:actionType as DecisionId,...definition,
    parameters:{type:'object' as const,properties:{},additionalProperties:false as const},
    parameterRange:'现有引擎仅支持固定操作，不接受模型指定人数、坐标、容量或任意指令。',
    preconditions:new DecisionValidator().validate(engine,{actionType:actionType as DecisionId,executable:true}).checks,
    staffIds:selectedWorker(engine,actionType)?[selectedWorker(engine,actionType)!.id]:[],
    conflicts:['同一分析仅允许一次人工批准和一次操作；岗位占用、设备与预算条件执行前重新核验。'],
    execution:'SimulationEngine.requestAction → 人工确认 → confirmAction',
    failureConditions:['快照变化','操作已应用','现有前提检查不满足'],
  }));
}
export class DecisionValidator{
  validate(engine:SimulationEngine,option:Pick<DecisionOption,'actionType'|'executable'>&{actionParameters?:Record<string,never>}):DecisionValidation{
    if(option.actionParameters&&Object.keys(option.actionParameters).length)return {ok:false,checks:[],reasons:['当前引擎操作不接受额外参数。']};
    if(!registeredAction(option.actionType)||!option.executable)return {ok:false,checks:[],reasons:['此方案仅供概念讨论，不属于可授权执行的操作。']};
    const checks=engine.prerequisites(option.actionType);
    const check=(id:string,description:string,satisfied:boolean,missingReason:string):ActionPrerequisite=>({id,description,satisfied,missingReason});
    const world=engine.worldState();
    if(option.actionType==='add-lane'){
      const desk=world.serviceStations.find(s=>s.id==='extra');
      // Match the exact candidate chosen by the existing engine, not a different worker.
      const candidate=selectedWorker(engine,option.actionType);
      checks.push(check('actual-desk','备用签到台真实存在且尚未启用',!!desk&&!desk.enabled,'备用签到台不存在或已经启用。'),
        check('free-worker','可调配人员真实存在且未在其他任务途中',!!candidate&&candidate.state==='station'&&(!candidate.station||!['indoor','extra'].includes(candidate.station)),'没有可用的合格工作人员，或人员已在执行其他任务。'));
    }
    if(option.actionType==='reassign'){
      const candidate=selectedWorker(engine,option.actionType);
      const coverage=engine.agents.filter(a=>a.role!=='attendee'&&a.station==='hall'&&a.id!==candidate?.id&&a.state==='station');
      checks.push(check('actual-worker','原引擎选择的主会场人员真实存在且可调配',!!candidate&&candidate.state==='station','没有可调配的主会场工作人员，或人员已被其他任务占用。'),
        check('chosen-worker-route','实际被选人员可以到达入口引导岗位',!!candidate&&(candidate.position.x===16&&candidate.position.y===19||findPath(candidate.position,{x:16,y:19},new Set(),engine.config.layout,new Set(world.obstacles.map(cellKey))).length>0),'拟调配人员无法到达入口引导岗位。'),
        check('valid-destination','入口引导岗位存在且通行',world.zones.some(z=>z.id==='Check-in')&&engine.isTraversable({x:16,y:19}),'入口引导区域不存在或不可通行。'),
        check('hall-coverage','调配后原主会场仍有在岗人员',coverage.length>0,'调配会导致原主会场无人留守。'));
    }
    const reasons=checks.filter(p=>!p.satisfied).map(p=>p.missingReason);
    return {ok:!reasons.length,checks,reasons};
  }
}
