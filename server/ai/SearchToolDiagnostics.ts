// Only the explicit local Smoke path may retain a sanitized query value.
export type SearchDiagnosticOptions={includeSmokeQueryText?:boolean;sensitiveValues?:readonly string[]};
export const QUERY_TEXT_LIMIT=512;
export type QueryDiagnostic={queryPresent:boolean;queryType:string;queryLength:number|null;queryRecordedLength:number;queryEmpty:boolean|null;queryTruncated:boolean;queryRedacted:boolean;queryText?:string;duplicateQuery:boolean;queryParseWarning:string|null;queryExtractionPath:'input.query'|null};
export type CallerShape={kind:string;type?:string;fields?:Record<string,string>;fieldCount?:number};
export type ToolResultDiagnostic={resultIndex:number;matchedRequestAlias:string|null;resultOuterFieldNames:string[];resultOuterFieldTypes:Record<string,string>;callerPresent:boolean;callerType:string|null;callerShape:CallerShape|null;outerErrorDetected:boolean;outerErrorType:string|null;outerErrorCode:string|null;outerErrorFieldNames:string[];outerUnknownFieldNames:string[];resultContentLength:number|null;resultItemTypes:string[];recognizedSourceCount:number;sourceUrlCount:number};
const record=(value:unknown):Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const has=(value:object,key:string)=>Object.prototype.hasOwnProperty.call(value,key);
const kind=(value:unknown)=>value===null?'null':Array.isArray(value)?'array':typeof value;
const callerTypes=new Set(['direct','code_execution_20250825','code_execution_20260120']);
const resultTypes=new Set(['web_search_result','web_search_tool_result_error']);
const nativeCodes=['invalid_tool_input','unavailable','max_uses_exceeded','too_many_requests','query_too_long','request_too_large'];
const safeCodes=new Set([...nativeCodes,'rate_limit_exceeded','insufficient_quota','search_unavailable','gateway_timeout','timeout','overloaded']);
const safeErrorTypes=new Set(['error','web_search_tool_result_error','api_error','invalid_request_error','authentication_error','permission_error','not_found_error','rate_limit_error','overloaded_error','timeout_error','gateway_error']);
const sdkOuterFields=new Set(['caller','content','tool_use_id','type']);
const errorFields=new Set(['error','errors','error_type','error_code','is_error','success','status','status_code','code']);

function redactQuery(value:string,options:SearchDiagnosticOptions){
  let result=value;
  // Exact runtime credentials are already held by the client; never read extra env values.
  for(const secret of options.sensitiveValues??[])if(secret)result=result.split(secret).join('[redacted]');
  return result
    .replace(/\bauthorization(?:\s*[:=]\s*|\s+)[^\r\n,;]+/gi,'[redacted]')
    .replace(/\b(?:authorization\s*[:=]\s*)?(?:bearer|basic)\s+[^\s,;]+/gi,'[redacted]')
    .replace(/\b(?:api[_ -]?key|access[_ -]?token|password|secret|token)\s*[:=]\s*["']?[^\s,;"']+/gi,'[redacted]')
    .replace(/\b(?:sk|sk-ant|api|key)[-_][A-Za-z0-9._-]{6,}/g,'[redacted]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,'[redacted-email]')
    .replace(/\b(?:\d[ -]?){11,}\b/g,'[redacted-number]')
    .replace(/\b(?=[A-Za-z0-9_=-]{24,}\b)(?=[A-Za-z0-9_=-]*[A-Za-z])(?=[A-Za-z0-9_=-]*\d)[A-Za-z0-9_=-]+\b/g,'[redacted-token]')
    .replace(/[\u0000-\u001f\u007f]/g,' ');
}
function safeField(name:string,index:number,options:SearchDiagnosticOptions){
  return /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(name)&&!/(?:authorization|api.?key|password|secret|token|thinking|encrypted|signature)/i.test(name)&&redactQuery(name,options)===name?name:`redacted_field_${index+1}`;
}

export function summarizeQuery(input:unknown,seen:Set<string>,options:SearchDiagnosticOptions={}):QueryDiagnostic{
  // SDK ServerToolUseBlock.input is unknown. Inspect this exact path at runtime;
  // do not infer another path from the user prompt or an unrelated SDK query type.
  const object=record(input),present=has(object,'query'),value=object.query;
  const d:QueryDiagnostic={queryPresent:present,queryType:present?kind(value):'missing',queryLength:null,queryRecordedLength:0,queryEmpty:null,queryTruncated:false,queryRedacted:false,duplicateQuery:false,queryParseWarning:null,queryExtractionPath:present?'input.query':null};
  if(!present){d.queryParseWarning='MISSING_QUERY';return d;}
  if(typeof value!=='string'){d.queryParseWarning='INVALID_QUERY_TYPE';return d;}
  d.queryLength=value.length;d.queryEmpty=!value.trim();
  const normalized=value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  if(normalized){d.duplicateQuery=seen.has(normalized);seen.add(normalized);}
  if(d.queryEmpty)d.queryParseWarning='EMPTY_QUERY';
  if(options.includeSmokeQueryText){
    const sanitized=redactQuery(value,options);d.queryRedacted=sanitized!==value;
    d.queryTruncated=value.length>QUERY_TEXT_LIMIT||sanitized.length>QUERY_TEXT_LIMIT;
    let text=sanitized.slice(0,QUERY_TEXT_LIMIT);
    if(/[\uD800-\uDBFF]$/.test(text))text=text.slice(0,-1);
    d.queryText=text;d.queryRecordedLength=text.length;
  }
  return d;
}

export function summarizeToolResult(result:Record<string,unknown>,resultIndex:number,options:SearchDiagnosticOptions={}):ToolResultDiagnostic{
  const keys=Object.keys(result),names=keys.slice(0,32).map((name,i)=>safeField(name,i,options));
  const callerPresent=has(result,'caller'),caller=record(result.caller);
  const callerType=callerPresent?(typeof caller.type==='string'&&callerTypes.has(caller.type)?caller.type:'unknown_caller'):null;
  const callerKeys=Object.keys(caller);
  const callerShape:CallerShape|null=callerPresent?{kind:kind(result.caller),...(callerType&&callerType!=='unknown_caller'?{type:callerType}:{}),...(kind(result.caller)==='object'?{fieldCount:callerKeys.length,fields:Object.fromEntries(callerKeys.slice(0,16).map((key,i)=>[safeField(key,i,options),kind(caller[key])]))}:{})}:null;
  const nonempty=(v:unknown)=>typeof v==='string'&&!!v.trim();
  const errorValue=result.error;
  const explicitError=(nonempty(errorValue)||errorValue===true||Object.keys(record(errorValue)).length>0||(Array.isArray(errorValue)&&errorValue.length>0))||
    (Array.isArray(result.errors)&&result.errors.length>0)||nonempty(result.error_code)||(typeof result.error_code==='number'&&result.error_code!==0)||nonempty(result.error_type)||result.is_error===true||result.success===false||
    (typeof result.status==='string'&&['error','failed','failure'].includes(result.status.toLowerCase()))||(typeof result.status_code==='number'&&result.status_code>=400&&result.status_code<=599);
  const e=record(result.error),nested=Array.isArray(result.errors)?record(result.errors[0]):{};
  const errorType=result.error_type??e.type??nested.type;
  const errorCode=result.error_code??e.error_code??e.code??nested.error_code??nested.code??result.code??result.status_code;
  const outerErrorType=explicitError?(typeof errorType==='string'&&safeErrorTypes.has(errorType)?errorType:'unknown_error_type'):null;
  const outerErrorCode=explicitError?(typeof errorCode==='string'&&safeCodes.has(errorCode)?errorCode:typeof errorCode==='number'&&Number.isInteger(errorCode)&&errorCode>=400&&errorCode<=599?`HTTP_${errorCode}`:'unknown_error_code'):null;
  return {resultIndex,matchedRequestAlias:null,resultOuterFieldNames:names,resultOuterFieldTypes:Object.fromEntries(keys.slice(0,32).map((key,i)=>[names[i],kind(result[key])])),
    callerPresent,callerType,callerShape,outerErrorDetected:explicitError,outerErrorType,outerErrorCode,
    outerErrorFieldNames:explicitError?keys.flatMap((key,i)=>errorFields.has(key)?[safeField(key,i,options)]:[]).slice(0,32):[],
    outerUnknownFieldNames:keys.flatMap((key,i)=>!sdkOuterFields.has(key)?[safeField(key,i,options)]:[]).slice(0,32),
    resultContentLength:Array.isArray(result.content)?result.content.length:null,
    resultItemTypes:Array.isArray(result.content)?[...new Set(result.content.map(value=>{const t=record(value).type;return typeof t==='string'&&resultTypes.has(t)?t:'unknown_type';}))].slice(0,16):[],recognizedSourceCount:0,sourceUrlCount:0};
}

// Drop query text before status caches or console output. The original artifact stays intact.
export function withoutSmokeQueryText<T>(value:T):T{
  if(Array.isArray(value))return value.map(withoutSmokeQueryText) as T;
  if(value!==null&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>key!=='queryText').map(([key,v])=>[key,withoutSmokeQueryText(v)])) as T;
  return value;
}
