import { toEvidenceItem } from '../../src/services/knowledge/compatibility';
import { assessEvidence,defaultKnowledgeScenario } from '../../src/services/knowledge/policy';
import { randomUUID } from 'node:crypto';
import type { SimulationEngine } from '../../src/simulation/engine/SimulationEngine';
import type { ScenarioContext } from '../../src/services/decision/scenarioContext';
import { decisionContext } from '../../src/services/decision/context';
import { localAnalysis } from '../../src/services/decision/localAnalysis';
import type { DecisionAnalysis,EvidenceItem } from '../../src/types/intelligence';
import { DecisionValidator } from './DecisionValidator';

export function localDecisionAnalysis(engine:SimulationEngine,context:ScenarioContext):DecisionAnalysis{
  const preset=localAnalysis(decisionContext(engine));
  const evidence:EvidenceItem[]=preset.evidence.map(e=>assessEvidence(toEvidenceItem(e),defaultKnowledgeScenario(context.totalParticipants,engine.rain,context.region)));
  const validator=new DecisionValidator();
  const decisionOptions=preset.decisions.map(p=>{
    const validation=validator.validate(engine,{actionType:p.id,executable:true});
    return {decisionId:p.id,actionType:p.id,title:p.recommendedAction,description:p.reasoning,objective:p.advantages[0],rationale:p.reasoning,
      prerequisites:p.assumptions,expectedEffects:p.advantages,risks:p.risks,failureConditions:['现场执行条件或世界状态发生变化时必须重新分析。'],
      sideEffects:[p.id==='reassign'?'减少主会场岗位覆盖，需要保留留守人员。':p.id==='add-lane'?'人员到达备用岗位前不会新增有效服务能力。':'不改变已经到场人员的现有队列。'],evidenceIds:p.evidence,executable:validation.ok,validation};
  });
  return {analysisId:randomUUID(),scenarioId:context.scenarioId,eventId:context.currentEvent?.eventId??null,snapshotVersion:context.snapshotVersion,simulationTime:context.simulationTime,generatedAt:new Date().toISOString(),mode:'LOCAL_DEMO',
    status:'human_review_required',situationSummary:'以下为基于当前真实状态的本地预设规则建议。未调用模型服务，未进行实时证据搜索。',observedFacts:context.observedFacts,
    assumptions:context.existingAssumptions,unknowns:context.unknownValues.map(v=>`${v.label}：未知，${v.reason}`),causalHypotheses:['暴雨使室外签到失效，后续人员转向室内服务；是否产生持续排队由模拟状态决定。'],decisionOptions,
    recommendedOptionId:null,recommendationRationale:'本地演示不宣称最优方案，请结合已验证条件选择并明确确认。',evidenceIds:evidence.map(e=>e.evidenceId),limitations:['未配置实时 AI 或当前选择本地演示。','黑客松原型，不能替代正式安全评估、当地官方预案和安全负责人的审核。'],humanReviewRequired:true,
    evidenceBundle:{evidence,citations:[],researchText:'',status:'local_demo',queries:[],queryFingerprint:'local-preset',missingCategories:[],retrievedAt:null},
    usage:{model:null,responseIds:[],inputTokens:0,outputTokens:0,totalTokens:0,webSearchCalls:0,durationMs:0,cached:false}};
}
