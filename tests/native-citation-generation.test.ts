import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import type { CitationsWebSearchResultLocation,WebSearchResultBlock,MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/messages';
import { AIServiceError } from '../server/ai/AIProvider';
import type { EvidenceBundle } from '../src/types/intelligence';
import type { SearchDiagnostics } from '../server/ai/SearchDiagnostics';
import { OpenAINextAnthropicProvider } from '../server/ai/OpenAINextAnthropicProvider';
import { EvidenceResearchService } from '../server/ai/EvidenceResearchService';
import { readResponse } from '../server/ai/OpenAIGateway';
import { runProviderSmoke,type SmokeReport } from '../server/ai/providerSmoke';
import { NATIVE_SEARCH_CITATION_POLICY,NATIVE_SEARCH_CITATION_POLICY_VERSION } from '../server/ai/nativeSearchInstructions';
import { aiConfig } from '../server/ai/config';
import { scenarioContext } from '../src/services/decision/scenarioContext';
import { SimulationEngine } from '../src/simulation/engine/SimulationEngine';
import { DEFAULT_CONFIG } from '../src/types/simulation';

const url='https://www.hse.gov.uk/event-safety/crowd-management.htm',other='https://www.hse.gov.uk/event-safety/other-mock.htm';
const source=(value=url)=>({type:'web_search_result',url:value,title:'仅用于 Mock 的资料',page_age:null,encrypted_content:'mock-private-encrypted-source'} satisfies WebSearchResultBlock);
const citation=(value=url)=>({type:'web_search_result_location',url:value,title:'仅用于 Mock 的资料',cited_text:'仅为 Mock 引用摘录。',encrypted_index:'mock-private-index'} satisfies CitationsWebSearchResultLocation);
const use=(id='a')=>({type:'server_tool_use',id,name:'web_search',input:{query:'mock-only'}});
const result=(entries:unknown[]=[source()],id='a')=>({type:'web_search_tool_result',tool_use_id:id,content:entries});
const text=(citations:unknown=[citation()])=>({type:'text',text:'Mock 来源说明应保持入口通畅。',citations});
const message=(content:unknown[],requests=1)=>({id:'mock-message',type:'message' as const,role:'assistant' as const,model:'claude-sonnet-5-5',stop_reason:'end_turn',content,usage:{input_tokens:10,output_tokens:5,server_tool_use:{web_search_requests:requests}}});
const normal=()=>message([use(),result(),text()]);
const context=()=>scenarioContext(new SimulationEngine(DEFAULT_CONFIG),'campus','mock-v');
const signal=()=>AbortSignal.timeout(5000);
function transport(value:unknown){
  const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
  return {fetcher,provider:new OpenAINextAnthropicProvider(aiConfig(),fetcher)};
}
type Chain='smoke'|'research';
type Run={diag:SearchDiagnostics;fetcher:ReturnType<typeof transport>['fetcher'];report?:SmokeReport;bundle?:EvidenceBundle;error?:AIServiceError};
async function exercise(chain:Chain,value:unknown):Promise<Run>{
  const {fetcher,provider}=transport(value);
  if(chain==='smoke'){
    const report=await runProviderSmoke('search',()=>provider);
    return {fetcher,report,diag:report.searchDiagnostics as SearchDiagnostics};
  }
  try{
    const response=await new EvidenceResearchService().research(context(),provider,'mock-citation-generation',signal());
    return {fetcher,bundle:response.bundle,diag:response.response!.searchDiagnostics!};
  }catch(error){
    if(!(error instanceof AIServiceError)||!error.searchDiagnostics)throw error;
    return {fetcher,error,diag:error.searchDiagnostics};
  }
}

let testSequence=0;
beforeEach(()=>{
  // ASCII-only fake credential: parameterized display names may contain an ellipsis.
  vi.stubEnv('OPENAI_NEXT_API_KEY',`mock-only-native-citation-${++testSequence}`);
  vi.stubEnv('AI_MODEL','claude-sonnet-5-5');vi.stubEnv('AI_PROVIDER','openai-next-anthropic');vi.stubEnv('AI_BASE_URL','https://api.openai-next.com');
  vi.stubGlobal('fetch',vi.fn(()=>{throw new Error('Real network forbidden');}));
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});

const cases=[
  {name:'source with matching native citation',build:normal,state:'VERIFIED',sources:1,citations:1,recognized:1},
  {name:'source with text block lacking citations field',build:()=>message([use(),result(),{type:'text',text:'Mock 无原生引用。'}]),state:'SOURCES_FOUND',sources:1,citations:0,recognized:1,warning:'CITATION_MISSING'},
  {name:'source with mismatched citation URL',build:()=>message([use(),result(),text([citation(other)])]),state:'SOURCES_FOUND',sources:1,citations:0,recognized:1,warning:'CITATION_URL_MISMATCH'},
  {name:'source with malformed citations object',build:()=>message([use(),result(),text({citation:citation()})]),state:'UNSUPPORTED_RESPONSE_SHAPE',sources:1,citations:0,recognized:1,warning:'UNSUPPORTED_CITATIONS_SHAPE'},
  {name:'second search returns empty but first source is natively cited',build:()=>message([use(),use('b'),result(),result([],'b'),text()],2),state:'VERIFIED',sources:1,citations:1,recognized:1},
  {name:'both searches return sources and native citations',build:()=>message([use(),use('b'),result(),result([source(other)],'b'),text([citation(),citation(other)])],2),state:'VERIFIED',sources:2,citations:2,recognized:2},
  {name:'model uses its own knowledge and a plain URL rather than source citation',build:()=>message([use(),result(),{type:'text',text:`依据常识给出 Mock 建议；${url}`}]),state:'SOURCES_FOUND',sources:1,citations:0,recognized:1,warning:'CITATION_MISSING'},
] as const;

describe.each(['smoke','research'] as const)('%s native citation generation contract (Mock only)',chain=>{
  it.each(cases)('$name',async entry=>{
    const value=entry.build(),run=await exercise(chain,value);
    expect(run.diag).toMatchObject({state:entry.state,sourceUrlCount:entry.sources,citationCount:entry.citations,recognizedResultCount:entry.recognized,stopReason:'end_turn',modelResponseComplete:true});
    if('warning' in entry)expect(run.diag.parseWarnings).toContain(entry.warning);
    expect(run.diag.toolUseRequestCount).toBe(value.usage.server_tool_use.web_search_requests);
    expect(run.diag.matchedToolResultCount).toBe(run.diag.toolUseRequestCount);
    // end_turn is terminal: missing citations must not trigger a hidden retry/continuation.
    expect(run.fetcher).toHaveBeenCalledTimes(1);
    if(chain==='smoke'){
      expect(run.report).toMatchObject({status:entry.state==='VERIFIED'?'PASS':'PARTIAL',realAPI:false,diagnosticSource:'MOCK'});
    }else if(entry.state==='VERIFIED'){
      expect(run.error).toBeUndefined();expect(run.bundle?.cacheStatus).toBe('fresh');expect(run.bundle?.citations).toHaveLength(entry.citations);
      expect(run.bundle?.citations[0]).toMatchObject({url,provider:'anthropic_native',cited_text:'仅为 Mock 引用摘录。'});
      expect(run.bundle?.evidence).toHaveLength(entry.sources);
    }else{expect(run.error?.code).toBe('LIVE_SEARCH_UNAVAILABLE');expect(run.bundle).toBeUndefined();}
  });

  it('keeps a fully empty search distinct from found sources without citations',async()=>{
    const run=await exercise(chain,message([use(),result([]),{type:'text',text:'没有找到可用的 Mock 资料。'}]));
    expect(run.diag).toMatchObject({state:'EMPTY_RESULTS',sourceUrlCount:0,citationCount:0});
    if(chain==='smoke')expect(run.report?.status).toBe('PARTIAL');
    else{expect(run.error).toBeUndefined();expect(run.bundle?.status).toBe('insufficient_evidence');expect(run.bundle?.evidence).toEqual([]);}
  });

  it('sends shared source-grounded native citation requirements with only supported request fields',async()=>{
    const run=await exercise(chain,normal());
    const sent=JSON.parse(String(run.fetcher.mock.calls[0][1]?.body)) as MessageCreateParamsNonStreaming;
    expect(sent.system).toContain(NATIVE_SEARCH_CITATION_POLICY);
    expect(Object.keys(sent).sort()).toEqual(['max_tokens','messages','model','stream','system','tool_choice','tools'].sort());
    expect(sent).toMatchObject({model:'claude-sonnet-5-5',stream:false,tool_choice:{type:'auto'},max_tokens:chain==='smoke'?1500:6000});
    expect(sent.tools?.[0]).toMatchObject({name:'web_search',type:'web_search_20250305',max_uses:3});
    expect(sent).not.toHaveProperty('citations');expect(sent.tools?.[0]).not.toHaveProperty('citations');
    if(chain==='smoke'){
      expect(String(sent.messages[0].content)).toContain('本次搜索资料直接支持的一项具体事实');
      expect(run.report?.searchPromptVersion).toBe(NATIVE_SEARCH_CITATION_POLICY_VERSION);
    }else{
      expect(sent.system).toContain('未指定省市时不把地方文件当依据');
      expect(JSON.parse(String(sent.messages[0].content))).toHaveProperty('queries');
    }
  });
});

it('keeps business cached citations historical and does not create a new provider response',async()=>{
  const {provider,fetcher}=transport(normal()),service=new EvidenceResearchService(),scenario=context();
  const fresh=await service.research(scenario,provider,'mock-cache',signal());
  const cached=await service.research(scenario,provider,'mock-cache',signal());
  expect(fetcher).toHaveBeenCalledTimes(1);expect(cached.response).toBeNull();expect(cached.bundle.cacheStatus).toBe('cached');
  expect(cached.bundle.citations).toEqual(fresh.bundle.citations);expect(cached.bundle.retrievedAt).toBe(fresh.bundle.retrievedAt);
});

it('rejects cached native citations as a new live Smoke verification',async()=>{
  const {provider}=transport(normal());const response=await provider.research({model:'claude-sonnet-5-5',input:'Mock',tools:[{type:'web_search',filters:{allowed_domains:['hse.gov.uk']}}]},signal());
  const parsed=readResponse(response);expect(parsed.annotations[0]).toMatchObject({provider:'anthropic_native',url});
  const report=await runProviderSmoke('search',()=>({create:vi.fn().mockResolvedValue({...response,fromCache:true})}));
  expect(report.status).not.toBe('PASS');expect(report).toMatchObject({searchState:'NOT_REQUESTED',realAPI:false});expect(report.parseWarnings).toContain('CACHED_EVIDENCE_NOT_LIVE');
});
