import type { URLCitation } from '../../src/types/intelligence';
import { ALLOWED_DOMAINS,allowedURL,domainMatches,extractCitations } from './EvidenceValidator';
import { summarizeQuery,summarizeToolResult,type SearchDiagnosticOptions,type QueryDiagnostic,type ToolResultDiagnostic } from './SearchToolDiagnostics';

export type SearchState='NOT_REQUESTED'|'REQUESTED'|'RESULT_RECEIVED'|'SOURCES_FOUND'|'VERIFIED'|'EMPTY_RESULTS'|'TOOL_ERROR'|'MISSING_TOOL_RESULT'|'UNSUPPORTED_RESPONSE_SHAPE';
type Shape={kind:string;type?:string;fields?:string[];fieldCount?:number;length?:number;children?:Record<string,Shape>};
export type ToolDiagnostic=QueryDiagnostic&{tool_use_id:string;tool_name:string;matched:boolean;resultBlockTypes:string[];resultBlockCount:number;containsError:boolean;errorTypes:string[];results:ToolResultDiagnostic[];resultContentLength:number|null;recognizedSourceCount:number;sourceUrlCount:number};
export type SearchDiagnostics={
  version:1;origin:'provider_response';cached:boolean;modelCallSucceeded:boolean;modelResponseComplete:boolean;
  state:SearchState;stateHistory:SearchState[];stopReason:string|null;stopReasons:(string|null)[];contentBlockTypes:string[];
  toolUseRequestCount:number;toolResultBlockCount:number;matchedToolResultCount:number;recognizedResultCount:number;sourceUrlCount:number;
  rawCitationCount:number;nativeCitationCount:number;matchedCitationCount:number;citationCount:number;nativeSearchRequestCount:number|null;
  parseWarnings:string[];tools:ToolDiagnostic[];toolResults:ToolResultDiagnostic[];queryTextMode:'disabled'|'smoke-only';blockSummaries:{messageIndex:number;blockIndex:number;shape:Shape}[];sourceUrlSamples:string[];
};
const obj=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const knownTypes=new Set(['text','thinking','redacted_thinking','server_tool_use','tool_use','web_search_tool_result','web_search_result','web_search_tool_result_error','web_search_result_location','char_location','page_location','content_block_location','search_result_location','tool_result','error']);
const knownFields=new Set(['type','content','id','name','input','tool_use_id','url','title','page_age','encrypted_content','encrypted_index','cited_text','citations','text','data','signature','error','error_code','error_type','code','message','results','result','items','payload','status','sources','metadata','response','value','output','tool_results','search_results','caller','tool_id']);
const errorCodes=new Set(['invalid_tool_input','unavailable','max_uses_exceeded','too_many_requests','query_too_long','request_too_large']);
const stopReasons=new Set(['end_turn','max_tokens','stop_sequence','tool_use','pause_turn','refusal','model_context_window_exceeded']);
const typeName=(v:unknown)=>typeof v==='string'&&knownTypes.has(v)?v:'unknown_type';
export function safeShape(value:unknown,depth=0):Shape{
  if(Array.isArray(value))return {kind:'array',length:value.length,...(depth<2&&value.length?{children:Object.fromEntries(value.slice(0,4).map((v,i)=>[String(i),safeShape(v,depth+1)]))}:{})};
  if(value===null)return {kind:'null'};
  if(typeof value!=='object')return {kind:typeof value};
  const v=obj(value),keys=Object.keys(v),children:Record<string,Shape>={};
  if(depth<2)for(const key of ['content','citations','results','result','items','error','payload','response','data','value','output','tool_results','search_results'])if(key in v)children[key]=safeShape(v[key],depth+1);
  return {kind:'object',...(typeof v.type==='string'?{type:typeName(v.type)}:{}),fieldCount:keys.length,
    fields:keys.slice(0,30).map((key,i)=>knownFields.has(key)?key:`redacted_field_${i+1}`),...(Object.keys(children).length?{children}:{})};
}
export function validSourceURL(value:unknown):value is string{
  if(typeof value!=='string'||!value||value.length>8192||value.trim()!==value)return false;
  try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!!u.hostname&&!u.username&&!u.password;}catch{return false;}
}
// Logs contain only known public domain samples; paths can also carry credentials/PII.
export function diagnosticURLSamples(urls:Iterable<string>){
  const samples=new Set<string>();
  for(const value of urls){if(!validSourceURL(value))continue;const u=new URL(value),domain=ALLOWED_DOMAINS.find(d=>domainMatches(u.hostname,d));
    samples.add(domain?`${u.protocol}//${domain}/[path-redacted]`:'[redacted-external-url]');if(samples.size>=10)break;}
  return [...samples];
}
export function searchVerified(d:SearchDiagnostics|undefined){return !!d&&d.origin==='provider_response'&&!d.cached&&d.modelCallSucceeded&&d.modelResponseComplete&&d.state==='VERIFIED'&&d.toolUseRequestCount>0&&d.matchedToolResultCount>0&&d.sourceUrlCount>0&&d.citationCount>0&&d.tools.every(t=>t.matched&&!t.containsError);}

export function inspectSearchMessages(messages:readonly unknown[],requested:boolean,options:SearchDiagnosticOptions={}){
  const warnings=new Set<string>(),nodes:Record<string,unknown>[]=[],summaries:SearchDiagnostics['blockSummaries']=[];
  let unsupported=false,toolError=false;
  const warn=(code:string)=>{if(warnings.size<100)warnings.add(code);};
  const badShape=(code:string)=>{unsupported=true;warn(code);};
  const reasons=messages.map(value=>{const stop=obj(value).stop_reason;if(stop===undefined||stop===null)warn('STOP_REASON_MISSING');else if(typeof stop!=='string'||!stopReasons.has(stop))warn('UNKNOWN_STOP_REASON');return typeof stop==='string'&&stopReasons.has(stop)?stop:null;});
  messages.forEach((value,messageIndex)=>{
    const message=obj(value);
    if(!Array.isArray(message.content)){badShape('UNSUPPORTED_MESSAGE_CONTENT');summaries.push({messageIndex,blockIndex:-1,shape:safeShape(value)});return;}
    message.content.forEach((value,blockIndex)=>{
      const node=obj(value);nodes.push(node);if(summaries.length<40)summaries.push({messageIndex,blockIndex,shape:safeShape(value)});else warn('DIAGNOSTIC_SUMMARY_TRUNCATED');
      if(!['text','thinking','redacted_thinking','server_tool_use','web_search_tool_result','tool_use'].includes(String(node.type)))badShape('UNKNOWN_CONTENT_BLOCK_TYPE');
      if(node.type==='tool_use')badShape('CLIENT_TOOL_NOT_EXECUTED');
      if(node.type==='server_tool_use'&&node.name!=='web_search')badShape('UNREQUESTED_SERVER_TOOL');
    });
  });
  const requestMap=new Map<string,{node:Record<string,unknown>;diagnostic:ToolDiagnostic;sourceURLs:Set<string>}>(),seenQueries=new Set<string>();
  for(const node of nodes.filter(n=>n.type==='server_tool_use'&&n.name==='web_search')){
    if(typeof node.id!=='string'||!node.id){badShape('INVALID_TOOL_USE_ID');continue;}
    if(requestMap.has(node.id)){warn('DUPLICATE_TOOL_USE_ID');continue;}
    const query=summarizeQuery(node.input,seenQueries,options);
    if(query.queryParseWarning)warn(query.queryParseWarning);if(query.duplicateQuery)warn('DUPLICATE_QUERY');if(query.queryTruncated)warn('QUERY_TEXT_TRUNCATED');
    requestMap.set(node.id,{node,sourceURLs:new Set<string>(),diagnostic:{tool_use_id:`tool-${requestMap.size+1}`,tool_name:'web_search',matched:false,resultBlockTypes:[],resultBlockCount:0,containsError:false,errorTypes:[],...query,results:[],resultContentLength:null,recognizedSourceCount:0,sourceUrlCount:0}});
  }
  const results=nodes.filter(n=>n.type==='web_search_tool_result'),sources=new Map<string,Record<string,unknown>>();
  let matchedToolResultCount=0,recognizedResultCount=0;
  const registerError=(value:unknown,tool:ToolDiagnostic)=>{
    const e=obj(value);toolError=true;tool.containsError=true;warn('TOOL_ERROR');
    const code=typeof e.error_code==='string'&&errorCodes.has(e.error_code)?e.error_code:'unknown_tool_error';
    if(!tool.errorTypes.includes(code))tool.errorTypes.push(code);
  };
  const resultDiagnostics:ToolResultDiagnostic[]=[];
  for(const [resultIndex,result] of results.entries()){
    const detail=summarizeToolResult(result,resultIndex,options),resultURLs=new Set<string>();
    if(resultDiagnostics.length<50)resultDiagnostics.push(detail);else warn('DIAGNOSTIC_RESULTS_TRUNCATED');
    if(detail.outerUnknownFieldNames.length)warn('OUTER_UNKNOWN_FIELDS_PRESENT');
    if(detail.outerErrorDetected){toolError=true;warn('OUTER_TOOL_ERROR');}
    const match=typeof result.tool_use_id==='string'?requestMap.get(result.tool_use_id):undefined;
    if(!match){badShape('ORPHAN_TOOL_RESULT');continue;}
    const tool=match.diagnostic;tool.matched=true;tool.resultBlockCount++;tool.resultBlockTypes.push('web_search_tool_result');matchedToolResultCount++;
    tool.resultContentLength=tool.resultBlockCount===1?detail.resultContentLength:tool.resultContentLength===null||detail.resultContentLength===null?null:tool.resultContentLength+detail.resultContentLength;
    detail.matchedRequestAlias=tool.tool_use_id;if(tool.results.length<50)tool.results.push(detail);
    if(detail.outerErrorDetected){tool.containsError=true;const code=detail.outerErrorCode??'unknown_error_code';if(!tool.errorTypes.includes(code))tool.errorTypes.push(code);warn('TOOL_ERROR');}
    if(tool.resultBlockCount>1)warn('DUPLICATE_TOOL_RESULT');
    const content=result.content;
    if(Array.isArray(content)){
      for(const value of content){const source=obj(value);
        if(source.type==='web_search_tool_result_error'||'error' in source||'error_code' in source){registerError(source,tool);badShape('NON_NATIVE_WRAPPED_TOOL_ERROR');continue;}
        if(source.type!=='web_search_result'){badShape('UNKNOWN_SEARCH_RESULT_TYPE');continue;}
        recognizedResultCount++;
        detail.recognizedSourceCount++;tool.recognizedSourceCount++;
        if(!validSourceURL(source.url)){warn('INVALID_SOURCE_URL');continue;}
        resultURLs.add(source.url);match.sourceURLs.add(source.url);detail.sourceUrlCount=resultURLs.size;tool.sourceUrlCount=match.sourceURLs.size;
        sources.set(source.url,source);
        if(typeof source.encrypted_content!=='string'||!source.encrypted_content)badShape('SOURCE_ENCRYPTED_CONTENT_MISSING');
        if(typeof source.title!=='string')warn('SOURCE_TITLE_MISSING');
        if(!('page_age' in source))warn('SOURCE_PAGE_AGE_MISSING');
        else if(source.page_age!==null&&typeof source.page_age!=='string')badShape('INVALID_PAGE_AGE_SHAPE');
      }
    }else if(obj(content).type==='web_search_tool_result_error')registerError(content,tool);
    else{if('error' in obj(content)||'error_code' in obj(content))registerError(content,tool);badShape('UNSUPPORTED_TOOL_RESULT_CONTENT');}
  }
  let offset=0,rawCitationCount=0,nativeCitationCount=0,matchedCitationCount=0,citationCount=0;
  const outputText=nodes.filter(n=>n.type==='text').map(n=>{
    if(typeof n.text!=='string')badShape('INVALID_TEXT_BLOCK');
    const text=typeof n.text==='string'?n.text:'',start=offset;offset+=text.length;
    const annotations:URLCitation[]=[];
    if(n.citations!==undefined&&n.citations!==null&&!Array.isArray(n.citations))badShape('UNSUPPORTED_CITATIONS_SHAPE');
    for(const value of Array.isArray(n.citations)?n.citations:[]){
      rawCitationCount++;const c=obj(value);
      if(c.type!=='web_search_result_location'){warn('UNKNOWN_CITATION_TYPE');continue;}
      nativeCitationCount++;
      if(!validSourceURL(c.url)){warn('INVALID_SOURCE_URL');continue;}
      if(!sources.has(c.url)){warn('CITATION_URL_MISMATCH');continue;}
      if(typeof c.cited_text!=='string'||!c.cited_text.trim()||typeof c.encrypted_index!=='string'||!c.encrypted_index.trim()){warn('CITATION_MISSING_FIELDS');continue;}
      matchedCitationCount++;const source=sources.get(c.url)!;
      const candidate:URLCitation={type:'url_citation',url:c.url,title:typeof source.title==='string'?source.title:typeof c.title==='string'?c.title:'标题未知',start_index:start,end_index:offset,provider:'anthropic_native',cited_text:c.cited_text};
      // Reuse the existing domain, protocol, index and citation validation unchanged.
      if(!allowedURL(c.url)||!extractCitations([candidate]).length){warn('CITATION_REJECTED_BY_EXISTING_VALIDATION');continue;}
      annotations.push(candidate);citationCount++;
    }
    return {type:'output_text',text,annotations};
  });
  const nativeCounts=messages.map(value=>obj(obj(obj(value).usage).server_tool_use).web_search_requests);
  const nativeSearchRequestCount=messages.length&&nativeCounts.every(v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0)?nativeCounts.reduce<number>((n,v)=>n+(v as number),0):null;
  const modelCallSucceeded=messages.length>0&&messages.every(value=>{const m=obj(value);return m.type==='message'&&m.role==='assistant'&&Array.isArray(m.content);});
  const modelResponseComplete=reasons.at(-1)==='end_turn';
  const tools=[...requestMap.values()].map(t=>t.diagnostic),history:SearchState[]=requested?['REQUESTED']:['NOT_REQUESTED'];
  if(tools.some(t=>!t.matched))warn('MISSING_TOOL_RESULT');
  if(matchedToolResultCount)history.push('RESULT_RECEIVED');if(sources.size)history.push('SOURCES_FOUND');
  let state:SearchState=requested?'REQUESTED':'NOT_REQUESTED';
  if(requested){
    if(!sources.size)warn('SEARCH_RESULT_EMPTY');if(!citationCount)warn('CITATION_MISSING');
    if(toolError)state='TOOL_ERROR';
    else if(unsupported)state='UNSUPPORTED_RESPONSE_SHAPE';
    else if(tools.some(t=>!t.matched))state='MISSING_TOOL_RESULT';
    else if(!tools.length){state='REQUESTED';warn('SEARCH_TOOL_NOT_USED');}
    else if(!sources.size)state='EMPTY_RESULTS';
    else if(!citationCount||!modelResponseComplete)state='SOURCES_FOUND';
    else state='VERIFIED';
    if(!modelResponseComplete)warn(reasons.at(-1)==='pause_turn'?'CONTINUATION_REQUIRED':'MODEL_RESPONSE_NOT_COMPLETE');
  }
  if(history.at(-1)!==state)history.push(state);
  if(tools.length>50)warn('DIAGNOSTIC_TOOLS_TRUNCATED');
  const diagnostics:SearchDiagnostics={version:1,origin:'provider_response',cached:false,modelCallSucceeded,modelResponseComplete,state,stateHistory:history,stopReason:reasons.at(-1)??null,stopReasons:reasons,
    contentBlockTypes:[...new Set(nodes.map(n=>typeName(n.type)))],toolUseRequestCount:requestMap.size,toolResultBlockCount:results.length,matchedToolResultCount,recognizedResultCount,sourceUrlCount:sources.size,
    rawCitationCount,nativeCitationCount,matchedCitationCount,citationCount,nativeSearchRequestCount,parseWarnings:[...warnings],tools:tools.slice(0,50),toolResults:resultDiagnostics,queryTextMode:options.includeSmokeQueryText?'smoke-only':'disabled',blockSummaries:summaries,sourceUrlSamples:diagnosticURLSamples(sources.keys())};
  return {diagnostics,output:[...Array.from(requestMap.keys(),id=>({type:'web_search_call',id})),{type:'message',content:outputText}]};
}
