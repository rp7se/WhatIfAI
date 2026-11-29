import type {DecisionAnalysis,EvidenceBundle} from '../../src/types/intelligence';
import type {LocalCorpus} from '../../src/types/localKnowledge';
import type {DecisionContext} from './DecisionContext';
import type {SimulationEngine} from '../../src/simulation/engine/SimulationEngine';
import {citationCandidates} from './citationCandidates';
import {EvidenceValidator} from './EvidenceValidator';
import {DecisionValidator} from './DecisionValidator';

/** Existing deterministic rules + actual admitted text; never a Claude response. */
export function attachLocalDemoEvidence(preset:DecisionAnalysis,context:DecisionContext,bundle:EvidenceBundle,corpus:LocalCorpus,engine:SimulationEngine,bindInstance:boolean):DecisionAnalysis{
 const validator=new EvidenceValidator(),hits=validator.validateLocalHits(bundle.localEvidence??[],corpus);
 const quotes=citationCandidates(hits,corpus),ids=quotes.map(c=>c.sourceId);
 validator.localReferences(ids,quotes,hits);validator.detailedReferences(quotes,hits,corpus);
 const sufficient=bundle.status==='ready'&&ids.length>0,id=(source:string)=>`${preset.analysisId}:${source}`;
 const options=preset.decisionOptions.map(option=>{
  const validation=new DecisionValidator().validate(engine,{...option,executable:option.executable&&sufficient});
  return {...option,evidenceIds:sufficient?ids.map(id):[],executable:option.executable&&sufficient&&validation.ok,validation};
 });
 const recommended=options.find(o=>o.executable)?.decisionId??null;
 return {...preset,...(bindInstance?{schemaVersion:2 as const}:{}),context,contextHash:context.contextHash,eventDescription:context.userEventDescription,
  status:sufficient?'human_review_required':'insufficient_evidence',decisionOptions:options,recommendedOptionId:recommended,
  situationSummary:'本地演示：根据当前引擎快照与预置规则整理方案，未调用 Claude。下列官方原文来自本次实际检索；规则建议不是官方结论。',
  recommendationRationale:sufficient?'按既有规则与当前可执行条件列出优先审核项；须比较资源、转移压力与未解决风险，不宣称全局最优。':'当前缺少可核验的准入正文或引用，不授权执行。可以继续观察模拟并补充资料。',
  evidenceIds:sufficient?ids.map(id):[],
  evidenceBundle:{...bundle,evidence:bundle.evidence.filter(e=>ids.includes(e.evidenceId)).map(e=>({...e,evidenceId:id(e.evidenceId)})),localEvidence:hits.map(h=>({...h,evidenceId:id(h.sourceId)})),citations:[]},
  localReasoning:{mainRisks:['室内签到需求集中，入口与相邻通道可能承受转移压力。','设施启用与人员到岗必须分别确认。'],monitoringIndicators:['实际排队、在途与未签到人数。','工作人员位置、备用台就绪状态与区域人员分布。'],chainEvents:['启用备用台后，人员可能改道；工作人员到岗前不会新增实际服务能力。','调动人员可能减少原岗位覆盖，需要持续监测。'],confidence:'low',evidenceCitations:quotes},
  decisionReasoning:{facts:[{field:'people.total',value:context.people.total},{field:'people.staff',value:context.people.staff}],
   rejectedAlternatives:options.filter(o=>o.decisionId!==recommended).map(o=>({optionId:o.decisionId,reason:o.executable?'该方案侧重其他运行约束，仍需比较副作用。':'当前执行前提未满足，不应直接应用。'})),
   revisitConditions:['世界状态、用户事件描述、岗位或证据版本变化后重新分析。'],
   comparison:options.map(o=>({optionId:o.decisionId,safety:'不提供现实安全保证，必须保留通行空间。',riskControl:o.risks.join('；'),resourceDemand:o.prerequisites.join('；'),flowEffects:o.sideEffects.join('；'),queueEffects:o.expectedEffects.join('；'),capacity:'实地认证容量暂不可用。',difficulty:'需核对岗位、设备与人员收悉。',secondaryRisks:o.sideEffects.join('；'),reversibility:'变更或撤销需重新检查现场条件。',fallback:'条件失效时停止进一步安排，重新审核。'}))},
  limitations:[...preset.limitations,'原文仅支持对应职责与防范原则，不证明本地演示方案具有法律强制性或现实预测精度。',...(!sufficient?['证据不足，所有操作仅供讨论，不可执行。']:[])],
 };
}
