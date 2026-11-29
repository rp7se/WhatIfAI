// Mock model output only. No invented text is ever written to knowledge/.
import type {z} from 'zod';
import type {DecisionDraftV2Schema,EvidenceBundle,AnalysisDraftSchema} from '../src/types/intelligence';
import type {DecisionContext} from '../server/ai/DecisionContext';
import type {ResponseClient,ResponseEnvelope} from '../server/ai/AIProvider';
function draftFixture():z.infer<typeof AnalysisDraftSchema>{
  const option={description:'结合现场条件审核后再安排。',objective:'缓解签到压力并保留通行空间。',rationale:'考虑岗位与设备前提，不保证结果。',prerequisites:['核对人员、设备与通行条件。'],expectedEffects:['可能分担签到需求，须继续模拟验证。'],risks:['可能增加协调压力。'],failureConditions:['现场条件变化时失效。'],sideEffects:['相邻通道可能出现聚集。'],evidenceIds:[]};
  return {status:'human_review_required',situationSummary:'室外签到关闭后，需结合实际需求审核方案。',observedFacts:[],assumptions:['现场条件需人工复核。'],unknowns:['实地认证容量未知。'],causalHypotheses:['岗位变化可能影响人员流向。'],decisionOptions:[
    {...option,decisionId:'second-lane',actionType:'add-lane',title:'启用备用室内签到通道',executable:true},
    {...option,decisionId:'entry-guide',actionType:'reassign',title:'调配主会场人员负责入口引导',executable:true},
    {...option,decisionId:'retain-current',actionType:'baseline',title:'维持当前安排并加强观察',executable:false},
  ],recommendedOptionId:'second-lane',recommendationRationale:'优先审核备用通道，同时核实人员是否可调度。',evidenceIds:[],limitations:['模拟建议不能替代现场安全审核。'],humanReviewRequired:true};
}
function synthesisFixture(draft:unknown):ResponseEnvelope{return {status:'completed',model:'MOCK_PHASE_2_4_2',id:'mock-decision-only',usage:{input_tokens:10,output_tokens:20,total_tokens:30},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(draft),annotations:[]}]}]};}

export function engineeringDraft(context:DecisionContext,bundle:EvidenceBundle,numberOfOptions=3):z.infer<typeof DecisionDraftV2Schema>{
  const base=draftFixture(),hits=bundle.localEvidence??[],ids=hits.map(h=>h.sourceId),citations=hits.map((h,i)=>({citationId:`quote-${i}`,sourceId:h.sourceId,documentId:h.sourceId,chunkId:h.chunkId!,quote:h.excerpt.slice(0,120),pageNumber:h.pdfPages![0],clause:h.pageOrSection!,sha256:h.sha256,evidenceType:h.sourceType}));
  const options=base.decisionOptions.slice(0,numberOfOptions).map(o=>({...o,evidenceIds:ids,actionParameters:{},details:{executionOrder:[o.actionType],resourceRequirements:['需核对人员与设备就绪情况。'],dependencies:['需保持通道通行。'],assumptions:['现场条件需要人工复核。'],monitoringIndicators:['排队与岗位变化。'],reversibility:'应结合后续现场状态审核撤销或调整。',fallback:'停止进一步安排并重新审核。',
    claims:[{kind:'inference' as const,text:'岗位变化可能影响人员流动。',rationale:'根据当前岗位与模拟操作定义推测。',citationIds:citations.map(c=>c.citationId),snapshotFields:['people.queued' as const]}],
    chainEvents:[{triggerAction:o.actionType,expectedChange:'人员可能重新分流。',affectedEntities:['Check-in'],possibleEvent:'相邻通道可能出现新的聚集。',risks:['岗位调整可能增加协调压力。'],monitoringIndicators:['观察实际排队与通行状态。'],confidence:'low' as const,classification:'hypothesis' as const,rationale:'根据当前服务需求与岗位变化推测，尚未观测为事实。',citationIds:citations.map(c=>c.citationId),snapshotFields:['people.queued' as const]}],
  }}));
  return {...base,observedFacts:[],decisionOptions:options,evidenceIds:ids,mainRisks:['室内服务需求可能集中。'],monitoringIndicators:['持续监测通道和实际排队。'],chainEvents:['岗位与人员流动可能相互影响。'],confidence:'medium',evidenceCitations:citations,
    decisionReasoning:{facts:[{field:'people.total',value:context.people.total},{field:'people.notArrived',value:context.people.notArrived}],
      rejectedAlternatives:options.filter(o=>o.decisionId!==base.recommendedOptionId).map(o=>({optionId:o.decisionId,reason:'该方案解决的问题与当前签到服务压力不同，仍可作为备选。'})),revisitConditions:['人员、设备或天气状态变化时重评。'],
      comparison:options.map(o=>({optionId:o.decisionId,safety:'需保留通行空间。',riskControl:'需要持续监测现场变化。',resourceDemand:o.actionType==='add-lane'?'需合格工作人员及备用设备。':'需核实原岗位覆盖。',flowEffects:'可能改变人员流向。',queueEffects:'须继续模拟后才能观察。',capacity:'认证容量不可用。',difficulty:'需要岗位沟通与确认。',secondaryRisks:'可能增加相邻区域压力。',reversibility:'后续变化需要重新审核。',fallback:'条件失效则停止并重评。'})),
    }};
}
export function engineeringClient(change?:(draft:z.infer<typeof DecisionDraftV2Schema>,context:DecisionContext,bundle:EvidenceBundle)=>unknown):ResponseClient{
 return {create:async params=>{const {context,evidenceBundle}=JSON.parse(String(params.input)) as {context:DecisionContext;evidenceBundle:EvidenceBundle};const draft=engineeringDraft(context,evidenceBundle);const changed=change?.(draft,context,evidenceBundle);return synthesisFixture(changed??draft);}};
}
export const engineeringEnvelope=(draft:unknown):ResponseEnvelope=>synthesisFixture(draft);
