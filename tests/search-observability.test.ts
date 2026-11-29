import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import type { Message } from '@anthropic-ai/sdk/resources/messages';
import { inspectSearchMessages,searchVerified } from '../server/ai/SearchDiagnostics';
import { OpenAINextAnthropicProvider,normalizeMessages } from '../server/ai/OpenAINextAnthropicProvider';
import { aiConfig } from '../server/ai/config';
import { runProviderSmoke } from '../server/ai/providerSmoke';
import type { ProviderRequest } from '../server/ai/AIProvider';
import { AIServiceError } from '../server/ai/AIProvider';

const url='https://www.hse.gov.uk/event-safety/crowd-management.htm';
const source=(value:unknown=url)=>({type:'web_search_result',url:value,title:'Mock official source',page_age:null,encrypted_content:'mock-encrypted-content'});
const citation=(value:unknown=url)=>({type:'web_search_result_location',url:value,title:'Mock source',cited_text:'Mock cited text',encrypted_index:'mock-encrypted-index'});
const use=(id='native-private-1')=>({type:'server_tool_use',id,name:'web_search',input:{query:'Mock query only'}});
const result=(content:unknown=[source()],id='native-private-1')=>({type:'web_search_tool_result',tool_use_id:id,content});
const text=(citations:unknown=[citation()])=>({type:'text',text:'模拟分析，仅用于协议测试。',citations});
const message=(content:unknown[]=[use(),result(),text()],stop='end_turn',id='mock-message')=>({type:'message',role:'assistant',model:'claude-sonnet-5-5',id,content,stop_reason:stop,usage:{input_tokens:10,output_tokens:5,server_tool_use:{web_search_requests:1}}});
const signal=()=>AbortSignal.timeout(5000);
const request:ProviderRequest={model:'claude-sonnet-5-5',input:'Mock only',tools:[{type:'web_search',filters:{allowed_domains:['hse.gov.uk']}}]};
function setup(...values:unknown[]){let i=0;const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify(values[Math.min(i++,values.length-1)]),{headers:{'Content-Type':'application/json'}}));return {fetcher,provider:new OpenAINextAnthropicProvider(aiConfig(),fetcher)};}
const normalize=(value:unknown)=>normalizeMessages([value as Message],true);
const inspect=(value:unknown)=>inspectSearchMessages([value],true).diagnostics;
beforeEach(()=>{vi.stubEnv('OPENAI_NEXT_API_KEY',`mock-only-${expect.getState().currentTestName}`);vi.stubEnv('AI_MODEL','claude-sonnet-5-5');vi.stubEnv('AI_PROVIDER','openai-next-anthropic');vi.stubEnv('AI_BASE_URL','https://api.openai-next.com');vi.stubGlobal('fetch',vi.fn(()=>{throw new Error('Real network forbidden');}));});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});

describe('separate native search request, result, source and citation counts',()=>{
  it('verifies standard native results only after original citation validation',()=>{
    const d=normalize(message()).searchDiagnostics!;
    expect(d).toMatchObject({state:'VERIFIED',stopReason:'end_turn',toolUseRequestCount:1,toolResultBlockCount:1,matchedToolResultCount:1,recognizedResultCount:1,sourceUrlCount:1,citationCount:1,nativeSearchRequestCount:1});
    expect(d.contentBlockTypes).toEqual(['server_tool_use','web_search_tool_result','text']);expect(searchVerified(d)).toBe(true);
    expect(d.tools[0]).toMatchObject({tool_use_id:'tool-1',tool_name:'web_search',matched:true,resultBlockTypes:['web_search_tool_result'],resultBlockCount:1,containsError:false,errorTypes:[]});
  });
  it('counts multiple requests independently from results and citations',()=>{
    const d=inspect(message([use('a'),use('b'),result([source()],'a'),result([source(`${url}/two`)],'b'),text()]));
    expect(d).toMatchObject({state:'VERIFIED',toolUseRequestCount:2,toolResultBlockCount:2,matchedToolResultCount:2,recognizedResultCount:2,sourceUrlCount:2,citationCount:1,nativeSearchRequestCount:1});
  });
  it('rejects a missing result for any request even when another has valid citations',async()=>{
    const value=message([use('a'),use('b'),result([source()],'a'),text()]);const {provider}=setup(value);
    await expect(provider.research(request,signal())).rejects.toMatchObject({code:'LIVE_SEARCH_UNAVAILABLE',searchDiagnostics:{state:'MISSING_TOOL_RESULT'}});
    expect(inspect(value).tools[1].matched).toBe(false);
  });
  it('keeps a genuine empty array distinct and never verifies zero sources',async()=>{
    const value=message([use(),result([]),text([])]),{provider}=setup(value),response=await provider.research(request,signal());
    expect(response.searchDiagnostics).toMatchObject({state:'EMPTY_RESULTS',sourceUrlCount:0,citationCount:0});expect(provider.getStatus().search.gatewayCapability).not.toBe('verified');
    const report=await runProviderSmoke('search',()=>provider);expect(report).toMatchObject({status:'PARTIAL',searchState:'EMPTY_RESULTS',modelCallSucceeded:true,realAPI:false});
  });
  it('records explicit tool failure and a safe error code',async()=>{
    const {provider}=setup(message([use(),result({type:'web_search_tool_result_error',error_code:'unavailable'}),text([])]));
    const report=await runProviderSmoke('search',()=>provider);expect(report).toMatchObject({status:'FAIL',searchState:'TOOL_ERROR',toolUseRequestCount:1,matchedToolResultCount:1,sourceUrlCount:0});
    expect((report.tools as {containsError:boolean;errorTypes:string[]}[])[0]).toMatchObject({containsError:true,errorTypes:['unavailable']});
  });
  it('rejects unknown result wrappers and records field names and array length without guessing',async()=>{
    const {provider}=setup(message([use(),result({results:[source()]}),text()]));const report=await runProviderSmoke('search',()=>provider);
    expect(report).toMatchObject({status:'PARTIAL',searchState:'UNSUPPORTED_RESPONSE_SHAPE',recognizedResultCount:0});expect(report.parseWarnings).toContain('UNSUPPORTED_TOOL_RESULT_CONTENT');
    expect(JSON.stringify(report.blockSummaries)).toContain('results');expect(JSON.stringify(report.blockSummaries)).toContain('length');
  });
  it('never silently ignores a tool error wrapped inside an array',()=>{
    const d=inspect(message([use(),result([{type:'web_search_tool_result_error',error_code:'too_many_requests'}]),text([])]));
    expect(d.state).toBe('TOOL_ERROR');expect(d.parseWarnings).toContain('NON_NATIVE_WRAPPED_TOOL_ERROR');
  });
  it('records a missing source URL without counting it as a usable source',()=>{
    const missing=source();delete (missing as {url?:unknown}).url;
    const checked=inspect(message([use(),result([missing]),text([])]));expect(checked).toMatchObject({recognizedResultCount:1,sourceUrlCount:0,state:'EMPTY_RESULTS'});expect(checked.parseWarnings).toContain('INVALID_SOURCE_URL');
  });
  it.each(['not a URL','javascript:alert(1)','file:///private','ftp://example.test/path','https://user:secret@example.test/path'])('rejects invalid or credential-bearing URL %s',value=>{
    const d=inspect(message([use(),result([source(value)]),text([])]));expect(d.sourceUrlCount).toBe(0);expect(d.state).not.toBe('VERIFIED');expect(d.parseWarnings).toContain('INVALID_SOURCE_URL');
  });
  it('counts HTTP sources but does not bypass the existing HTTPS citation allowlist',()=>{
    const value='http://www.hse.gov.uk/path',d=inspect(message([use(),result([source(value)]),text([citation(value)])]));
    expect(d).toMatchObject({sourceUrlCount:1,citationCount:0,state:'SOURCES_FOUND'});expect(d.parseWarnings).toContain('CITATION_REJECTED_BY_EXISTING_VALIDATION');
  });
  it('retains exact native URLs internally and strips private URL data from diagnostics',()=>{
    const value=`${url}?api_key=private-value#private-fragment`,r=normalize(message([use(),result([source(value)]),text([citation(value)])]));
    expect((r.output[1] as {content:{annotations:{url:string}[]}[]}).content[0].annotations[0].url).toBe(value);
    const logged=JSON.stringify(r.searchDiagnostics);expect(logged).not.toContain('private-value');expect(logged).not.toContain('private-fragment');expect(logged).not.toContain('?');expect(logged).not.toContain('#');
  });
  it('reports citation URL mismatch independently of source discovery',()=>{
    const d=inspect(message([use(),result(),text([citation(`${url}/unreturned`)])]));expect(d).toMatchObject({sourceUrlCount:1,rawCitationCount:1,citationCount:0,state:'SOURCES_FOUND'});expect(d.parseWarnings).toContain('CITATION_URL_MISMATCH');
  });
  it('reports missing citations without pretending source URLs are verified evidence',async()=>{
    const {provider}=setup(message([use(),result(),text([])]));const report=await runProviderSmoke('search',()=>provider);
    expect(report).toMatchObject({status:'PARTIAL',searchState:'SOURCES_FOUND',sourceUrlCount:1,citationCount:0});expect(report.parseWarnings).toContain('CITATION_MISSING');expect(provider.getStatus().search.gatewayCapability).not.toBe('verified');
  });
  it.each(['encrypted_index','cited_text'])('requires citation field %s',field=>{
    const c:Record<string,unknown>=citation();delete c[field];const d=inspect(message([use(),result(),text([c])]));expect(d.citationCount).toBe(0);expect(d.parseWarnings).toContain('CITATION_MISSING_FIELDS');
  });
  it('keeps unknown citation types visible without counting them',()=>{
    const d=inspect(message([use(),result(),text([{...citation(),type:'unsupported-citation'}])]));expect(d).toMatchObject({rawCitationCount:1,nativeCitationCount:0,citationCount:0});expect(d.parseWarnings).toContain('UNKNOWN_CITATION_TYPE');
  });
  it('separates raw and accepted citation counts when valid and rejected entries coexist',()=>{
    const d=inspect(message([use(),result([source(),source(`${url}/second`)]),text([citation(),citation(`${url}/missing`),{type:'page_location'}])]));
    expect(d).toMatchObject({recognizedResultCount:2,sourceUrlCount:2,rawCitationCount:3,nativeCitationCount:2,matchedCitationCount:1,citationCount:1,state:'VERIFIED'});
  });
  it('rejects an incomplete native source object even if it contains a URL',()=>{
    const s:Record<string,unknown>=source();delete s.encrypted_content;
    const d=inspect(message([use(),result([s]),text()]));expect(d.state).toBe('UNSUPPORTED_RESPONSE_SHAPE');expect(searchVerified(d)).toBe(false);
  });
  it('counts orphan result blocks separately and refuses to match them by position',()=>{
    const d=inspect(message([use('a'),result([source()],'other'),text()]));expect(d).toMatchObject({toolResultBlockCount:1,matchedToolResultCount:0,recognizedResultCount:0});expect(d.parseWarnings).toContain('ORPHAN_TOOL_RESULT');expect(searchVerified(d)).toBe(false);
  });
});

describe('continuation, missing usage, safe smoke and no cached LIVE result',()=>{
  it('passes the Mock smoke only with actual matching native result and citation validation',async()=>{
    const {provider}=setup(message());const report=await runProviderSmoke('search',()=>provider);
    expect(report).toMatchObject({status:'PASS',diagnosticSource:'MOCK',realAPI:false,modelCallSucceeded:true,searchState:'VERIFIED',toolUseRequestCount:1,toolResultBlockCount:1,recognizedResultCount:1,sourceUrlCount:1,citationCount:1});
  });
  it.each(['wrong_model','empty_text'])('never passes a provider-rejected response with valid-looking search blocks: %s',kind=>{
    const m=message();if(kind==='wrong_model')m.model='unsupported-model';
    else (m.content[2] as {text:string}).text='';
    const {provider}=setup(m);
    return runProviderSmoke('search',()=>provider).then(report=>{expect(report.status).not.toBe('PASS');expect(report.searchState).not.toBe('VERIFIED');expect(report.parseWarnings).toContain('PROVIDER_RESPONSE_REJECTED');});
  });
  it('continues with complete encrypted assistant blocks and sums supplied native usage',async()=>{
    const first=message(undefined,'pause_turn','first'),last=message([text([])],'end_turn','last');last.usage.server_tool_use.web_search_requests=2;
    const {provider,fetcher}=setup(first,last),response=await provider.research(request,signal());
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).messages[1].content).toEqual(first.content);
    expect(response.searchDiagnostics).toMatchObject({state:'VERIFIED',stopReason:'end_turn',nativeSearchRequestCount:3,stopReasons:['pause_turn','end_turn']});
    expect(JSON.stringify(response.searchDiagnostics)).not.toContain('mock-encrypted-content');
  });
  it('does not verify a paused turn after continuation limit',async()=>{
    const {provider,fetcher}=setup(message(undefined,'pause_turn'));
    const report=await runProviderSmoke('search',()=>provider);expect(fetcher).toHaveBeenCalledTimes(3);expect(report.searchState).not.toBe('VERIFIED');expect(report.stopReason).toBe('pause_turn');expect(report.parseWarnings).toContain('CONTINUATION_LIMIT_REACHED');expect(report.continuations).toBe(2);
  });
  it('uses null for missing usage rather than deriving it from tool blocks',()=>{
    const m:Record<string,unknown>=message();delete m.usage;const response=normalize(m);expect(response.usage).toBeNull();expect(response.searchDiagnostics?.nativeSearchRequestCount).toBeNull();
  });
  it('uses null when native search usage is absent in any continuation',()=>{
    const a=message(),b:Record<string,unknown>=message([text([])]);b.usage={input_tokens:3,output_tokens:4};
    const d=inspectSearchMessages([a,b],true).diagnostics;expect(d.nativeSearchRequestCount).toBeNull();expect(d.toolUseRequestCount).toBe(1);
  });
  it('records an explicitly returned native search count of zero without inference',()=>{
    const m=message();m.usage.server_tool_use.web_search_requests=0;expect(inspect(m).nativeSearchRequestCount).toBe(0);
  });
  it('records incomplete stop_reason and never verifies unfinished output',async()=>{
    const {provider}=setup(message(undefined,'max_tokens'));const report=await runProviderSmoke('search',()=>provider);expect(report).toMatchObject({stopReason:'max_tokens',modelResponseComplete:false});expect(report.searchState).not.toBe('VERIFIED');expect(report.status).not.toBe('PASS');
  });
  it('requires positive source count even if a forged diagnostic claims VERIFIED',()=>{
    const d=inspect(message());expect(searchVerified({...d,sourceUrlCount:0})).toBe(false);expect(searchVerified({...d,citationCount:0})).toBe(false);
  });
  it('never labels cached evidence as a new verified search',async()=>{
    const response=normalize(message());response.fromCache=true;
    const report=await runProviderSmoke('search',()=>({create:vi.fn().mockResolvedValue(response)}));expect(report.status).not.toBe('PASS');expect(report.searchState).toBe('NOT_REQUESTED');expect(report.modelCallSucceeded).toBe(false);expect(report.parseWarnings).toContain('CACHED_EVIDENCE_NOT_LIVE');
  });
  it('requires diagnostics and actual accepted annotations before Smoke can pass',async()=>{
    const response=normalize(message());(response.output[1] as {content:{annotations:unknown[]}[]}).content[0].annotations=[];
    const report=await runProviderSmoke('search',()=>({create:vi.fn().mockResolvedValue(response)}));expect(report.status).not.toBe('PASS');expect(report.parseWarnings).toContain('CITATION_MISSING');
  });
  it('does not put credentials, personal fields, opaque IDs or encrypted data in diagnostics',async()=>{
    const secret='private-secret-do-not-log',personal='person@example.test';
    const m=message([use(secret),result({results:[source()],error:{message:secret},[personal]:secret},secret),text([]),{type:secret,[personal]:secret,Authorization:secret}]);
    m.id=secret;const {provider}=setup(m),report=await runProviderSmoke('search',()=>provider),logged=JSON.stringify(report);
    expect(logged).not.toContain(secret);expect(logged).not.toContain(personal);expect(logged).not.toContain('mock-encrypted');expect(logged).not.toContain('Authorization');expect(report.realAPI).toBe(false);expect(report.diagnosticSource).toBe('MOCK');
  });
  it('does not serialize error objects or readonly cached evidence into Smoke logs',async()=>{
    const e=new AIServiceError('LIVE_SEARCH_UNAVAILABLE','实时搜索不可用');Object.assign(e,{cachedEvidence:{privateValue:'private-personal-record'},request:{Authorization:'private-token'}});
    const report=await runProviderSmoke('search',()=>({create:vi.fn().mockRejectedValue(e)}));expect(JSON.stringify(report)).not.toContain('private-');
  });
  it('never copies a sensitive service error message into Smoke diagnostics',async()=>{
    const e=new AIServiceError('LIVE_SEARCH_UNAVAILABLE','Authorization: Bearer private-secret; user=person@example.test');
    const report=await runProviderSmoke('search',()=>({create:vi.fn().mockRejectedValue(e)}));
    expect(report.code).toBe('LIVE_SEARCH_UNAVAILABLE');const logged=JSON.stringify(report);
    for(const value of ['Authorization','private-secret','person@example.test'])expect(logged).not.toContain(value);
  });
  it('redacts unknown error codes and caps safe URL samples to ten',()=>{
    const d=inspect(message([use(),result({type:'web_search_tool_result_error',error_code:'private-api-key'}),text([])]));expect(d.tools[0].errorTypes).toEqual(['unknown_tool_error']);
    const sites=['www.gov.cn','flk.npc.gov.cn','mem.gov.cn','cma.gov.cn','moe.gov.cn','samr.gov.cn','sport.gov.cn','who.int','fema.gov','hse.gov.uk','arxiv.org','nature.com'];
    const many=inspect(message([use(),result(sites.map(host=>source(`https://${host}/private-path?q=private#fragment`))),text([])]));expect(many.sourceUrlSamples.length).toBeLessThanOrEqual(10);expect(JSON.stringify(many)).not.toContain('private-path');
  });
});
