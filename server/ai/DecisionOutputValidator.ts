import type {z} from 'zod';
import type {DecisionDraftV2Schema} from '../../src/types/intelligence';
import type {DecisionContext} from './DecisionContext';
import type {EvidenceBundle} from '../../src/types/intelligence';
import {AIServiceError} from './AIProvider';
import {isDirectLegalBasis,defaultKnowledgeScenario} from '../../src/services/knowledge/policy';
import {isDirectLocalLegalBasis} from './EvidenceValidator';

export function contextField(context:DecisionContext,field:string):unknown{return field.split('.').reduce<unknown>((value,key)=>value&&typeof value==='object'?(value as Record<string,unknown>)[key]:undefined,context);}
// Only inspect assertive model prose, never change or "correct" legal quotes.
// Conditions/unknowns are allowed; an unqualified invented observation is not.
export function validateUnverifiedAssertions(texts:string[],context:DecisionContext){
 for(const sentence of texts.flatMap(t=>t.split(/[。；;\n，,]|但是|但|而且|并且|同时/))){
  if(!sentence.trim())continue;
  if(/^\s*(?:不能|尚未|未核实|无法|未知|不可用|假设|可能|如果|若|是否|需要|须|需|待)/.test(sentence))continue;
  const missingWarning=context.warningReception?.officialWarning==='unavailable';
  const missingPlan=context.warningReception?.schoolEmergencyPlan==='unavailable';
  const reserve=context.serviceState.find(s=>s.id==='extra');
  if(missingWarning&&/(?:官方|气象台)(?:暴雨|气象)?预警(?:已经|已)(?:送达|接收|传达|发布)/.test(sentence)||
    missingPlan&&/学校(?:已经|已)?(?:具备|拥有|制定)?(?:暴雨|应急)?预案/.test(sentence)||
    reserve&&!reserve.ready&&/备用(?:签到)?(?:台|通道)(?:已经|已)(?:就绪|准备完毕|投入服务)/.test(sentence)||
    /工作人员(?:已经|已)(?:全部)?到岗|风险(?:已经|已)(?:消失|解除|归零)|队列减少(?:意味着|证明)(?:已经)?安全/.test(sentence))
   throw new AIServiceError('invalid_output','模型将未核实的预警、学校预案、岗位就绪或风险结论表述为事实，已拒绝。');
 }
}
export function validateDecisionReasoning(draft:z.infer<typeof DecisionDraftV2Schema>,context:DecisionContext,bundle:EvidenceBundle){
  const fail=(message:string):never=>{throw new AIServiceError('invalid_output',message);};
  for(const fact of draft.decisionReasoning.facts)if(contextField(context,fact.field)!==fact.value)fail('模型声明的现场数值与实际快照不一致。');
  const ids=draft.decisionOptions.map(o=>o.decisionId),comparisons=draft.decisionReasoning.comparison.map(c=>c.optionId);
  if(new Set(comparisons).size!==ids.length||comparisons.length!==ids.length||comparisons.some(id=>!ids.includes(id)))fail('方案比较未逐个覆盖有效方案。');
  const rejected=draft.decisionReasoning.rejectedAlternatives.map(a=>a.optionId);
  if(new Set(rejected).size!==rejected.length||rejected.some(id=>!ids.includes(id)||id===draft.recommendedOptionId)||draft.recommendedOptionId&&ids.some(id=>id!==draft.recommendedOptionId&&!rejected.includes(id)))fail('未选方案的取舍理由缺失或编号错误。');
  const scope=defaultKnowledgeScenario(context.totalParticipants,false,context.region);
  for(const option of draft.decisionOptions){
    if(option.executable&&(option.details.executionOrder.length!==1||option.details.executionOrder[0]!==option.actionType||!context.capabilities.some(c=>c.actionType===option.actionType)))fail('执行顺序包含引擎未支持的操作或不匹配动作。');
    const validCitations=(citationIds:string[],fields:string[])=>{
      if(!citationIds.length&&!fields.length)fail('推理未提供可追溯的证据或现场字段依据。');
      if(fields.some(field=>contextField(context,field)===undefined||contextField(context,field)==='unavailable'))fail('推理引用了不可用现场数据。');
      for(const id of citationIds){const c=draft.evidenceCitations.find(c=>c.citationId===id);if(!c||!option.evidenceIds.includes(c.sourceId))fail('方案推理引用了不属于本方案的证据。');}
    };
    for(const claim of option.details.claims){
      if(claim.kind!=='assumption')validCitations(claim.citationIds,claim.snapshotFields);
      if(claim.kind==='legal'){
        if(!claim.citationIds.length)fail('法规性判断缺少逐字证据。');
        for(const id of claim.citationIds){const c=draft.evidenceCitations.find(c=>c.citationId===id)!,e=bundle.evidence.find(e=>e.evidenceId===c.sourceId);
          if(!e||!(isDirectLegalBasis(e,scope)||isDirectLocalLegalBasis(e,scope,bundle.localEvidence??[]))||claim.text.replace(/\s/gu,'')!==c.quote.replace(/\s/gu,''))fail('法规判断必须来自适用的已核验约束性原文；扩展解释只能标为推理。');}
      }
    }
    for(const chain of option.details.chainEvents){
      validCitations(chain.citationIds,chain.snapshotFields);
      if(chain.triggerAction!==option.actionType)fail('连锁事件的触发操作与方案不一致。');
      const entities=new Set([...context.staffState.map(s=>s.id),...context.zones.map(z=>z.id),...context.checkInStations.map(s=>s.id)]);
      if(chain.affectedEntities.some(id=>!entities.has(id)))fail('连锁事件引用了现场不存在的人员、设施或区域。');
    }
  }
}
