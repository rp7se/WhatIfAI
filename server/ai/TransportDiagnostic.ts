import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID} from 'node:crypto';

// An allowlisted projection only. Never retain a request body, headers, error
// message/cause, response text, credentials or SDK debug logs.
export type TransportDiagnostic={correlationId:string;durationMs:number;fetchAttempts:number;httpStatus:number|null;providerRequestId:string;responseId:string;phase:'created'|'fetch_started'|'headers_received'|'body_parsed'|'failed';callerAborted:boolean;abortKind:'USER'|'DEADLINE'|'UNSPECIFIED'|null;networkAbortObserved:boolean;networkFailureKind:'CONNECT_TIMEOUT'|'FETCH_ABORT'|'FETCH_FAILURE'|null;phaseAtFailure:string|null;failureKind:'HTTP_ERROR'|'SDK_TIMEOUT'|'SIGNAL_TIMEOUT'|'CALLER_ABORT'|'CONNECTION_ERROR'|'INVALID_RESPONSE'|null;usage:'KNOWN'|'UNKNOWN';billing:'UNKNOWN';upstreamCompletion:'UNKNOWN'};
const active=new AsyncLocalStorage<{diagnostic:TransportDiagnostic;cleanup:(()=>void)[]}>();
const abortKind=(signal:AbortSignal):TransportDiagnostic['abortKind']=>!signal.aborted?null:signal.reason?.name==='TimeoutError'?'DEADLINE':signal.reason?.name==='AbortError'?'USER':'UNSPECIFIED';
export const safeRequestId=(value:unknown,secrets:string[]=[])=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value)&&!/^sk-/i.test(value)&&!secrets.some(secret=>secret&&value.includes(secret))?value:'NOT_AVAILABLE';
// Project again at the HTTP boundary: diagnostic extensions on a foreign error
// must never turn into an arbitrary-object logging or response channel.
export function publicTransportDiagnostic(d:TransportDiagnostic):TransportDiagnostic{
 const choice=<T extends string>(v:unknown,values:readonly T[]):T|null=>values.includes(v as T)?v as T:null;
 const number=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:0;
 return {correlationId:safeRequestId(d.correlationId),durationMs:number(d.durationMs),fetchAttempts:Math.floor(number(d.fetchAttempts)),httpStatus:typeof d.httpStatus==='number'&&Number.isInteger(d.httpStatus)&&d.httpStatus>=100&&d.httpStatus<=599?d.httpStatus:null,
  providerRequestId:safeRequestId(d.providerRequestId),responseId:safeRequestId(d.responseId),phase:choice(d.phase,['created','fetch_started','headers_received','body_parsed','failed'] as const)??'failed',phaseAtFailure:choice(d.phaseAtFailure,['created','fetch_started','headers_received','body_parsed','failed'] as const),
  callerAborted:d.callerAborted===true,networkAbortObserved:d.networkAbortObserved===true,abortKind:choice(d.abortKind,['USER','DEADLINE','UNSPECIFIED'] as const),networkFailureKind:choice(d.networkFailureKind,['CONNECT_TIMEOUT','FETCH_ABORT','FETCH_FAILURE'] as const),failureKind:choice(d.failureKind,['HTTP_ERROR','SDK_TIMEOUT','SIGNAL_TIMEOUT','CALLER_ABORT','CONNECTION_ERROR','INVALID_RESPONSE'] as const),usage:d.usage==='KNOWN'?'KNOWN':'UNKNOWN',billing:'UNKNOWN',upstreamCompletion:'UNKNOWN'};
}
export function observedFetch(fetcher:typeof fetch,secrets:string[]=[]):typeof fetch{
  return async(input,init)=>{
    const scope=active.getStore(),d=scope?.diagnostic;
    if(d){d.fetchAttempts++;d.phase='fetch_started';}
    const onAbort=()=>{if(d)d.networkAbortObserved=true;};
    if(init?.signal?.aborted)onAbort();
    init?.signal?.addEventListener('abort',onAbort,{once:true});
    const cleanup=()=>init?.signal?.removeEventListener('abort',onAbort);
    scope?.cleanup.push(cleanup);
    try{
      const response=await fetcher(input,init);
      if(d){d.httpStatus=response.status;d.providerRequestId=safeRequestId(response.headers.get('request-id')??response.headers.get('x-request-id'),secrets);d.phase='headers_received';}
      return response;
    }catch(error){
      const e=error as {name?:string;cause?:{code?:string}};
      if(d)d.networkFailureKind=e?.cause?.code==='UND_ERR_CONNECT_TIMEOUT'?'CONNECT_TIMEOUT':e?.name==='AbortError'?'FETCH_ABORT':'FETCH_FAILURE';
      throw error;
    }finally{if(!scope)cleanup();}
  };
}
export async function traceTransport<T extends {id?:string;usage?:unknown;transportDiagnostic?:TransportDiagnostic}>(signal:AbortSignal,operation:()=>Promise<T>,secrets:string[]=[]):Promise<T&{transportDiagnostic:TransportDiagnostic}>{
  const began=Date.now(),d:TransportDiagnostic={correlationId:randomUUID(),durationMs:0,fetchAttempts:0,httpStatus:null,providerRequestId:'NOT_AVAILABLE',responseId:'NOT_AVAILABLE',phase:'created',callerAborted:signal.aborted,abortKind:abortKind(signal),networkAbortObserved:false,networkFailureKind:null,phaseAtFailure:null,failureKind:null,usage:'UNKNOWN',billing:'UNKNOWN',upstreamCompletion:'UNKNOWN'};
  const onAbort=()=>{d.callerAborted=true;d.abortKind=abortKind(signal);};signal.addEventListener('abort',onAbort,{once:true});
  const cleanup:(()=>void)[]=[];
  return active.run({diagnostic:d,cleanup},async()=>{
    try{
      const result=await operation();
      // Some custom transports ignore AbortSignal. Never admit a late response.
      if(signal.aborted){const error=new Error('Cancelled');error.name='APIUserAbortError';throw error;}
      d.phase='body_parsed';d.responseId=safeRequestId(result.id,secrets);d.usage=result.usage?'KNOWN':'UNKNOWN';d.durationMs=Date.now()-began;
      return Object.assign(result,{transportDiagnostic:{...d}});
    }catch(error){
      const e=error as {name?:string;status?:number;request_id?:string;transportDiagnostic?:TransportDiagnostic};
      if(e?.request_id)d.providerRequestId=safeRequestId(e.request_id,secrets);
      d.failureKind=signal.aborted?d.abortKind==='DEADLINE'?'SIGNAL_TIMEOUT':'CALLER_ABORT':d.httpStatus!==null&&d.httpStatus>=400?'HTTP_ERROR':e?.name?.includes('Timeout')?'SDK_TIMEOUT':e?.name?.includes('Connection')?'CONNECTION_ERROR':'INVALID_RESPONSE';
      d.phaseAtFailure=d.phase;d.phase='failed';d.durationMs=Date.now()-began;
      if(error&&typeof error==='object')Object.assign(error,{transportDiagnostic:{...d}});
      throw error;
    }finally{signal.removeEventListener('abort',onAbort);for(const dispose of cleanup)dispose();}
  });
}
