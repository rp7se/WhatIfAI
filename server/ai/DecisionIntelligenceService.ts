import { createHash,randomUUID } from 'node:crypto';
import { SimulationEngine } from '../../src/simulation/engine/SimulationEngine';
import type { EngineCheckpoint } from '../../src/types/world';
import { canonicalJSON,checkpointVersion,scenarioContext } from '../../src/services/decision/scenarioContext';
import type { AIValidationResult,DecisionAnalysis,AnalysisProgress,DecisionLifecycle,DecisionOption } from '../../src/types/intelligence';
import { EvidenceCache } from './EvidenceCache';
import { EvidenceResearchService } from './EvidenceResearchService';
import { DecisionSynthesisService } from './DecisionSynthesisService';
import { DecisionValidator } from './DecisionValidator';
import { SimulationCommandAdapter } from './SimulationCommandAdapter';
import { localDecisionAnalysis } from './localDemo';
import {attachLocalDemoEvidence} from './LocalDemoEvidence';
import { AIServiceError,usageRecord,type ResponseClient,type ResponseEnvelope } from './OpenAIGateway';
import { productionGPTClient, resolveGPTApiBaseURL } from './OpenAICompatibleProvider';
import { gptConfig } from './config';
import type { EvidenceRegion } from '../../src/types/evidence';
import { LocalKnowledgeService } from './LocalKnowledgeService';
import {buildDecisionContext,type CaptureMetadata} from './DecisionContext';
import {DecisionLifecycleStore} from './DecisionLifecycle';

export type SnapshotInput={scenarioId:string;snapshotVersion:string;checkpoint:EngineCheckpoint;region?:EvidenceRegion|null;eventDescription?:string;evidenceMode?:'local'|'native_search';requestId?:string;contextHash?:string;requireLive?:boolean}&CaptureMetadata;
const actionHash=(option:DecisionOption)=>createHash('sha256').update(canonicalJSON(option)).digest('hex');
export class DecisionIntelligenceService{
  private research:EvidenceResearchService;
  private synthesis=new DecisionSynthesisService();
  private cache=new EvidenceCache<DecisionAnalysis>(120000);
  private analyses=new EvidenceCache<DecisionAnalysis>(900000);
  private analysisRegions=new EvidenceCache<string>(900000);
  private analysisKnowledgeVersions=new EvidenceCache<string>(900000);
  private approvals=new EvidenceCache<{analysisId:string;decisionId:string;version:string;contextHash:string|null;actionHash:string}>(120000);
  private pendingApproval=new EvidenceCache<string>(120000);
  private lifecycle=new DecisionLifecycleStore();
  private analysisRequests=new EvidenceCache<string[]>(900000);
  private jobs=new Map<string,{controller:AbortController;requests:Set<string>}>();
  private runSnapshots=new EvidenceCache<{version:string;sequence:number;time:number;commands:number}>(3600000,100);
  private observedFrames=new EvidenceCache<{version:string;time:number;commands:number}>(5000,16);
  private usedAnalyses=new EvidenceCache<boolean>(900000);
  private inFlight=new Map<string,Promise<DecisionAnalysis>>();
  readonly usageLog:DecisionAnalysis['usage'][]=[];
  readonly localKnowledge:LocalKnowledgeService;
  constructor(private clientFactory:()=>ResponseClient=productionGPTClient,private options:{evidenceMode?:'local'|'native_search';localKnowledge?:LocalKnowledgeService;timeoutMs?:number;commandAdapter?:Pick<SimulationCommandAdapter,'apply'>}={}){
    this.localKnowledge=options.localKnowledge??new LocalKnowledgeService();this.research=new EvidenceResearchService(this.localKnowledge);
  }
  async world(input:SnapshotInput){
    let engine:SimulationEngine;
    try{engine=SimulationEngine.fromCheckpoint(input.checkpoint);}catch{throw new AIServiceError('invalid_context','世界快照无效或不一致，请重置或重新读取场景。',400);}
    const version=await checkpointVersion(input.scenarioId,input.checkpoint);
    if(version!==input.snapshotVersion)throw new AIServiceError('stale_snapshot','快照版本不一致，必须重新读取当前场景并分析。',409);
    if(canonicalJSON(engine.worldState())!==canonicalJSON(input.checkpoint.world))throw new AIServiceError('invalid_context','快照中的世界数据与原引擎重建结果不一致。',400);
    if(engine.halted||engine.complete)throw new AIServiceError('invalid_context','当前演练已停止或完成，不能继续优化。高风险事件须遵循当地官方应急预案，由合格安全负责人审核。',409);
    return {engine,context:scenarioContext(engine,input.scenarioId,version,input.region??null,input.eventDescription??'')};
  }
  progress(requestId:string){return this.lifecycle.get(requestId);}
  private recordSnapshot(input:SnapshotInput,engine:SimulationEngine){
    this.recordSnapshotState(input,engine.time,engine.commands().length);
  }
  private recordSnapshotState(input:SnapshotInput,time:number,commands:number){
    if(!input.simulationId||input.snapshotSequence===undefined)return;
    if(!Number.isInteger(input.snapshotSequence)||input.snapshotSequence<1)throw new AIServiceError('invalid_context','快照序号无效。',400);
    const previous=this.runSnapshots.get(input.simulationId);
    if(previous&&(input.snapshotSequence<=previous.sequence||time<previous.time||commands<previous.commands)){
      if(previous.version!==input.snapshotVersion)throw new AIServiceError('stale_snapshot','服务端已观察到更新的演练状态，拒绝旧快照重放。',409);return;
    }
    this.runSnapshots.set(input.simulationId,{version:input.snapshotVersion,sequence:input.snapshotSequence,time,commands});
  }
  private currentSnapshot(input:SnapshotInput){
    const latest=input.simulationId?this.runSnapshots.get(input.simulationId):undefined;
    if(latest&&latest.version!==input.snapshotVersion)throw new AIServiceError('stale_snapshot','当前演练已有更新快照，旧分析或审批不能执行。',409);
  }
  async observe(input:SnapshotInput){
    // Hash the complete payload every time, never trust a caller's version key.
    // Only immutable validation metadata is reused; no mutable engine is cached.
    const fingerprint=createHash('sha256').update(canonicalJSON({scenarioId:input.scenarioId,checkpoint:input.checkpoint})).digest('hex');
    let frame=this.observedFrames.get(fingerprint);
    if(!frame||frame.version!==input.snapshotVersion){
      const {engine}=await this.world(input);frame={version:input.snapshotVersion,time:engine.time,commands:engine.commands().length};
      this.observedFrames.set(fingerprint,frame);
    }
    this.recordSnapshotState(input,frame.time,frame.commands);
    return {snapshotVersion:input.snapshotVersion,status:'OBSERVED' as const};
  }
  cancel(requestId:string){
    const record=this.lifecycle.get(requestId);if(!record)return;
    if(!['ANALYSIS_PENDING','ANALYSIS_RUNNING'].includes(record.state))return;
    for(const step of record.steps.filter(s=>s.status==='running'))this.lifecycle.step(requestId,step.step,'failed');
    this.lifecycle.move(requestId,'CANCELLED');
    for(const job of this.jobs.values())if(job.requests.delete(requestId)&&!job.requests.size)job.controller.abort();
  }
  private moveAnalysis(analysisId:string,state:DecisionLifecycle){for(const id of this.analysisRequests.get(analysisId)??[]){const record=this.lifecycle.get(id);if(record&&record.state!=='CANCELLED'&&(state!=='STALE'||['READY_FOR_REVIEW','APPROVED'].includes(record.state)))this.lifecycle.move(id,state);}}
  async analyze(input:SnapshotInput,objective='兼顾签到效率、入口通行及人员岗位覆盖',localDemo=false){
    const requestId=input.requestId??randomUUID();this.lifecycle.create(requestId);this.lifecycle.move(requestId,'ANALYSIS_RUNNING');
    try{return await this.runAnalyze({...input,requestId},objective,localDemo);}
    catch(error){const code=error instanceof AIServiceError?error.code:'provider_error';const record=this.lifecycle.get(requestId);if(record?.state!=='CANCELLED'){for(const s of record?.steps.filter(s=>s.status==='running')??[])this.lifecycle.step(requestId,s.step,'failed');this.lifecycle.move(requestId,code==='stale_snapshot'?'STALE':'VALIDATION_FAILED',undefined,code);}throw error;}
  }
  private async runAnalyze(input:SnapshotInput&{requestId:string},objective:string,localDemo:boolean){
    this.lifecycle.step(input.requestId,'snapshot','running');
    const {engine,context:baseContext}=await this.world(input);
    this.recordSnapshot(input,engine);
    this.lifecycle.step(input.requestId,'snapshot','completed');this.lifecycle.step(input.requestId,'event','running');
    const config=gptConfig(),live=!!config.apiKey&&!localDemo;
    if(input.requireLive&&!config.apiKey&&!localDemo)throw new AIServiceError('missing_key','未配置模型服务端密钥；不会用本地预设建议冒充真实 AI 分析。',503);
    const mode=input.evidenceMode??this.options.evidenceMode??'local',corpus=mode==='local'?await this.localKnowledge.load():undefined;
    const context=buildDecisionContext(engine,baseContext,corpus?.inventory.revision??(live?'native_search':'local_demo'),input);
    if(!context.currentEvent)throw new AIServiceError('invalid_context','请先开始演练并等待实际事件发生，再分析当前事件。',409);
    this.lifecycle.step(input.requestId,'event','completed');
    if(this.lifecycle.get(input.requestId)?.state==='CANCELLED')throw new AIServiceError('cancelled','分析请求已取消。',499);
    const namespace=createHash('sha256').update(JSON.stringify([config.apiKey,config.provider,resolveGPTApiBaseURL(),config.model,live])).digest('hex');
    const key=`${namespace}:${mode}:${corpus?.inventory.revision??''}:${context.simulationId}:${context.scenarioId}:${context.snapshotVersion}:${canonicalJSON(context.region)}:${objective}:${context.userEventDescription}`;
    const complete=(result:DecisionAnalysis)=>{
      if(this.lifecycle.get(input.requestId)?.state==='CANCELLED')throw new AIServiceError('cancelled','分析请求已取消，未接收结果。',499);
      this.lifecycle.move(input.requestId,'ANALYSIS_COMPLETED',result.analysisId);
      const state=result.status==='insufficient_evidence'?'INSUFFICIENT_EVIDENCE':result.decisionOptions.some(o=>o.executable)?'READY_FOR_REVIEW':'VALIDATION_FAILED';
      this.lifecycle.move(input.requestId,state);this.lifecycle.step(input.requestId,'review',state==='READY_FOR_REVIEW'?'completed':'failed');
      this.analysisRequests.set(result.analysisId,[...new Set([...(this.analysisRequests.get(result.analysisId)??[]),input.requestId])]);
      return result;
    };
    const cached=this.cache.get(key);
    if(cached&&!this.usedAnalyses.get(cached.analysisId)){cached.usage={...cached.usage,cached:true,inputTokens:0,outputTokens:0,totalTokens:0,webSearchCalls:0,durationMs:0};if(cached.mode==='LIVE_AI')cached.evidenceBundle.cacheStatus='cached';return complete(cached);}
    const pending=this.inFlight.get(key);if(pending){const job=this.jobs.get(key),first=job?.requests.values().next().value;for(const s of first?this.lifecycle.get(first)?.steps??[]:[])this.lifecycle.step(input.requestId,s.step,s.status);job?.requests.add(input.requestId);const result=await pending;return complete(structuredClone(result));}
    if(this.inFlight.size>=2)throw new AIServiceError('rate_limit','当前模型分析任务已达本机并发上限，请稍后重试。',429,true);
    const job={controller:new AbortController(),requests:new Set([input.requestId])};this.jobs.set(key,job);
    const step=(name:AnalysisProgress['steps'][number]['step'],status:AnalysisProgress['steps'][number]['status'])=>{for(const id of job.requests)this.lifecycle.step(id,name,status);};
    const task=(async()=>{
      const began=Date.now();let result:DecisionAnalysis;
      if(!live){
        result=localDecisionAnalysis(engine,context);
        if(corpus){
          step('retrieval','running');
          const {bundle}=await this.research.researchLocal(context,context.userEventDescription,corpus);
          step('retrieval','completed');step('evidence','completed');step('options','running');
          result=attachLocalDemoEvidence(result,context,bundle,corpus,engine,!!input.simulationId);
          step('options','completed');step('validation','completed');
          if((await this.localKnowledge.load()).inventory.revision!==corpus.inventory.revision)throw new AIServiceError('stale_snapshot','本地证据版本已变化，请重新检索并分析。',409);
          this.currentSnapshot(input);
        }
      }
      else {
        const received:ResponseEnvelope[]=[];
        try{
          const transport=this.clientFactory(),signal=AbortSignal.any([AbortSignal.timeout(Math.max(10,Math.min(120000,this.options.timeoutMs??120000))),job.controller.signal]);
          const client:ResponseClient={create:async(params,options)=>{
            const response=await new Promise<ResponseEnvelope>((resolve,reject)=>{
              const aborted=()=>reject(new AIServiceError(job.controller.signal.aborted?'cancelled':'timeout',job.controller.signal.aborted?'分析请求已取消。':'模型请求超时，未应用任何操作。',job.controller.signal.aborted?499:504));
              if(signal.aborted){aborted();return;}signal.addEventListener('abort',aborted,{once:true});
              Promise.resolve().then(()=>transport.create(params,options)).then(resolve,reject).finally(()=>signal.removeEventListener('abort',aborted));
            });received.push(response);return response;
          }};
          step('retrieval','running');
          const {bundle,response}=mode==='local'?await this.research.researchLocal(context,context.userEventDescription,corpus):await this.research.research(context,client,namespace,signal);
          step('retrieval','completed');step('evidence','completed');
          if(JSON.stringify({context,bundle,objective}).length>90000)throw new AIServiceError('invalid_context','决策上下文过大，请缩小事件描述或证据范围。',400);
          signal.throwIfAborted();step('claude','running');
          result=await this.synthesis.synthesize(context,bundle,engine,objective,client,signal,began,response,corpus,step);
          signal.throwIfAborted();
          result.eventDescription=context.userEventDescription;
          if(corpus&&(await this.localKnowledge.load()).inventory.revision!==corpus.inventory.revision)throw new AIServiceError('stale_snapshot','分析期间知识库正文已变化，请重新检索并分析。',409);
          this.currentSnapshot(input);
        }catch(error){
          if(error instanceof AIServiceError){const usage=usageRecord(received,began),last=received.at(-1),steps=this.lifecycle.get(input.requestId)?.steps??[];
            error.requestDiagnostic={errorType:error.code,schemaErrorPaths:error.schemaIssues?.map(i=>`${i.path} (${i.code})`).join('; '),status:'failed',provider:config.provider,model:usage.model,httpStatus:last?.transportDiagnostic?.httpStatus??error.transportDiagnostic?.httpStatus??null,durationMs:usage.durationMs,inputTokens:usage.inputTokens,outputTokens:usage.outputTokens,totalTokens:usage.totalTokens,responseId:usage.responseIds.at(-1)??null,schema:steps.some(s=>s.step==='options'&&s.status==='completed')?'PASS':received.length?'FAIL':'NOT_REACHED',evidence:'NOT_CONFIRMED',decision:'NOT_CONFIRMED'};
          }
          this.usageLog.push({...usageRecord(received,began),outcome:'failed'});if(this.usageLog.length>100)this.usageLog.shift();throw error;}
      }
      this.analyses.set(result.analysisId,result);this.analysisRegions.set(result.analysisId,canonicalJSON(input.region??null));this.cache.set(key,result);
      if(result.evidenceBundle.origin==='local_knowledge')this.analysisKnowledgeVersions.set(result.analysisId,result.evidenceBundle.knowledgeInventory!.revision);
      this.usageLog.push(result.usage);if(this.usageLog.length>100)this.usageLog.shift();
      return result;
    })();
    this.inFlight.set(key,task);
    try{return complete(await task);}finally{this.inFlight.delete(key);this.jobs.delete(key);}
  }
  private async checkKnowledge(analysisId:string){
    const expected=this.analysisKnowledgeVersions.get(analysisId);
    if(expected&&(await this.localKnowledge.load()).inventory.revision!==expected){this.moveAnalysis(analysisId,'STALE');throw new AIServiceError('stale_snapshot','本地证据版本已变化，旧分析和审批不可继续使用。',409);}
  }
  private option(analysisId:string,decisionId:string){
    const analysis=this.analyses.get(analysisId);
    if(!analysis)throw new AIServiceError('not_found','分析不存在或已过期，请重新分析。',404);
    if(this.usedAnalyses.get(analysisId))throw new AIServiceError('stale_snapshot','该分析已经执行过方案，请读取新状态并重新分析。',409);
    const option=analysis.decisionOptions.find(o=>o.decisionId===decisionId);
    if(!option)throw new AIServiceError('unsupported_action','该方案不属于当前分析，不能执行。',409);
    return {analysis,option};
  }
  private checkBinding(input:SnapshotInput,analysis:DecisionAnalysis){
    try{this.currentSnapshot(input);}catch(error){this.moveAnalysis(analysis.analysisId,'STALE');throw error;}
    if(analysis.schemaVersion===2&&(input.contextHash!==analysis.contextHash||input.simulationId!==analysis.context?.simulationId)){this.moveAnalysis(analysis.analysisId,'STALE');throw new AIServiceError('stale_snapshot','决策上下文或演练实例已变化，必须重新分析。',409);}
    if(input.eventDescription!==undefined&&input.eventDescription!==analysis.eventDescription)throw new AIServiceError('stale_snapshot','管理者事件描述已变化，旧方案不能执行。',409);
  }
  async validate(input:SnapshotInput,analysisId:string,decisionId:string):Promise<AIValidationResult>{
    await this.checkKnowledge(analysisId);
    const {engine}=await this.world(input),{analysis,option}=this.option(analysisId,decisionId);
    this.checkBinding(input,analysis);
    if(this.analysisRegions.get(analysisId)!==canonicalJSON(input.region??null))throw new AIServiceError('stale_snapshot','活动所在地已变化，必须重新分析资料适用性。',409);
    if(analysis.scenarioId!==input.scenarioId||analysis.snapshotVersion!==input.snapshotVersion){this.moveAnalysis(analysisId,'STALE');throw new AIServiceError('stale_snapshot','场景状态已变化，旧方案不能直接应用，请重新分析。',409);}
    const validation=new DecisionValidator().validate(engine,option);
    if(!validation.ok)return {...validation,validationToken:null,snapshotVersion:input.snapshotVersion,action:null};
    const prior=this.pendingApproval.get(analysisId),priorApproval=prior?this.approvals.get(prior):null;
    const validationToken=priorApproval?.decisionId===decisionId?prior!:randomUUID();if(prior&&prior!==validationToken)this.approvals.delete(prior);
    if(!priorApproval||priorApproval.decisionId!==decisionId)this.approvals.set(validationToken,{analysisId,decisionId,version:input.snapshotVersion,contextHash:analysis.contextHash??null,actionHash:actionHash(option)});this.pendingApproval.set(analysisId,validationToken);
    return {...validation,validationToken,snapshotVersion:input.snapshotVersion,
      ...(analysis.contextHash?{contextHash:analysis.contextHash,actionHash:actionHash(option)}:{}),
      action:{actionId:validationToken,actionType:option.actionType as 'add-lane'|'stagger'|'reassign'|'reorder',description:option.title,reasoning:option.rationale,prerequisites:validation.checks,effects:option.expectedEffects,assumptions:option.prerequisites,risks:option.risks,evidenceReferences:option.evidenceIds,requiresApproval:true,status:'awaiting-approval',requestedAt:engine.time,appliedAt:null,operator:null,rejectionReason:null}};
  }
  async apply(input:SnapshotInput,analysisId:string,decisionId:string,token:string,confirmed:boolean,operator:string){
    if(!confirmed||!operator.trim())throw new AIServiceError('confirmation_required','尚未明确确认，不会执行任何模拟命令。',409);
    await this.checkKnowledge(analysisId);
    const approval=this.approvals.get(token);
    if(!approval||approval.analysisId!==analysisId||approval.decisionId!==decisionId||approval.version!==input.snapshotVersion)throw new AIServiceError('expired_approval','审批凭证不存在、已过期或不适用于当前方案与快照。',409);
    const {engine}=await this.world(input),{analysis,option}=this.option(analysisId,decisionId);
    this.checkBinding(input,analysis);
    if(approval.contextHash!==(analysis.contextHash??null)||approval.actionHash!==actionHash(option))throw new AIServiceError('expired_approval','审批绑定的上下文或动作内容已变化。',409);
    if(this.analysisRegions.get(analysisId)!==canonicalJSON(input.region??null))throw new AIServiceError('stale_snapshot','活动所在地已变化，不能应用旧地区方案。',409);
    if(analysis.scenarioId!==input.scenarioId||analysis.snapshotVersion!==input.snapshotVersion)throw new AIServiceError('stale_snapshot','场景状态已变化，拒绝执行旧方案。',409);
    // Consume synchronously before awaiting a command receipt, preventing replay/races.
    this.approvals.delete(token);this.pendingApproval.delete(analysisId);this.usedAnalyses.set(analysisId,true);this.moveAnalysis(analysisId,'APPROVED');this.moveAnalysis(analysisId,'EXECUTING');
    let reportedOutcome:'partial'|'failed'|'unavailable'='unavailable';
    try{
      const result=await (this.options.commandAdapter??new SimulationCommandAdapter()).apply(engine,analysis,option,operator,confirmed);
      if(result.outcome==='partial'||result.outcome==='failed')reportedOutcome=result.outcome;
      if(reportedOutcome!=='unavailable'||!result.checkpoint||result.beforeVersion!==analysis.snapshotVersion||result.afterVersion!==await checkpointVersion(analysis.scenarioId,result.checkpoint)||result.action?.status!=='applied')throw new AIServiceError('execution_failed',reportedOutcome==='partial'?'引擎报告部分成功，但当前操作要求完整成功；未接收任何模拟变更。':'引擎回执结构、结果或执行版本无效，未接收模拟变更。',502);
      this.moveAnalysis(analysisId,'EXECUTED');this.cache.clear();return result;
    }catch(error){
      this.moveAnalysis(analysisId,'EXECUTION_FAILED');this.cache.clear();
      const failure=error instanceof AIServiceError?error:new AIServiceError('execution_failed','模拟执行中断或回执异常，请重新读取现场；不会重放该审批。',502);
      failure.executionFailure={analysisId,decisionId,actionType:option.actionType,beforeVersion:input.snapshotVersion,simulationTime:input.checkpoint.world.simulationTime,accepted:false,reportedOutcome,beforeMetrics:structuredClone(input.checkpoint.world.metrics),afterMetrics:null,successfulActions:null,failedActions:[{actionType:option.actionType,code:failure.code,message:failure.message}]};
      throw failure;
    }
  }
  async reject(input:SnapshotInput,analysisId:string,reason:string){
    const analysis=this.analyses.get(analysisId);if(!analysis)throw new AIServiceError('not_found','分析已过期。',404);
    if(this.usedAnalyses.get(analysisId))throw new AIServiceError('expired_approval','该分析已被处理，不能重复拒绝或审批。',409);
    this.checkBinding(input,analysis);const token=this.pendingApproval.get(analysisId);if(token)this.approvals.delete(token);this.pendingApproval.delete(analysisId);
    this.usedAnalyses.set(analysisId,true);this.cache.clear();this.moveAnalysis(analysisId,'REJECTED');
    return {analysisId,status:'REJECTED' as const,reason:reason.trim()||'管理者拒绝此分析，未执行模拟操作。'};
  }
}
