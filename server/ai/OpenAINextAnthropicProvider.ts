import {observedFetch,traceTransport} from './TransportDiagnostic';
import Anthropic from '@anthropic-ai/sdk';
import type { Message,MessageCreateParamsNonStreaming,MessageParam } from '@anthropic-ai/sdk/resources/messages';
import { DEFAULT_AI_MODEL,DEFAULT_AI_PROVIDER,DEFAULT_AI_BASE_URL } from '../../src/config/ai';
import { AIServiceError,type AIProvider,type ProviderRequest,type ProviderStatus,type ResponseClient,type ResponseEnvelope } from './AIProvider';
import { aiConfig,aiRequestTimeoutMs,configFingerprint,type AIConfig } from './config';
import { providerSchema } from './providerSchema';
import { inspectSearchMessages,searchVerified,type SearchDiagnostics } from './SearchDiagnostics';
import { withoutSmokeQueryText,type SearchDiagnosticOptions } from './SearchToolDiagnostics';

type Verification={reachable:boolean|null;search:'not_verified'|'verified'|'unavailable';searchSuccess:boolean|null;diagnostics?:SearchDiagnostics};
const verifications=new Map<string,Verification>();
function verification(config:AIConfig){
  const key=configFingerprint(config);let state=verifications.get(key);
  if(!state){if(verifications.size>=50)verifications.delete(verifications.keys().next().value!);state={reachable:null,search:'not_verified',searchSuccess:null};verifications.set(key,state);}
  return state;
}
export function providerStatus(config=aiConfig()):ProviderStatus{
  const state=verification(config),configured=!!config.apiKey;
  return {configured,provider:config.provider,model:config.model,baseURL:config.baseURL,
    mode:configured&&state.reachable===true?'LIVE_AI':'LOCAL_DEMO',providerReachable:configured?state.reachable:null,
    availability:!configured?'local_only':state.reachable===true?'verified':state.reachable===false?'unavailable':'not_verified',
    search:{modelCapability:configured&&state.search==='verified'?'verified':'documented_protocol_only',gatewayCapability:configured?state.search:'not_verified',lastRequestSucceeded:configured?state.searchSuccess:null,state:configured?state.diagnostics?.state??'NOT_REQUESTED':'NOT_REQUESTED'}};
}
const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'?value as Record<string,unknown>:{};
const searchUnavailable=()=>new AIServiceError('LIVE_SEARCH_UNAVAILABLE','实时证据检索不可用或结果未通过验证；未使用模型内部知识代替联网证据。',503,true);

export function normalizeMessages(messages:Message[],search:boolean,diagnosticOptions:SearchDiagnosticOptions={}):ResponseEnvelope{
  const {diagnostics,output}=inspectSearchMessages(messages,search,diagnosticOptions);
  if(diagnostics.parseWarnings.includes('CLIENT_TOOL_NOT_EXECUTED')){
    const e=new AIServiceError('invalid_output','模型请求了未授权的客户端工具；不会执行该工具。');e.searchDiagnostics=diagnostics;throw e;
  }
  // Genuine empty arrays remain insufficient evidence; unknown shapes never do.
  if(search&&!['EMPTY_RESULTS','VERIFIED'].includes(diagnostics.state)){
    const e=searchUnavailable();e.searchDiagnostics=diagnostics;throw e;
  }
  const known=messages.length>0&&messages.every(m=>m.usage&&Number.isFinite(m.usage.input_tokens)&&Number.isFinite(m.usage.output_tokens));
  const input=known?messages.reduce((n,m)=>n+m.usage.input_tokens+(m.usage.cache_creation_input_tokens??0)+(m.usage.cache_read_input_tokens??0),0):0;
  const out=known?messages.reduce((n,m)=>n+m.usage.output_tokens,0):0;
  return {id:messages.at(-1)?.id,responseIds:messages.map(m=>m.id),model:messages.at(-1)?.model,status:'completed',output,searchDiagnostics:diagnostics,
    usage:known?{input_tokens:input,output_tokens:out,total_tokens:input+out}:null};
}

export class OpenAINextAnthropicProvider implements AIProvider,ResponseClient {
  private client:Anthropic;
  constructor(private config=aiConfig(),fetcher?:typeof fetch,private maxContinuations=2,private diagnosticOptions:SearchDiagnosticOptions={},retryLimit=1){
    if(!config.apiKey)throw new AIServiceError('missing_key','未配置 OpenAI Next 服务端密钥；当前使用本地预设演示，不进行实时检索。',503);
    if(config.provider!==DEFAULT_AI_PROVIDER||config.model!==DEFAULT_AI_MODEL||config.baseURL!==DEFAULT_AI_BASE_URL)
      throw new AIServiceError('model_unavailable','本次接入仅支持指定的 OpenAI Next 地址及 claude-sonnet-5-5，请检查服务端 AI_PROVIDER、AI_MODEL 和 AI_BASE_URL。',503);
    if(!Number.isInteger(maxContinuations)||maxContinuations<0||maxContinuations>2)throw new AIServiceError('invalid_context','请求续接上限无效。',400);
    if(!Number.isInteger(retryLimit)||retryLimit<0||retryLimit>1)throw new AIServiceError('invalid_context','重试次数配置无效。',400);
    this.client=new Anthropic({apiKey:null,authToken:config.apiKey,baseURL:config.baseURL,defaultHeaders:{'anthropic-version':'2023-06-01'},timeout:aiRequestTimeoutMs(),maxRetries:retryLimit,logLevel:'off',fetch:observedFetch(fetcher??globalThis.fetch,[config.apiKey])});
  }
  getStatus(){return providerStatus(this.config);}
  create(params:ProviderRequest,options:{signal:AbortSignal}){
    return params.tools?.some(t=>t.type==='web_search')?this.research(params,options.signal):this.analyze(params,options.signal);
  }
  analyze(params:ProviderRequest,signal:AbortSignal){return this.send(params,signal,false);}
  research(params:ProviderRequest,signal:AbortSignal){return this.send(params,signal,true);}
  private send(params:ProviderRequest,signal:AbortSignal,search:boolean):Promise<ResponseEnvelope>{
    return traceTransport(signal,()=>this.sendObserved(params,signal,search),[this.config.apiKey]);
  }
  private async sendObserved(params:ProviderRequest,signal:AbortSignal,search:boolean):Promise<ResponseEnvelope>{
    const state=verification(this.config);
    const diagnosticOptions={...this.diagnosticOptions,sensitiveValues:[this.config.apiKey,...this.diagnosticOptions.sensitiveValues??[]]};
    // Whitelist translation: never spread Responses parameters into Messages.
    const request:MessageCreateParamsNonStreaming={model:this.config.model,max_tokens:Math.min(params.max_output_tokens??6500,6500),stream:false,
      system:typeof params.instructions==='string'?params.instructions:'',messages:[{role:'user',content:typeof params.input==='string'?params.input:JSON.stringify(params.input)}]};
    if(search){
      const tool=params.tools?.find(t=>t.type==='web_search') as {filters?:{allowed_domains?:string[]}}|undefined;
      const domains=tool?.filters?.allowed_domains;
      if(!domains?.length||domains.some(d=>!/^[a-z0-9.-]+$/i.test(d)))throw new AIServiceError('invalid_context','搜索请求缺少有效的来源域名限制。',400);
      request.tools=[{type:'web_search_20250305',name:'web_search',max_uses:3,allowed_domains:domains}];request.tool_choice={type:'auto'};
    }else if(params.text?.format?.type==='json_schema'){
      request.output_config={format:{type:'json_schema',schema:providerSchema(params.text.format.schema)}};
    }
    const responses:Message[]=[];
    try{
      for(let continuation=0;;continuation++){
        const message=await this.client.messages.create(request,{signal});
        if(signal.aborted)throw new AIServiceError('cancelled','请求已取消，未接受迟到响应。',499);
        responses.push(message);
        if(!message||typeof message!=='object'||message.type!=='message'||message.role!=='assistant'||!Array.isArray(message.content)||message.model!==this.config.model)
          throw new AIServiceError('invalid_output','模型返回了不符合 Messages 协议或模型标识不一致的结果。');
        if(message.stop_reason==='refusal')throw new AIServiceError('refusal','模型拒绝生成建议，请由合格安全负责人审核。');
        if(message.stop_reason==='max_tokens')throw new AIServiceError('incomplete','模型输出未完成，请重试或调整服务端输出限制。');
        if(message.stop_reason==='pause_turn'){
          if(continuation>=this.maxContinuations){
            const e=search?searchUnavailable():new AIServiceError('incomplete','模型请求续接次数已达上限，未接受未完成的结果。');
            e.searchDiagnostics=inspectSearchMessages(responses,search,diagnosticOptions).diagnostics;e.searchDiagnostics.parseWarnings.push('CONTINUATION_LIMIT_REACHED');throw e;
          }
          // Complete unchanged blocks retain encrypted content and signatures.
          request.messages.push({role:'assistant',content:message.content as MessageParam['content']});continue;
        }
        if(message.stop_reason!=='end_turn')throw new AIServiceError('invalid_output','模型未正常结束，未执行任何客户端工具或模拟命令。');
        const result=normalizeMessages(responses,search,diagnosticOptions);
        if(!result.output.some(item=>{const n=record(item);return n.type==='message'&&Array.isArray(n.content)&&n.content.some(c=>typeof record(c).text==='string'&&String(record(c).text).length>0);}))throw new AIServiceError('invalid_output','模型未返回有效文本。');
        state.reachable=true;
        if(search){state.diagnostics=withoutSmokeQueryText(result.searchDiagnostics);state.searchSuccess=searchVerified(result.searchDiagnostics);state.search=state.searchSuccess?'verified':'not_verified';}
        return result;
      }
    }catch(error){
      const upstream=record(error),status=upstream.status;
      const diagnostics=error instanceof AIServiceError&&error.searchDiagnostics?error.searchDiagnostics:inspectSearchMessages(responses,search,diagnosticOptions).diagnostics;
      if(!responses.length)diagnostics.parseWarnings.push('UPSTREAM_REQUEST_FAILED');
      if(search&&diagnostics.state==='VERIFIED'){
        diagnostics.state='UNSUPPORTED_RESPONSE_SHAPE';diagnostics.stateHistory.push(diagnostics.state);diagnostics.parseWarnings.push('PROVIDER_RESPONSE_REJECTED');
      }
      let failure=error;
      if(search&&(upstream.code==='LIVE_SEARCH_UNAVAILABLE'||status===400||status===422||status===501))failure=searchUnavailable();
      if(failure&&typeof failure==='object')Object.assign(failure,{searchDiagnostics:diagnostics});
      if(search){state.diagnostics=withoutSmokeQueryText(diagnostics);state.searchSuccess=false;state.search=diagnostics.state==='SOURCES_FOUND'?'not_verified':'unavailable';}
      if(status===401||status===403||status===404)state.reachable=false;
      throw failure;
    }
  }
}
