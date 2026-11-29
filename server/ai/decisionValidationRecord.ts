import {readFile,stat} from 'node:fs/promises';
import {DecisionIntelligenceService,type SnapshotInput} from './DecisionIntelligenceService';
import {currentKnowledge} from './currentKnowledge';
import {EvidenceResearchService} from './EvidenceResearchService';
import {buildDecisionContext} from './DecisionContext';
import {DecisionSynthesisService} from './DecisionSynthesisService';
import {classifyError} from './OpenAIGateway';
import type {DecisionAnalysis,UsageRecord} from '../../src/types/intelligence';
import type {LocalKnowledgeService} from './LocalKnowledgeService';

export type DecisionValidationRecord={available:boolean;realAPI:boolean;status:string;readOnly:true;model:string|null;usage:UsageRecord|null;durationMs:number|null;failureMessage:string|null;analysis:DecisionAnalysis|null;revalidated:boolean};
// Fixed local readback, not an AI endpoint. Never registers an analysis in the
// approval service, issues a token, or adopts a simulation checkpoint.
export async function readDecisionValidationRecord(file='artifacts/phase2-4-final/real-ai-result.json',snapshotFile='artifacts/phase2-4-2/smoke-snapshot.json',knowledge:LocalKnowledgeService=currentKnowledge()):Promise<DecisionValidationRecord>{
  const empty:DecisionValidationRecord={available:false,realAPI:false,status:'NOT_TESTED',readOnly:true,model:null,usage:null,durationMs:null,failureMessage:null,analysis:null,revalidated:false};
  let observed=empty;
  try{
    if((await stat(file)).size>2*1024*1024)throw new Error('oversize');
    const record=JSON.parse(await readFile(file,'utf8'));
    const result={...empty,available:true,realAPI:record.realAPI===true,status:String(record.status),model:record.actualUsage?.model??null,usage:record.actualUsage??null,durationMs:typeof record.durationMs==='number'?record.durationMs:null,failureMessage:typeof record.failureMessage==='string'?record.failureMessage:null};
    observed=result;
    if(record.realAPI!==true||record.status!=='PASS'||record.REAL_API_VALIDATION!=='PASS')return {...result,failureMessage:result.failureMessage??'本次真实决策没有通过严格验证；未替换为预设结果。'};
    if(record.provider!=='openai-next-anthropic'||record.actualUsage?.model!=='claude-sonnet-5-5'||record.logicalCalls!==1||record.approved!==false||record.executed!==false||typeof record.normalizedResponseText!=='string'||!record.analysis)throw new Error('record-contract');
    const input=JSON.parse(await readFile(snapshotFile,'utf8')) as SnapshotInput;
    const service=new DecisionIntelligenceService(undefined,{localKnowledge:knowledge}),{engine,context:base}=await service.world(input),corpus=await knowledge.load();
    const context=buildDecisionContext(engine,base,corpus.inventory.revision,input),{bundle}=await new EvidenceResearchService(knowledge).researchLocal(context,input.eventDescription??'',corpus);
    // Replay only the already stored visible response through the original
    // validators; this transport has no network implementation or model calls.
    const verified=await new DecisionSynthesisService().synthesize(context,bundle,engine,'只读复核既有真实响应',{create:async()=>({model:record.actualUsage.model,status:'completed',output:[{type:'message',content:[{type:'output_text',text:record.normalizedResponseText}]}]})},new AbortController().signal,Date.now(),null,corpus);
    if(verified.snapshotVersion!==record.analysis.snapshotVersion||verified.contextHash!==record.analysis.contextHash)throw new Error('binding');
    // Display the newly validated content, retaining only the original call's
    // identity/time/usage. Stored analysis text cannot bypass re-validation.
    return {...result,analysis:{...verified,analysisId:record.analysis.analysisId,generatedAt:record.analysis.generatedAt,usage:record.actualUsage,eventDescription:input.eventDescription},revalidated:true};
  }catch(error){
    if((error as {code?:string}).code==='ENOENT')return empty;
    return {...observed,available:true,status:'VALIDATION_FAILED',analysis:null,revalidated:false,failureMessage:error instanceof Error&&'code' in error?classifyError(error).message:'联调记录、快照绑定或当前资料版本未通过重新核验；记录只读，不能审批执行。'};
  }
}
