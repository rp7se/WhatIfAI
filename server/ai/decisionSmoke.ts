import {randomUUID} from 'node:crypto';
import type {TransportDiagnostic} from './TransportDiagnostic';
import {DecisionIntelligenceService,type SnapshotInput} from './DecisionIntelligenceService';
import {OpenAINextAnthropicProvider} from './OpenAINextAnthropicProvider';
import {classifyError,type ResponseClient} from './OpenAIGateway';
import {aiConfig} from './config';
import type {LocalKnowledgeService} from './LocalKnowledgeService';
import {usageRecord,type ResponseEnvelope} from './OpenAIGateway';
import type {DecisionAnalysis} from '../../src/types/intelligence';

export async function runDecisionSmoke(input:SnapshotInput,factory?:()=>ResponseClient,options:{knowledge?:LocalKnowledgeService;onResponse?:(response:ResponseEnvelope)=>void;onAnalysis?:(analysis:DecisionAnalysis)=>void}={}){
  const began=Date.now();let received:ResponseEnvelope|null=null;
  const requestId=randomUUID(),report={status:'BLOCKED',REAL_API_VALIDATION:factory?'MOCK':'PENDING',realAPI:false,logicalCalls:0,webSearchCalls:0,
    MODEL_REQUEST_SUCCEEDED:false,MODEL_RESPONSE_COMPLETE:false,STRUCTURED_OUTPUT_VALID:false,EVIDENCE_VALIDATED:false,OPTIONS_VALIDATED:false,RECOMMENDATION_VALIDATED:false,EXECUTION_READINESS:'NOT_READY',
    approved:false,executed:false,provider:'openai-next-anthropic',model:'claude-sonnet-5-5',evidenceSourceIds:[] as string[],excludedEvidence:[] as {sourceId:string;status:string}[],code:null as string|null};
  let transportDiagnostic:TransportDiagnostic|null=null;
  let upstreamStatus:number|null=null,upstreamErrorType:string|null=null,failureMessage:string|null=null;
  const service=new DecisionIntelligenceService(()=>{
    const transport=factory?factory():new OpenAINextAnthropicProvider(aiConfig(),undefined,0,{},0);
    return {create:async(params,options)=>{
      if(params.tools?.length)throw new Error('Search tools forbidden');
      if(report.logicalCalls>=1)throw new Error('Single-call smoke budget exhausted');
      report.logicalCalls++;report.realAPI=!factory;
      try{const response=await transport.create(params,options);received=response;transportDiagnostic=response.transportDiagnostic??null;report.MODEL_REQUEST_SUCCEEDED=true;report.MODEL_RESPONSE_COMPLETE=response.status==='completed';return response;}
      catch(error){const e=error as {status?:number;error?:{type?:string};transportDiagnostic?:TransportDiagnostic};transportDiagnostic=e.transportDiagnostic??null;upstreamStatus=typeof e.status==='number'?e.status:null;upstreamErrorType=typeof e.error?.type==='string'?e.error.type:null;throw error;}
    }};
  },{localKnowledge:options.knowledge});
  try{
    const a=await service.analyze({...input,requestId,simulationId:input.simulationId??randomUUID(),snapshotSequence:input.snapshotSequence??1,requireLive:true,evidenceMode:'local'});
    report.STRUCTURED_OUTPUT_VALID=true;report.EVIDENCE_VALIDATED=a.evidenceBundle.status==='ready'&&!!a.localReasoning?.evidenceCitations.length&&!!a.evidenceBundle.localEvidence?.length;
    report.OPTIONS_VALIDATED=a.decisionOptions.filter(o=>o.executable&&o.validation.ok).length>=2;
    report.RECOMMENDATION_VALIDATED=!!a.recommendedOptionId&&a.decisionOptions.some(o=>o.decisionId===a.recommendedOptionId&&o.executable);
    report.EXECUTION_READINESS=report.OPTIONS_VALIDATED&&report.EVIDENCE_VALIDATED&&report.RECOMMENDATION_VALIDATED?'READY_FOR_HUMAN_REVIEW':'NOT_READY';
    report.evidenceSourceIds=a.evidenceBundle.localEvidence?.map(h=>h.sourceId)??[];report.excludedEvidence=a.evidenceBundle.admission?.filter(r=>r.status!=='VERIFIED').map(r=>({sourceId:r.sourceId,status:r.status}))??[];
    report.status=report.MODEL_REQUEST_SUCCEEDED&&report.MODEL_RESPONSE_COMPLETE&&report.STRUCTURED_OUTPUT_VALID&&report.EVIDENCE_VALIDATED&&report.OPTIONS_VALIDATED&&report.RECOMMENDATION_VALIDATED?'PASS':'PARTIAL';
    options.onAnalysis?.(a);
  }catch(error){const failure=classifyError(error);report.code=failure.code;failureMessage=failure.message;report.STRUCTURED_OUTPUT_VALID=service.progress(requestId)?.steps.some(s=>s.step==='options'&&s.status==='completed')??false;report.status=report.MODEL_REQUEST_SUCCEEDED?'PARTIAL':'BLOCKED';}
  if(received)options.onResponse?.(received);
  report.REAL_API_VALIDATION=factory?'MOCK':report.realAPI?report.status:'PENDING';
  const failure=service.progress(requestId)?.errorCode;
  return {...report,transportDiagnostic,actualUsage:received?usageRecord([received],began):null,durationMs:Date.now()-began,upstreamStatus,upstreamErrorType,failureCode:failure??report.code,failureMessage};
}
