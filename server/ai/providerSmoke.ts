import type { ResponseClient } from './AIProvider';
import { OpenAINextAnthropicProvider } from './OpenAINextAnthropicProvider';
import { aiConfig } from './config';
import { classifyError,readResponse } from './OpenAIGateway';
import { diagnosticURLSamples,inspectSearchMessages,searchVerified,type SearchDiagnostics } from './SearchDiagnostics';
import { extractCitations } from './EvidenceValidator';
import { DEFAULT_AI_MODEL,DEFAULT_AI_PROVIDER,DEFAULT_AI_BASE_URL } from '../../src/config/ai';
import { NATIVE_SEARCH_CITATION_POLICY,NATIVE_SEARCH_CITATION_POLICY_VERSION } from './nativeSearchInstructions';

export type SmokeReport={status:'PASS'|'FAIL'|'PARTIAL'|'BLOCKED';realAPI:boolean;logicalCalls:number;[key:string]:unknown};
function diagnosticFields(d:SearchDiagnostics){
  return {modelCallSucceeded:d.modelCallSucceeded,modelResponseComplete:d.modelResponseComplete,searchState:d.state,stopReason:d.stopReason,contentBlockTypes:d.contentBlockTypes,
    toolUseRequestCount:d.toolUseRequestCount,toolResultBlockCount:d.toolResultBlockCount,matchedToolResultCount:d.matchedToolResultCount,recognizedResultCount:d.recognizedResultCount,
    sourceUrlCount:d.sourceUrlCount,citationCount:d.citationCount,rawCitationCount:d.rawCitationCount,nativeSearchRequestCount:d.nativeSearchRequestCount,parseWarnings:d.parseWarnings,
    tools:d.tools,toolResults:d.toolResults,queryTextMode:d.queryTextMode,blockSummaries:d.blockSummaries,sourceUrlSamples:d.sourceUrlSamples,searchDiagnostics:d};
}
function searchOutcome(d:SearchDiagnostics):SmokeReport['status']{
  if(searchVerified(d))return 'PASS';
  if(d.state==='TOOL_ERROR')return 'FAIL';
  if(d.modelCallSucceeded&&d.state!=='REQUESTED')return 'PARTIAL';
  return 'BLOCKED';
}
// No top-level network work. Only explicit CLI execution creates a real client.
export async function runProviderSmoke(kind:'basic'|'search',factory?:()=>ResponseClient):Promise<SmokeReport>{
  const config=aiConfig(),began=Date.now();let calls=0;
  const initial=inspectSearchMessages([],kind==='search').diagnostics;
  const report:SmokeReport={kind,date:new Date().toISOString(),diagnosticSource:factory?'MOCK':'REAL_PROVIDER',searchPromptVersion:kind==='search'?NATIVE_SEARCH_CITATION_POLICY_VERSION:null,
    provider:config.provider===DEFAULT_AI_PROVIDER?config.provider:'[unrecognized-provider]',configuredModel:config.model===DEFAULT_AI_MODEL?config.model:'[unrecognized-model]',
    baseURL:config.baseURL===DEFAULT_AI_BASE_URL?config.baseURL:'[unrecognized-base-url]',endpoint:'/v1/messages',auth:'Bearer',status:'BLOCKED',realAPI:false,logicalCalls:0,
    ...diagnosticFields(initial),searchCalls:0,citationURLs:[],citationURLsAreRedacted:true,toolIdsAreAliases:true,responseIdsAreAliases:true,usage:null};
  if(!config.apiKey)return {...report,reason:'未配置服务端 OPENAI_NEXT_API_KEY；未创建客户端或尝试联网。'};
  try{
    const client=factory?factory():new OpenAINextAnthropicProvider(config,undefined,1,{includeSmokeQueryText:kind==='search'});calls++;
    const response=await client.create({model:config.model,max_output_tokens:kind==='basic'?192:1500,
      instructions:kind==='basic'?'只用简体中文简短确认连接，不提供活动安全建议。':'必须使用原生网页搜索工具查找 HSE 活动人群管理官方指南；用简体中文简短说明并提供原生引用。不可用内部知识或普通文本网址替代搜索。\n'+NATIVE_SEARCH_CITATION_POLICY,
      input:kind==='basic'?'请用一句简体中文确认接口已返回。':'查找 HSE 官方活动人群管理指南。请用两到三句简体中文说明本次搜索资料直接支持的一项具体事实，并在该陈述后附上可验证的原生网页引用；若没有可用资料或无法提供原生引用，请如实说明。',
      ...(kind==='search'?{tools:[{type:'web_search' as const,filters:{allowed_domains:['hse.gov.uk','gov.uk']}}],tool_choice:'auto' as const}:{})
    },{signal:AbortSignal.timeout(kind==='basic'?60000:120000)});
    const parsed=readResponse(response),diagnostics=structuredClone(response.searchDiagnostics??initial);
    if(!response.searchDiagnostics)diagnostics.parseWarnings.push('SEARCH_DIAGNOSTICS_MISSING');
    if(response.fromCache||diagnostics.cached){diagnostics.cached=true;diagnostics.modelCallSucceeded=false;diagnostics.state='NOT_REQUESTED';diagnostics.stateHistory=['NOT_REQUESTED'];diagnostics.parseWarnings.push('CACHED_EVIDENCE_NOT_LIVE');}
    const citations=extractCitations(parsed.annotations).filter(c=>c.provider==='anthropic_native'&&!!c.cited_text?.trim()&&c.end_index<=parsed.text.length);
    if(kind==='search'&&diagnostics.state==='VERIFIED'&&(!citations.length||citations.length!==diagnostics.citationCount)){
      diagnostics.state='SOURCES_FOUND';diagnostics.parseWarnings.push('CITATION_MISSING');
    }
    const usage=response.usage&&Object.values(response.usage).every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0)?{input_tokens:response.usage.input_tokens,output_tokens:response.usage.output_tokens,total_tokens:response.usage.total_tokens}:null;
    const status=kind==='search'?searchOutcome(diagnostics):'PASS';
    return {...report,...diagnosticFields(diagnostics),status,realAPI:!factory&&!response.fromCache&&!diagnostics.cached,logicalCalls:calls,
      modelCallSucceeded:kind==='basic'?true:diagnostics.modelCallSucceeded,returnedModel:response.model===DEFAULT_AI_MODEL?response.model:null,
      responseIds:(response.responseIds??[]).map((_,i)=>`response-${i+1}`),continuations:Math.max(0,(response.responseIds?.length??1)-1),usage,
      // Legacy field retained; it counts requests, never successful searches.
      searchCalls:diagnostics.toolUseRequestCount,citationURLs:diagnosticURLSamples(citations.map(c=>c.url)),durationMs:Date.now()-began};
  }catch(error){
    const e=classifyError(error),diagnostics=structuredClone(e.searchDiagnostics??initial);
    if(diagnostics.state==='VERIFIED'){
      diagnostics.state='UNSUPPORTED_RESPONSE_SHAPE';diagnostics.stateHistory.push(diagnostics.state);diagnostics.parseWarnings.push('PROVIDER_RESPONSE_REJECTED');
    }
    const status=kind==='search'&&diagnostics.modelCallSucceeded?searchOutcome(diagnostics):['missing_key','invalid_key','model_unavailable','LIVE_SEARCH_UNAVAILABLE'].includes(e.code)?'BLOCKED':'FAIL';
    // Error messages can contain upstream response text; never copy them to diagnostics.
    const safeCode=['LIVE_SEARCH_UNAVAILABLE','missing_key','invalid_key','model_unavailable','rate_limit','timeout','incomplete','refusal','invalid_output','provider_error','invalid_context'].includes(e.code)?e.code:'provider_error';
    return {...report,...diagnosticFields(diagnostics),status,realAPI:!factory&&calls>0,logicalCalls:calls,code:safeCode,message:'模型或搜索请求未通过验证；请查看诊断状态、错误代码和安全结构摘要。',
      continuations:Math.max(0,diagnostics.stopReasons.length-1),searchCalls:diagnostics.toolUseRequestCount,durationMs:Date.now()-began};
  }
}
