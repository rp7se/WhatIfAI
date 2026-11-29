import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { inspectSearchMessages,searchVerified } from '../server/ai/SearchDiagnostics';
import { QUERY_TEXT_LIMIT,withoutSmokeQueryText } from '../server/ai/SearchToolDiagnostics';
import { OpenAINextAnthropicProvider } from '../server/ai/OpenAINextAnthropicProvider';
import { aiConfig } from '../server/ai/config';
import { runProviderSmoke } from '../server/ai/providerSmoke';

const url='https://www.hse.gov.uk/event-safety/crowd-management.htm';
const query='HSE event safety crowd management';
const use=(id='private-a',input:unknown={query})=>({type:'server_tool_use',id,name:'web_search',input});
const source=(value=url)=>({type:'web_search_result',url:value,title:'Mock source',page_age:null,encrypted_content:'private-encrypted-content'});
const result=(id='private-a',content:unknown=[source()],extra:Record<string,unknown>={})=>({type:'web_search_tool_result',tool_use_id:id,content,...extra});
const text={type:'text',text:'Mock cited fact.',citations:[{type:'web_search_result_location',url,title:'Mock source',cited_text:'Mock source claim.',encrypted_index:'private-encrypted-index'}]};
const message=(blocks:unknown[]=[use(),result(),text],stop='end_turn')=>({type:'message',role:'assistant',id:'private-message',model:'claude-sonnet-5-5',stop_reason:stop,content:blocks,usage:{input_tokens:10,output_tokens:5,server_tool_use:{web_search_requests:1}}});
const inspect=(blocks:unknown[]=[use(),result(),text],smoke=true)=>inspectSearchMessages([message(blocks)],true,{includeSmokeQueryText:smoke}).diagnostics;
let sequence=0;
beforeEach(()=>{
  vi.stubEnv('OPENAI_NEXT_API_KEY',`mock-gateway-key-${++sequence}`);vi.stubEnv('AI_MODEL','claude-sonnet-5-5');vi.stubEnv('AI_PROVIDER','openai-next-anthropic');vi.stubEnv('AI_BASE_URL','https://api.openai-next.com');
  vi.stubGlobal('fetch',vi.fn(()=>{throw new Error('External network forbidden');}));
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('actual query metadata, never substituted by the prompt',()=>{
  it('records a real string at input.query in explicit Smoke mode',()=>{
    const d=inspect();expect(d.tools[0]).toMatchObject({tool_use_id:'tool-1',tool_name:'web_search',queryPresent:true,queryType:'string',queryLength:query.length,queryRecordedLength:query.length,queryText:query,queryEmpty:false,queryTruncated:false,duplicateQuery:false,queryParseWarning:null,queryExtractionPath:'input.query'});expect(d.queryTextMode).toBe('smoke-only');
  });
  it('records missing query without using any prompt or another nested field',()=>{
    const d=inspect([use('a',{search_query:query,nested:{query}}),result('a'),text]);expect(d.tools[0]).toMatchObject({queryPresent:false,queryType:'missing',queryLength:null,queryRecordedLength:0,queryParseWarning:'MISSING_QUERY'});expect(d.tools[0]).not.toHaveProperty('queryText');expect(d.parseWarnings).toContain('MISSING_QUERY');
  });
  it('does not treat unrelated or non-object input as a query string',()=>{
    const d=inspect([use('a',query),result('a'),text]);expect(d.tools[0]).toMatchObject({queryPresent:false,queryParseWarning:'MISSING_QUERY'});expect(d.tools[0]).not.toHaveProperty('queryText');
  });
  it.each([42,null,['HSE'],{query},true])('rejects non-string query without coercion: %j',value=>{
    const d=inspect([use('a',{query:value}),result('a'),text]);expect(d.tools[0]).toMatchObject({queryPresent:true,queryLength:null,queryEmpty:null,queryParseWarning:'INVALID_QUERY_TYPE'});expect(d.tools[0]).not.toHaveProperty('queryText');
  });
  it.each(['','   '])('records empty or whitespace-only query: %j',value=>{
    const d=inspect([use('a',{query:value}),result('a'),text]);expect(d.tools[0]).toMatchObject({queryEmpty:true,queryLength:value.length,queryParseWarning:'EMPTY_QUERY'});
  });
  it('records original and captured lengths and truncates only diagnostic text',()=>{
    const value='HSE crowd '.repeat(100),request=use('a',{query:value});const d=inspect([request,result('a'),text]);
    expect(d.tools[0]).toMatchObject({queryLength:value.length,queryRecordedLength:QUERY_TEXT_LIMIT,queryTruncated:true});expect(d.tools[0].queryText).toBe(value.slice(0,QUERY_TEXT_LIMIT));expect((request.input as {query:string}).query).toBe(value);expect(d.parseWarnings).toContain('QUERY_TEXT_TRUNCATED');
  });
  it('does not cut a surrogate pair when limiting query text',()=>{
    const value='x'.repeat(QUERY_TEXT_LIMIT-1)+'😀';const d=inspect([use('a',{query:value}),result('a'),text]);
    expect(d.tools[0]).toMatchObject({queryLength:QUERY_TEXT_LIMIT+1,queryRecordedLength:QUERY_TEXT_LIMIT-1,queryTruncated:true});expect(d.tools[0].queryText).toBe('x'.repeat(QUERY_TEXT_LIMIT-1));
  });
  it('detects duplicate queries across different request IDs with whitespace and case normalization',()=>{
    const d=inspect([use('a',{query}),use('b',{query:`  ${query.toUpperCase()}  `}),result('b',[]),result('a'),text]);expect(d.tools.map(t=>t.duplicateQuery)).toEqual([false,true]);expect(d.parseWarnings).toContain('DUPLICATE_QUERY');
  });
  it('keeps distinct queries distinct and associates results by ID rather than order',()=>{
    const d=inspect([use('a',{query}),use('b',{query:'HSE venue entrances'}),result('b',[]),result('a'),text]);
    expect(d.tools.map(t=>t.duplicateQuery)).toEqual([false,false]);expect(d.tools[0]).toMatchObject({tool_use_id:'tool-1',resultBlockCount:1,resultContentLength:1,recognizedSourceCount:1,sourceUrlCount:1});expect(d.tools[1]).toMatchObject({tool_use_id:'tool-2',resultBlockCount:1,resultContentLength:0,recognizedSourceCount:0,sourceUrlCount:0});expect(d.toolResults.map(r=>r.matchedRequestAlias)).toEqual(['tool-2','tool-1']);
  });
  it('aggregates multiple matched result blocks without mixing request metrics',()=>{
    const d=inspect([use('a'),use('b'),result('a'),result('a',[source(`${url}/two`)]),result('b',[]),text]);
    expect(d.tools[0]).toMatchObject({resultBlockCount:2,resultContentLength:2,recognizedSourceCount:2,sourceUrlCount:2});expect(d.tools[1].resultContentLength).toBe(0);expect(d.toolUseRequestCount).toBe(2);expect(d.matchedToolResultCount).toBe(3);
  });
  it('does not truncate aggregate counts when safe result summaries hit their cap',()=>{
    const d=inspect([use(),...Array.from({length:55},()=>result()),text]);expect(d.toolResults).toHaveLength(50);expect(d.tools[0].results).toHaveLength(50);expect(d.tools[0]).toMatchObject({resultBlockCount:55,resultContentLength:55,recognizedSourceCount:55,sourceUrlCount:1});expect(d.matchedToolResultCount).toBe(55);expect(d.parseWarnings).toContain('DIAGNOSTIC_RESULTS_TRUNCATED');
  });
});

describe('gateway outer result shape and classification boundaries',()=>{
  it('recognizes standard direct caller without logging caller values',()=>{
    const d=inspect([use(),result(undefined,[],{caller:{type:'direct',private_value:'private-caller-detail'}}),{type:'text',text:'Mock empty.'}]);
    expect(d.state).toBe('EMPTY_RESULTS');expect(d.toolResults[0]).toMatchObject({callerPresent:true,callerType:'direct',callerShape:{kind:'object',type:'direct'},outerErrorDetected:false,resultContentLength:0});expect(d.toolResults[0].resultOuterFieldNames).toContain('caller');expect(JSON.stringify(d)).not.toContain('private-caller-detail');
  });
  it('summarizes a code execution caller with tool_id type only',()=>{
    const d=inspect([use(),result(undefined,[],{caller:{type:'code_execution_20260120',tool_id:'private-caller-id'}}),{type:'text',text:'Mock empty.'}]);
    expect(d.toolResults[0]).toMatchObject({callerType:'code_execution_20260120',callerShape:{fields:{type:'string',tool_id:'string'}},outerErrorDetected:false});expect(JSON.stringify(d)).not.toContain('private-caller-id');
  });
  it('records absent caller explicitly without inventing an error',()=>{
    const d=inspect([use(),result(undefined,[]),{type:'text',text:'Mock empty.'}]);expect(d.toolResults[0]).toMatchObject({callerPresent:false,callerType:null,callerShape:null,outerErrorDetected:false});expect(d.state).toBe('EMPTY_RESULTS');
  });
  it('classifies an explicit outer error object plus empty results as TOOL_ERROR',()=>{
    const d=inspect([use(),result(undefined,[],{error:{type:'rate_limit_error',code:'too_many_requests',message:'private-gateway-message'}}),{type:'text',text:'Mock failed.'}]);
    expect(d.state).toBe('TOOL_ERROR');expect(d.tools[0].containsError).toBe(true);expect(d.toolResults[0]).toMatchObject({outerErrorDetected:true,outerErrorType:'rate_limit_error',outerErrorCode:'too_many_requests',outerErrorFieldNames:['error'],resultContentLength:0});expect(JSON.stringify(d)).not.toContain('private-gateway-message');
  });
  it.each([{is_error:true},{success:false},{status:'failed'},{status:'ERROR'},{error_code:'unavailable'},{error_code:429},{status_code:429}])('recognizes explicit gateway failure signal %j',extra=>{
    const d=inspect([use(),result(undefined,[],extra),{type:'text',text:'Mock failed.'}]);expect(d.state).toBe('TOOL_ERROR');expect(d.toolResults[0].outerErrorDetected).toBe(true);
  });
  it('does not classify unknown outer metadata as an error or unknown result shape',()=>{
    const d=inspect([use(),result(undefined,[],{gateway_metadata:{message:'private-metadata'},region:'private-region'}),{type:'text',text:'Mock empty.'}]);
    expect(d.state).toBe('EMPTY_RESULTS');expect(d.toolResults[0]).toMatchObject({resultOuterFieldTypes:{gateway_metadata:'object',region:'string'},outerUnknownFieldNames:['gateway_metadata','region'],outerErrorDetected:false});expect(d.parseWarnings).toContain('OUTER_UNKNOWN_FIELDS_PRESENT');expect(JSON.stringify(d)).not.toContain('private-metadata');
  });
  it('retains legitimate empty content with false/null error markers',()=>{
    const d=inspect([use(),result(undefined,[],{error:null,is_error:false,status:'success'}),{type:'text',text:'Mock empty.'}]);expect(d.state).toBe('EMPTY_RESULTS');expect(d.tools[0].containsError).toBe(false);
  });
  it('rejects a nonstandard content wrapper and records null array length',()=>{
    const d=inspect([use(),result(undefined,{results:[]}),{type:'text',text:'Mock unknown.'}]);expect(d.state).toBe('UNSUPPORTED_RESPONSE_SHAPE');expect(d.toolResults[0].resultContentLength).toBeNull();
  });
  it('keeps unknown result item types explicit',()=>{
    const d=inspect([use(),result(undefined,[{type:'private-unknown-type',value:'private-value'}]),{type:'text',text:'Mock unknown.'}]);expect(d.state).toBe('UNSUPPORTED_RESPONSE_SHAPE');expect(d.toolResults[0]).toMatchObject({resultContentLength:1,resultItemTypes:['unknown_type']});expect(JSON.stringify(d)).not.toContain('private-unknown-type');
  });
  it('keeps unmatched requests and orphan results separate',()=>{
    const d=inspect([use('a'),result('orphan',[]),{type:'text',text:'Mock orphan.'}]);expect(d.tools[0]).toMatchObject({matched:false,resultBlockCount:0,resultContentLength:null});expect(d.toolResults[0].matchedRequestAlias).toBeNull();expect(searchVerified(d)).toBe(false);
  });
  it('does not allow a valid citation to hide an outer tool error',()=>{
    const d=inspect([use(),result(undefined,[source()],{error:{type:'api_error',code:'unavailable'}}),text]);expect(d.sourceUrlCount).toBe(1);expect(d.citationCount).toBe(1);expect(d.state).toBe('TOOL_ERROR');expect(searchVerified(d)).toBe(false);
  });
  it('keeps unknown caller enums structural without treating them as failure',()=>{
    const d=inspect([use(),result(undefined,[],{caller:{type:'unknown-private-enum'}}),{type:'text',text:'Mock empty.'}]);expect(d.state).toBe('EMPTY_RESULTS');expect(d.toolResults[0].callerType).toBe('unknown_caller');expect(JSON.stringify(d)).not.toContain('unknown-private-enum');
  });
});

describe('Smoke-only local artifact privacy',()=>{
  it('never includes query text in default production diagnostics or normalized output',async()=>{
    const privateQuery='private-production-query-value';const value=message([use('a',{query:privateQuery}),result('a'),text]);
    const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
    const provider=new OpenAINextAnthropicProvider(aiConfig(),fetcher);
    const response=await provider.research({model:'claude-sonnet-5-5',input:'not the actual query',tools:[{type:'web_search',filters:{allowed_domains:['hse.gov.uk']}}]},AbortSignal.timeout(5000));
    expect(response.searchDiagnostics?.queryTextMode).toBe('disabled');expect(response.searchDiagnostics?.tools[0]).toMatchObject({queryLength:privateQuery.length,queryRecordedLength:0});expect(JSON.stringify(response)).not.toContain(privateQuery);expect(JSON.stringify(provider.getStatus())).not.toContain(privateQuery);
  });
  it('captures sanitized actual query only in opted-in Mock Smoke report',async()=>{
    const key=aiConfig().apiKey,privateQuery=`${query} api_key=${key} person@example.test Authorization: private-header-value`;
    const value=message([use('a',{query:privateQuery}),result('a'),text,{type:'thinking',thinking:'private-thinking',signature:'private-signature'}]);
    const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
    const provider=new OpenAINextAnthropicProvider(aiConfig(),fetcher,1,{includeSmokeQueryText:true});
    const log=vi.spyOn(console,'log'),debug=vi.spyOn(console,'debug');
    const report=await runProviderSmoke('search',()=>provider),encoded=JSON.stringify(report);
    expect(report).toMatchObject({status:'PASS',realAPI:false,diagnosticSource:'MOCK',queryTextMode:'smoke-only',searchCalls:1});expect(encoded).toContain(query);
    for(const secret of [key,'person@example.test','Authorization','private-header-value','private-thinking','private-signature','private-encrypted-content','private-encrypted-index'])expect(encoded).not.toContain(secret);
    expect(log).not.toHaveBeenCalled();expect(debug).not.toHaveBeenCalled();
    const consoleReport=withoutSmokeQueryText(report);expect(JSON.stringify(consoleReport)).not.toContain(query);expect(encoded).toContain('queryText');expect(JSON.stringify(provider.getStatus())).not.toContain(query);
  });
  it('strips query text from both report copies before console serialization without mutation',()=>{
    const d=inspect(),report={tools:d.tools,searchDiagnostics:d};const safe=withoutSmokeQueryText(report);
    expect(safe.tools[0]).not.toHaveProperty('queryText');expect(safe.searchDiagnostics.tools[0]).not.toHaveProperty('queryText');expect(report.tools[0].queryText).toBe(query);
  });
  it('never logs raw error codes, caller values or unsafe field names',()=>{
    const d=inspect([use(),result(undefined,[],{error:{type:'private-error-type',code:'private-error-code',message:'private-error-message'},'person@example.test':'private-value',caller:{type:'private-caller-type',tool_id:'private-id'}}),{type:'text',text:'Mock error.'}]);
    expect(d.toolResults[0]).toMatchObject({outerErrorDetected:true,outerErrorType:'unknown_error_type',outerErrorCode:'unknown_error_code',callerType:'unknown_caller'});
    for(const value of ['private-error-type','private-error-code','private-error-message','person@example.test','private-value','private-caller-type','private-id'])expect(JSON.stringify(d)).not.toContain(value);
  });
  it('retains query metadata on a Smoke error path without manufacturing a source',async()=>{
    const value=message([use(),result(undefined,[],{is_error:true}),{type:'text',text:'Mock failed.'}]);
    const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
    const report=await runProviderSmoke('search',()=>new OpenAINextAnthropicProvider(aiConfig(),fetcher,1,{includeSmokeQueryText:true}));
    expect(report).toMatchObject({status:'FAIL',searchState:'TOOL_ERROR',sourceUrlCount:0});expect((report.tools as {queryText:string}[])[0].queryText).toBe(query);
  });
  it('retains full assistant blocks and query association through pause_turn',async()=>{
    const first=message([use(),result(),{type:'redacted_thinking',data:'private-thinking'}],'pause_turn'),last=message([text]);let count=0;
    const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify(count++===0?first:last),{headers:{'Content-Type':'application/json'}}));
    const report=await runProviderSmoke('search',()=>new OpenAINextAnthropicProvider(aiConfig(),fetcher,1,{includeSmokeQueryText:true}));
    expect(report).toMatchObject({status:'PASS',continuations:1,searchCalls:1});expect((report.tools as {queryText:string}[])[0].queryText).toBe(query);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).messages[1].content).toEqual(first.content);expect(JSON.stringify(report)).not.toContain('private-thinking');
  });
});
