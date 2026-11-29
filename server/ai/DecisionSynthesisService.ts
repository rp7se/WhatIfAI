import {decisionEvidenceInput} from './DecisionInput';
import {parseDecisionJSON} from './DecisionJSON';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { AnalysisDraftSchema,LocalAnalysisDraftSchema,DecisionDraftV2Schema,type DecisionAnalysis,type EvidenceBundle,type AnalysisProgress } from '../../src/types/intelligence';
import type { LocalCorpus,LocalReasoning } from '../../src/types/localKnowledge';
import type { ScenarioContext } from '../../src/services/decision/scenarioContext';
import type { SimulationEngine } from '../../src/simulation/engine/SimulationEngine';
import { EvidenceValidator,isDirectLocalLegalBasis } from './EvidenceValidator';
import { DecisionValidator,DecisionActionRegistry } from './DecisionValidator';
import { AIServiceError,readResponse,responseCall,usageRecord,type ResponseClient,type ResponseEnvelope } from './OpenAIGateway';
import { defaultKnowledgeScenario,isDirectLegalBasis,assessEvidence } from '../../src/services/knowledge/policy';
import {DecisionSystemPrompt} from './DecisionSystemPrompt';
import type {DecisionContext} from './DecisionContext';
import {validateDecisionReasoning,validateUnverifiedAssertions} from './DecisionOutputValidator';
import {citationCandidates} from './citationCandidates';

export class DecisionSynthesisService{
  async synthesize(context:ScenarioContext,bundle:EvidenceBundle,engine:SimulationEngine,objective:string,client:ResponseClient,signal:AbortSignal,began:number,researchResponse:ResponseEnvelope|null,localCorpus?:LocalCorpus,onStep?:(step:AnalysisProgress['steps'][number]['step'],status:AnalysisProgress['steps'][number]['status'])=>void):Promise<DecisionAnalysis>{
    const local=bundle.origin==='local_knowledge',evidenceValidator=new EvidenceValidator();
    const detailed=local&&!!localCorpus?.documents.some(d=>d.provenance||d.webProvenance),contract=detailed?DecisionDraftV2Schema:local?LocalAnalysisDraftSchema:AnalysisDraftSchema;
    if(local){if(!localCorpus)throw new AIServiceError('invalid_output','缺少本地原文验证上下文。');evidenceValidator.validateLocalHits(bundle.localEvidence??[],localCorpus);}
    const response=await responseCall(client,{
      max_output_tokens:6500,
      instructions:DecisionSystemPrompt,
      input:JSON.stringify({context,evidenceBundle:decisionEvidenceInput(bundle),verifiedCitationCandidates:detailed?citationCandidates(bundle.localEvidence??[],localCorpus!):[],objective,registeredActions:DecisionActionRegistry,constraints:[...context.existingAssumptions,'中国大陆场景先审查中国资料。地方文件须匹配行政区；HSE、国际研究、政策指导及推荐性标准不是中国全国法定义务。二百人不认定大型活动条例必然适用；体育标准不直接用于普通迎新。legalStatus为unknown的文件不能称现行有效。',...(local?['本次证据仅来自本地已审核正文，不使用网页搜索。sourceId 为本次 localEvidence.sourceId；evidenceIds 使用这些 sourceId，每个被引用 sourceId 都须在 evidenceCitations 中提供 excerpt 内逐字可找到的 quote，不添加 URL 或伪造来源。','mainRisks 解释主要风险；monitoringIndicators 指明持续监测内容；chainEvents 给出尚未验证的潜在连锁事件；confidence 说明推理可信度。每个方案均解释预期作用、人员设备前提、替代方案取舍与潜在负面影响。有条件时至少给出一个可行备选；条件不足须明确说明，不得编造可行性。']:[])],unknowns:context.unknownValues}),
      text:{format:{type:'json_schema',name:'whatif_decision_analysis',strict:true,schema:z.toJSONSchema(contract)}},
    },signal);
    const {text}=readResponse(response);
    onStep?.('claude','completed');onStep?.('options','running');
    if(text.length>100000)throw new AIServiceError('invalid_output','模型输出超过允许长度，未接受该分析。');
    let draft:z.infer<typeof AnalysisDraftSchema>,localReasoning:LocalReasoning|undefined;
    let engineering:z.infer<typeof DecisionDraftV2Schema>|undefined;
    try{
      if(detailed){engineering=DecisionDraftV2Schema.parse(parseDecisionJSON(text));const {mainRisks,monitoringIndicators,chainEvents,confidence,evidenceCitations,decisionReasoning:_,...base}=engineering;draft=base;localReasoning={mainRisks,monitoringIndicators,chainEvents,confidence,evidenceCitations};}
      else if(local){const {mainRisks,monitoringIndicators,chainEvents,confidence,evidenceCitations,...base}=LocalAnalysisDraftSchema.parse(parseDecisionJSON(text));draft=base;localReasoning={mainRisks,monitoringIndicators,chainEvents,confidence,evidenceCitations};}
      else draft=AnalysisDraftSchema.parse(parseDecisionJSON(text));
    }catch(error){
      if(error instanceof AIServiceError)throw error;
      if(error instanceof z.ZodError&&error.issues.some(i=>i.path.includes('actionType')||i.path.includes('actionParameters')))throw new AIServiceError('invalid_output','模型返回不支持的动作类型或越界参数，未接受该方案。');
      const failure=new AIServiceError('invalid_output',error instanceof SyntaxError?'模型返回的内容不是有效决策 JSON，未应用任何操作。':'结构化决策字段或必填信息未通过严格校验，未应用任何操作。');
      if(error instanceof z.ZodError)failure.schemaIssues=error.issues.map(issue=>({path:issue.path.join('.'),code:issue.code}));
      throw failure;
    }
    onStep?.('options','completed');onStep?.('validation','running');
    if(engineering){evidenceValidator.detailedReferences(engineering.evidenceCitations,bundle.localEvidence??[],localCorpus!);validateDecisionReasoning(engineering,context as DecisionContext,bundle);}
    if(local){
      // v2 permits explicitly traced whitespace-only normalization, never fuzzy matching.
      evidenceValidator.localReferences([...draft.evidenceIds,...draft.decisionOptions.flatMap(o=>o.evidenceIds)],localReasoning!.evidenceCitations,bundle.localEvidence??[],!!engineering);
    }
    else evidenceValidator.references(draft.evidenceIds,bundle.evidence);
    const ids=new Set(draft.decisionOptions.map(o=>o.decisionId));
    if(ids.size!==draft.decisionOptions.length||new Set(draft.decisionOptions.map(o=>o.actionType)).size!==draft.decisionOptions.length||draft.recommendedOptionId!==null&&!ids.has(draft.recommendedOptionId))throw new AIServiceError('invalid_output','模型返回了重复方案、重复操作或不存在的方案编号。');
    const narratives=[draft.situationSummary,draft.recommendationRationale,...draft.assumptions,...draft.unknowns,...draft.causalHypotheses,...draft.limitations,...draft.decisionOptions.flatMap(o=>[o.title,o.description,o.objective,o.rationale,...o.prerequisites,...o.expectedEffects,...o.risks,...o.failureConditions,...o.sideEffects])];
    if(localReasoning)narratives.push(...localReasoning.mainRisks,...localReasoning.monitoringIndicators,...localReasoning.chainEvents);
    if(engineering)narratives.push(...engineering.decisionReasoning.revisitConditions,...engineering.decisionReasoning.rejectedAlternatives.map(r=>r.reason),...engineering.decisionReasoning.comparison.flatMap(c=>[c.safety,c.riskControl,c.resourceDemand,c.flowEffects,c.queueEffects,c.capacity,c.difficulty,c.secondaryRisks,c.reversibility,c.fallback]),...engineering.decisionOptions.flatMap(o=>[...o.details.resourceRequirements,...o.details.dependencies,...o.details.assumptions,...o.details.monitoringIndicators,o.details.reversibility,o.details.fallback,...o.details.claims.filter(c=>c.kind!=='legal').flatMap(c=>[c.text,c.rationale]),...o.details.chainEvents.flatMap(c=>[c.expectedChange,c.possibleEvent,c.rationale,...c.risks,...c.monitoringIndicators])]));
    if(narratives.some(s=>!/[\u3400-\u9fff]/.test(s)||/\d|[一二三四五六七八九十百千万]+(?:分钟|秒|人|成|倍)/.test(s)))throw new AIServiceError('invalid_output','模型叙述包含未授权数值或未使用中文，已拒绝该结果。');
    if(engineering&&narratives.some(s=>!/不能|未核实|尚未|没有|未知|不可用|假设|可能/.test(s)&&/认证(?:安全)?容量(?:为|是|达到|充足|足够)|(?:已经|已)(?:离场|疏散完毕)|(?:整个|全部)区域(?:已经|已)(?:关闭|开放)|(?:实时气象|官方气象预报)(?:显示|确认|表明)/.test(s)))throw new AIServiceError('invalid_output','模型将引擎未提供的未知信息当成现场事实，已拒绝。');
    if(engineering)validateUnverifiedAssertions([draft.situationSummary,draft.recommendationRationale,...draft.decisionOptions.flatMap(o=>[o.description,o.rationale]),...engineering.decisionOptions.flatMap(o=>o.details.claims.filter(c=>c.kind!=='legal'&&c.kind!=='assumption').map(c=>c.text))],context as DecisionContext);
    const validator=new DecisionValidator();
    const scope={...defaultKnowledgeScenario(context.totalParticipants,false,context.region),eventType:context.eventType};
    const decisionOptions=draft.decisionOptions.map(option=>{
      if(!local)evidenceValidator.references(option.evidenceIds,bundle.evidence);
      const referenced=bundle.evidence.filter(e=>option.evidenceIds.includes(e.evidenceId));
      const text=[option.title,option.description,option.rationale,...option.prerequisites,...option.risks].join(' ');
      if(/法定|法律要求|全国统一|强制性要求|法规规定|条例要求/.test(text)&&(!referenced.some(e=>isDirectLegalBasis(e,scope)||local&&isDirectLocalLegalBasis(e,scope,bundle.localEvidence??[]))||referenced.some(e=>assessEvidence(e,scope).applicability==='not_applicable')))
        throw new AIServiceError('invalid_output','方案将未核实或不适用的资料表述为法律要求，已拒绝。');
      const executable=option.executable&&bundle.status==='ready'&&option.evidenceIds.length>0&&!referenced.some(e=>assessEvidence(e,scope).applicability==='not_applicable')&&['ready','human_review_required'].includes(draft.status);
      const validation=validator.validate(engine,{...option,executable});
      return {...option,executable:executable&&validation.ok,validation};
    });
    const sufficient=bundle.status==='ready';
    // Keep separate analyses' ev-1 references from ever aliasing different URLs.
    const analysisId=randomUUID(),evidenceId=(id:string)=>`${analysisId}:${id}`;
    const evidenceBundle:EvidenceBundle={...bundle,...(local?{localEvidence:bundle.localEvidence?.map(hit=>({...hit,evidenceId:evidenceId(hit.sourceId)}))}:{}),evidence:bundle.evidence.map(item=>({...item,evidenceId:evidenceId(item.evidenceId),supportingClaims:item.supportingClaims.map(claim=>({...claim,claimId:evidenceId(claim.claimId)}))}))};
    const alternativesOK=!local||decisionOptions.filter(o=>o.executable).length>=2;
    onStep?.('validation','completed');
    return {...draft,...(local&&'contextHash' in context?{context:context as DecisionContext,contextHash:(context as DecisionContext).contextHash}:{}),...(engineering?{schemaVersion:2 as const,decisionReasoning:engineering.decisionReasoning}:{}),analysisId,scenarioId:context.scenarioId,eventId:context.currentEvent?.eventId??null,snapshotVersion:context.snapshotVersion,simulationTime:context.simulationTime,
      generatedAt:new Date().toISOString(),mode:'LIVE_AI',evidenceBundle,evidenceIds:draft.evidenceIds.map(evidenceId),usage:usageRecord([...(researchResponse?[researchResponse]:[]),response],began),
      observedFacts:context.observedFacts,unknowns:[...draft.unknowns,...context.unknownValues.map(v=>`${v.label}：未知，${v.reason}`)],assumptions:[...draft.assumptions,...context.existingAssumptions],decisionOptions:decisionOptions.map(option=>({...option,...(!alternativesOK?{executable:false,validation:{...option.validation,ok:false,reasons:[...option.validation.reasons,'缺少同时满足条件的可行备选，请补充现场条件。']}}:{}),evidenceIds:option.evidenceIds.map(evidenceId)})),
      status:!sufficient?'insufficient_evidence':!alternativesOK?'insufficient_context':draft.status,recommendedOptionId:sufficient&&alternativesOK&&decisionOptions.some(o=>o.decisionId===draft.recommendedOptionId&&o.executable)?draft.recommendedOptionId:null,
      ...(localReasoning?{localReasoning:{...localReasoning,confidence:sufficient?localReasoning.confidence:'low'}}:{}),
      limitations:[...draft.limitations,local?'本地正文和逐字引用经过程序核对；法律适用、来源真实性及现场安全条件仍需人工审核。':'网页检索内容未经独立全文核验；建议不能替代当地应急预案或正式安全评估。',...(!sufficient?['所需证据类别不完整，不推荐或授权执行实时 AI 方案。']:[]),...(!alternativesOK?['当前执行条件不足以支持推荐方案及可行备选，需要补充现场条件。']:[])],humanReviewRequired:true};
  }
}
