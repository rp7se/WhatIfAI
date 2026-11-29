import type {RequestDiagnostic} from '../types/requestDiagnostic';
import { useEffect,useRef,useState } from 'react';
import type { useSimulation } from './useSimulation';
import type { DecisionAnalysis,DecisionOption,AIValidationResult,AIApplyReceipt,AIErrorBody,EvidenceItem,EvidenceBundle,AnalysisProgress,ExecutionFailureReceipt } from '../types/intelligence';
import { canonicalJSON,checkpointVersion } from '../services/decision/scenarioContext';
import { aiText } from '../i18n/intelligence';
import type { EvidenceRegion } from '../types/evidence';

export function intelligenceFailureMessage(error:unknown){
  if(error instanceof Error&&error.name==='TimeoutError')return aiText.timeout;
  if(error instanceof Error&&error.name==='AbortError')return aiText.cancelled;
  return error instanceof Error&&/[\u3400-\u9fff]/.test(error.message)?error.message:aiText.connectionError;
}

export function useDecisionIntelligence(sim:ReturnType<typeof useSimulation>,scenarioId:string,region:EvidenceRegion|null=null){
  const [requestDiagnostic,setRequestDiagnostic]=useState<RequestDiagnostic|null>(null);
  const [analysis,setAnalysis]=useState<DecisionAnalysis|null>(null),[busy,setBusy]=useState<'analyze'|'validate'|'apply'|null>(null),[error,setError]=useState(''),[approval,setApproval]=useState<{option:DecisionOption;validation:AIValidationResult}|null>(null),[receipt,setReceipt]=useState<AIApplyReceipt|null>(null);
  const generation=useRef(0),lock=useRef(false),controller=useRef<AbortController|null>(null),base=useRef<{text:string;time:number;commands:number}|null>(null);
  const [cachedEvidence,setCachedEvidence]=useState<EvidenceBundle|null>(null);
  const [evidenceArchive,setEvidenceArchive]=useState<EvidenceItem[]>([]);
  const [eventDescription,setEventDescription]=useState(''),[evidenceMode,setEvidenceMode]=useState<'local'|'native_search'>('local');
  const [progress,setProgress]=useState<AnalysisProgress|null>(null),[rejected,setRejected]=useState(false);
  const [localDemoRequested,setLocalDemoRequested]=useState(false);
  const [providerConfigured,setProviderConfigured]=useState<boolean|null>(null);
  useEffect(()=>{const abort=new AbortController();void fetch('/api/ai/status',{signal:abort.signal}).then(r=>r.ok?r.json():null).then(value=>{if(!abort.signal.aborted&&typeof value?.configured==='boolean')setProviderConfigured(value.configured);}).catch(()=>{});return()=>abort.abort();},[]);
  const [executionFailure,setExecutionFailure]=useState<ExecutionFailureReceipt|null>(null);
  const simulationId=useRef(crypto.randomUUID()),requestId=useRef<string|null>(null),poll=useRef<ReturnType<typeof setInterval>|null>(null);
  const snapshotSequence=useRef(0),lastObserved=useRef<{engine:unknown;time:number;commands:number}|null>(null);
  const stopPoll=()=>{if(poll.current)clearInterval(poll.current);poll.current=null;};
  useEffect(()=>{
    generation.current++;controller.current?.abort();lock.current=false;setBusy(null);setAnalysis(null);setApproval(null);setReceipt(null);setError('');setEvidenceArchive([]);setCachedEvidence(null);base.current=null;
    stopPoll();setProgress(null);setRejected(false);setExecutionFailure(null);simulationId.current=crypto.randomUUID();snapshotSequence.current=0;lastObserved.current=null;
    return ()=>{generation.current++;controller.current?.abort();stopPoll();};
  },[scenarioId,sim.revision,region?.code]);
  useEffect(()=>{
    const abort=new AbortController();
    const timer=setInterval(()=>{
      const engine=sim.engineRef.current!;const previous=lastObserved.current,commands=engine.commands().length;
      if(previous?.engine===engine&&previous.time===engine.time&&previous.commands===commands)return;
      if(previous&&engine.time<previous.time){simulationId.current=crypto.randomUUID();snapshotSequence.current=0;setAnalysis(null);setApproval(null);setProgress(null);}
      lastObserved.current={engine,time:engine.time,commands};const runId=simulationId.current,sequence=++snapshotSequence.current,checkpoint=engine.exportCheckpoint();
      void checkpointVersion(scenarioId,checkpoint).then(snapshotVersion=>{
        if(abort.signal.aborted||simulationId.current!==runId)return;
        return fetch('/api/ai/snapshots/observe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scenarioId,simulationId:runId,snapshotSequence:sequence,snapshotVersion,checkpoint,region}),signal:abort.signal});
      }).catch(()=>{/* No AI request; authoritative validation is repeated on explicit commands. */});
    },1000);
    return ()=>{clearInterval(timer);abort.abort();};
  },[scenarioId,sim.revision,region?.code]);
  const currentText=()=>canonicalJSON(sim.engineRef.current!.exportCheckpoint());
  const stale=!!analysis&&!!base.current&&(analysis.scenarioId!==scenarioId||base.current.time!==sim.engineRef.current!.time||base.current.commands!==sim.engineRef.current!.commands().length||analysis.eventDescription!==undefined&&analysis.eventDescription!==eventDescription||analysis.mode==='LIVE_AI'&&(analysis.evidenceBundle.origin==='local_knowledge'?'local':'native_search')!==evidenceMode);
  const capture=async()=>{
    sim.setPlaying(false);
    // Flush the final engine tick; the normal UI snapshot is throttled.
    sim.publish();
    const checkpoint=sim.engineRef.current!.exportCheckpoint(),text=canonicalJSON(checkpoint);
    return {input:{scenarioId,simulationId:simulationId.current,snapshotSequence:++snapshotSequence.current,paused:true,snapshotTimestamp:new Date().toISOString(),checkpoint,snapshotVersion:await checkpointVersion(scenarioId,checkpoint),region},text};
  };
  const post=async<T,>(path:string,body:unknown,signal:AbortSignal):Promise<T>=>{
    const r=await fetch(`/api/ai/${path}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
    const value=await r.json() as T&AIErrorBody&{requestDiagnostic?:RequestDiagnostic};
    if(value.requestDiagnostic)setRequestDiagnostic(value.requestDiagnostic);
    if(!r.ok)throw Object.assign(new Error(value.error?.message||'AI 服务请求失败，请稍后重试。'),{code:value.error?.code,executionFailure:value.executionFailure,cachedEvidence:value.error?.code==='LIVE_SEARCH_UNAVAILABLE'?value.cachedEvidence:undefined});
    return value;
  };
  const begin=(kind:'analyze'|'validate'|'apply')=>{
    if(lock.current)return null;
    lock.current=true;setBusy(kind);setError('');if(kind==='analyze')setCachedEvidence(null);
    const id=++generation.current;controller.current?.abort();controller.current=new AbortController();
    return {id,signal:AbortSignal.any([controller.current.signal,AbortSignal.timeout(135000)])};
  };
  const failed=(e:unknown,id:number)=>{
    if(id!==generation.current)return;
    if(e instanceof Error&&'cachedEvidence' in e&&e.cachedEvidence)setCachedEvidence(e.cachedEvidence as EvidenceBundle);
    if(e instanceof Error&&'executionFailure' in e&&e.executionFailure)setExecutionFailure(e.executionFailure as ExecutionFailureReceipt);
    setError(intelligenceFailureMessage(e));
  };
  const finish=(id:number)=>{if(id===generation.current){lock.current=false;setBusy(null);}};
  const analyze=async(localDemo=false)=>{
    if(!sim.started){setError(aiText.initial);return;}
    const task=begin('analyze');if(!task)return;
    setRequestDiagnostic(null);
    setLocalDemoRequested(localDemo);if(localDemo)setEvidenceMode('local');
    setApproval(null);setReceipt(null);setAnalysis(null);setExecutionFailure(null);
    setRejected(false);const id=crypto.randomUUID();requestId.current=id;setProgress({requestId:id,state:'ANALYSIS_PENDING',steps:[],analysisId:null,errorCode:null});
    const updateProgress=async()=>{try{const r=await fetch(`/api/ai/requests/${id}`,{signal:task.signal});if(r.ok){const record=await r.json() as AnalysisProgress;if(task.id===generation.current)setProgress(record);}}catch{/* Cancellation/unmount must not overwrite a newer request. */}};
    poll.current=setInterval(()=>void updateProgress(),750);
    try{
      const captured=await capture();
      const result=await post<DecisionAnalysis>('analyze-event',{...captured.input,requestId:id,requireLive:!localDemo,localDemo,eventDescription,evidenceMode:localDemo?'local':evidenceMode},task.signal);
      if(task.id!==generation.current)return;
      setAnalysis(result);base.current={text:captured.text,time:captured.input.checkpoint.frame.time,commands:sim.engineRef.current!.commands().length};
      setEvidenceArchive(previous=>[...new Map([...previous,...result.evidenceBundle.evidence].map(item=>[item.evidenceId,item])).values()]);
      if(currentText()!==captured.text){base.current.commands=-1;setError(aiText.stale);}
      await updateProgress();
    }catch(e){failed(e,task.id);await updateProgress();}finally{if(task.id===generation.current)stopPoll();finish(task.id);}
  };
  const validate=async(option:DecisionOption)=>{
    if(!analysis||!option.executable||stale||rejected||receipt||executionFailure)return;
    const task=begin('validate');if(!task)return;
    try{
      const captured=await capture();
      if(captured.input.snapshotVersion!==analysis.snapshotVersion)throw new Error(aiText.stale);
      const result=await post<AIValidationResult>(`decisions/${encodeURIComponent(option.decisionId)}/validate`,{...captured.input,contextHash:analysis.contextHash,analysisId:analysis.analysisId},task.signal);
      if(task.id!==generation.current)return;
      if(currentText()!==captured.text)throw new Error(aiText.stale);
      if(!result.ok||!result.action||!result.validationToken)throw new Error(result.reasons.join(' ')||'当前执行条件未满足。');
      setApproval({option,validation:result});
    }catch(e){failed(e,task.id);}finally{finish(task.id);}
  };
  const confirm=async(operator:string)=>{
    if(!analysis||!approval)return;
    const task=begin('apply');if(!task)return;
    try{
      const captured=await capture();
      if(captured.input.snapshotVersion!==analysis.snapshotVersion)throw new Error(aiText.stale);
      const result=await post<AIApplyReceipt>(`decisions/${encodeURIComponent(approval.option.decisionId)}/apply`,{...captured.input,contextHash:analysis.contextHash,analysisId:analysis.analysisId,validationToken:approval.validation.validationToken,confirmed:true,operator},task.signal);
      if(task.id!==generation.current)return;
      if(currentText()!==captured.text)throw new Error('请求期间世界已变化，未接收后端执行回执。请重新分析当前世界。');
      if(result.beforeVersion!==captured.input.snapshotVersion||await checkpointVersion(scenarioId,result.checkpoint)!==result.afterVersion)throw new Error('执行回执版本校验失败，未接收模拟变更。');
      if(currentText()!==captured.text)throw new Error(aiText.stale);
      sim.adoptCheckpoint(result.checkpoint);setReceipt(result);setApproval(null);
      setProgress(previous=>previous?{...previous,state:'EXECUTED'}:previous);
    }catch(e){failed(e,task.id);if(task.id===generation.current){setApproval(null);setProgress(previous=>previous?{...previous,state:e instanceof Error&&'code' in e&&e.code==='stale_snapshot'?'STALE':'EXECUTION_FAILED'}:previous);}}finally{finish(task.id);}
  };
  const cancelAnalysis=()=>{if(busy!=='analyze')return;controller.current?.abort();generation.current++;stopPoll();lock.current=false;setBusy(null);setProgress(previous=>previous?{...previous,state:'CANCELLED',steps:previous.steps.map(s=>s.status==='running'?{...s,status:'failed'}:s)}:previous);if(requestId.current)void fetch(`/api/ai/requests/${requestId.current}/cancel`,{method:'POST'}).catch(()=>{});};
  const rejectAnalysis=async()=>{if(!analysis||rejected||receipt)return;const task=begin('validate');if(!task)return;try{const captured=await capture();await post(`analyses/${analysis.analysisId}/reject`,{...captured.input,contextHash:analysis.contextHash,reason:aiText.engineering.rejectReason},task.signal);if(task.id!==generation.current)return;setRejected(true);setApproval(null);setProgress(previous=>previous?{...previous,state:'REJECTED'}:previous);}catch(e){failed(e,task.id);}finally{finish(task.id);}};
  return {requestDiagnostic,analysis,busy,error,cachedEvidence,approval,receipt,executionFailure,stale,evidenceArchive,eventDescription,setEventDescription,evidenceMode,setEvidenceMode,progress,localDemoRequested,providerConfigured,rejected,cancelAnalysis,rejectAnalysis,analyze,validate,confirm,cancelApproval:()=>{if(!lock.current)setApproval(null);}};
}
