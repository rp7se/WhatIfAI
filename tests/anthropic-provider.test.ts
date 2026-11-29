import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { z } from 'zod';
import type { Message } from '@anthropic-ai/sdk/resources/messages';
import { OpenAINextAnthropicProvider,normalizeMessages,providerStatus } from '../server/ai/OpenAINextAnthropicProvider';
import { aiConfig } from '../server/ai/config';
import { providerSchema } from '../server/ai/providerSchema';
import { officialClient,readResponse,responseCall } from '../server/ai/OpenAIGateway';
import type { ProviderRequest } from '../server/ai/AIProvider';
import { NativeSearchDecisionService as DecisionIntelligenceService } from './native-search-service';
import { EvidenceResearchService } from '../server/ai/EvidenceResearchService';
import { scenarioContext } from '../src/services/decision/scenarioContext';
import { SimulationEngine } from '../src/simulation/engine/SimulationEngine';
import { DEFAULT_CONFIG } from '../src/types/simulation';
import { AnalysisDraftSchema } from '../src/types/intelligence';
import { runProviderSmoke } from '../server/ai/providerSmoke';
import { aiInput,draftFixture,researchFixture } from './ai-fixtures';

const signal=()=>AbortSignal.timeout(5000);
const request:ProviderRequest={model:'claude-sonnet-5-5',instructions:'简体中文',input:'仅为协议 Mock 测试',max_output_tokens:256};
const searchRequest:ProviderRequest={...request,tools:[{type:'web_search',filters:{allowed_domains:['hse.gov.uk','gov.uk']}}],tool_choice:'required'};
const native=(content:unknown[]=[{type:'text',text:'模拟响应'}],stop='end_turn',id='native-test')=>({id,type:'message',role:'assistant',model:'claude-sonnet-5-5',content,stop_reason:stop,usage:{input_tokens:12,output_tokens:18,cache_creation_input_tokens:2,cache_read_input_tokens:3}});
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','retry-after':'0'}});
function transport(...values:unknown[]){
  let i=0;
  const fetcher=vi.fn<typeof fetch>(async()=>json(values[Math.min(i++,values.length-1)]));
  return {fetcher,provider:new OpenAINextAnthropicProvider(aiConfig(),fetcher)};
}
const body=(fetcher:ReturnType<typeof transport>['fetcher'],i=0)=>JSON.parse(String(fetcher.mock.calls[i][1]?.body));
function researchNative(){
  const research=researchFixture();
  const message=research.output[1] as {content:{text:string;annotations:{url:string;title:string}[]}[]};
  const annotations=message.content[0].annotations;
  return native([
    {type:'server_tool_use',id:'search-1',name:'web_search',input:{query:'mock query'}},
    {type:'web_search_tool_result',tool_use_id:'search-1',content:annotations.map((c,i)=>({type:'web_search_result',url:c.url,title:c.title,encrypted_content:`encrypted-${i}`,page_age:null}))},
    ...annotations.map((c,i)=>({type:'text',text:'原生搜索中文说明。',citations:[{type:'web_search_result_location',url:c.url,title:c.title,encrypted_index:`encrypted-index-${i}`,cited_text:'原生引用的来源段落。'}]})),
  ]);
}
beforeEach(()=>{
  vi.stubEnv('OPENAI_NEXT_API_KEY',`mock-only-${expect.getState().currentTestName}`);
  vi.stubEnv('AI_MODEL','claude-sonnet-5-5');vi.stubEnv('AI_PROVIDER','openai-next-anthropic');vi.stubEnv('AI_BASE_URL','https://api.openai-next.com');
  vi.stubGlobal('fetch',vi.fn(()=>{throw new Error('Real network forbidden in tests');}));
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();});

describe('native Messages adapter (all network responses mocked)',()=>{
  it('initializes without requests and never marks an untested key LIVE',()=>{
    const factory=vi.fn<typeof fetch>();const p=new OpenAINextAnthropicProvider(aiConfig(),factory);
    expect(factory).not.toHaveBeenCalled();expect(p.getStatus()).toMatchObject({configured:true,mode:'LOCAL_DEMO',providerReachable:null,availability:'not_verified',search:{gatewayCapability:'not_verified'}});
  });
  it('missing key rejects before SDK initialization and ignores legacy official key',()=>{
    vi.stubEnv('OPENAI_NEXT_API_KEY','');vi.stubEnv('OPENAI_API_KEY','legacy-must-not-activate');
    expect(()=>officialClient()).toThrow(/未配置/);expect(providerStatus()).toMatchObject({configured:false,mode:'LOCAL_DEMO'});
  });
  it.each(['model','provider','baseURL'] as const)('rejects unexpected %s before network',key=>{
    expect(()=>new OpenAINextAnthropicProvider({...aiConfig(),[key]:'wrong-value'})).toThrow(/仅支持/);
  });
  it('pins exact model, base URL, Messages path, Bearer and version with no x-api-key',async()=>{
    vi.stubEnv('ANTHROPIC_API_KEY','must-not-be-sent');
    const {provider,fetcher}=transport(native());await provider.analyze(request,signal());
    const [url,init]=fetcher.mock.calls[0],headers=new Headers(init?.headers);
    expect(String(url)).toBe('https://api.openai-next.com/v1/messages');expect(headers.get('authorization')).toBe(`Bearer ${aiConfig().apiKey}`);
    expect(headers.has('x-api-key')).toBe(false);expect(headers.get('anthropic-version')).toBe('2023-06-01');
    expect(body(fetcher)).toMatchObject({model:'claude-sonnet-5-5',system:'简体中文',max_tokens:256,messages:[{role:'user',content:request.input}],stream:false});
  });
  it('maps multiple text blocks and real usage including cached input tokens',async()=>{
    const {provider}=transport(native([{type:'text',text:'甲'},{type:'text',text:'乙'}]));const result=await provider.analyze(request,signal());
    expect(readResponse(result).text).toBe('甲乙');expect(result.usage).toEqual({input_tokens:17,output_tokens:18,total_tokens:35});
    expect(provider.getStatus()).toMatchObject({mode:'LIVE_AI',providerReachable:true,search:{gatewayCapability:'not_verified'}});
  });
  it('does not forward Responses parameters and uses output_config.format',async()=>{
    const {provider,fetcher}=transport(native([{type:'text',text:'{"answer":"中文"}'}]));
    await provider.analyze({...request,store:false,reasoning:{effort:'medium'},text:{format:{type:'json_schema',name:'schema',strict:true,schema:{type:'object',properties:{answer:{type:'string',minLength:2}},required:['answer'],additionalProperties:false}}}},signal());
    const sent=body(fetcher);expect(sent).not.toHaveProperty('store');expect(sent).not.toHaveProperty('reasoning');expect(sent).not.toHaveProperty('text');expect(sent).not.toHaveProperty('max_output_tokens');
    expect(sent.output_config.format).toMatchObject({type:'json_schema',schema:{required:['answer'],additionalProperties:false}});expect(sent.output_config.format.schema.properties.answer).not.toHaveProperty('minLength');
  });
  it('preserves original schema, nullable anyOf, refs and required while moving unsupported constraints to descriptions',()=>{
    const original={type:'object',additionalProperties:false,required:['minimum','name','list','nullable'],properties:{minimum:{type:'number',minimum:1,maximum:5},name:{type:'string',pattern:'^[a-z]+$',maxLength:4},list:{type:'array',items:{$ref:'#/$defs/value'},minItems:2,maxItems:3},nullable:{anyOf:[{$ref:'#/$defs/value'},{type:'null'}]}},$defs:{value:{type:'string',minLength:2}}};
    const copy=structuredClone(original),converted=providerSchema(original);
    expect(original).toEqual(copy);expect(converted.required).toEqual(original.required);expect(converted.$defs).toEqual({value:{type:'string',description:expect.stringContaining('minLength')}});
    expect((converted.properties as typeof original.properties).nullable).toEqual(original.properties.nullable);
    expect((converted.properties as typeof original.properties).minimum).not.toHaveProperty('minimum');
    expect(()=>providerSchema({type:'object',properties:{}})).toThrow(/未声明/);
  });
  it('requests native web search, allowed domains and auto even when the historical caller asks required',async()=>{
    const {provider,fetcher}=transport(researchNative());await provider.research(searchRequest,signal());const sent=body(fetcher);
    expect(sent.tools).toEqual([{type:'web_search_20250305',name:'web_search',max_uses:3,allowed_domains:['hse.gov.uk','gov.uk']}]);expect(sent.tool_choice).toEqual({type:'auto'});expect(sent).not.toHaveProperty('output_config');
  });
  it('extracts only native citations paired with actual server search results',async()=>{
    const {provider}=transport(researchNative());const response=await provider.research(searchRequest,signal()),parsed=readResponse(response);
    expect(parsed.annotations).toHaveLength(3);expect(parsed.annotations[0]).toMatchObject({provider:'anthropic_native',cited_text:'原生引用的来源段落。',url:'https://policy.mofcom.gov.cn/claw/clawContent.shtml?id=100335'});
    expect(provider.getStatus().search).toMatchObject({gatewayCapability:'verified',lastRequestSucceeded:true});
  });
  it('does not guess URLs from prose or accept fabricated citation URLs',async()=>{
    const value=researchNative();value.content.push({type:'text',text:'https://www.hse.gov.uk/fabricated',citations:[{type:'web_search_result_location',url:'https://www.hse.gov.uk/fabricated',title:'伪造',encrypted_index:'x',cited_text:'不能接受'}]});
    const {provider}=transport(value);expect(readResponse(await provider.research(searchRequest,signal())).annotations).toHaveLength(3);
  });
  it('continues pause_turn with all assistant blocks unchanged including encrypted fields',async()=>{
    const first=researchNative();first.stop_reason='pause_turn';first.content.push({type:'redacted_thinking',data:'encrypted-thinking'});
    const final=native([{type:'text',text:'检索完成。'}],'end_turn','continued');const {provider,fetcher}=transport(first,final);
    const result=await provider.research(searchRequest,signal());expect(fetcher).toHaveBeenCalledTimes(2);expect(body(fetcher,1).messages[1]).toEqual({role:'assistant',content:first.content});expect(result.responseIds).toEqual(['native-test','continued']);expect(result.usage?.total_tokens).toBe(70);
  });
  it('bounds pause_turn at two continuations and never loops indefinitely',async()=>{
    const first=researchNative();first.stop_reason='pause_turn';const {provider,fetcher}=transport(first);
    await expect(provider.research(searchRequest,signal())).rejects.toMatchObject({code:'LIVE_SEARCH_UNAVAILABLE'});expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it('rejects an unrequested client tool without executing it',async()=>{
    const {provider}=transport(native([{type:'tool_use',id:'tool',name:'mutate_world',input:{}}],'tool_use'));
    await expect(provider.analyze(request,signal())).rejects.toMatchObject({code:'invalid_output'});
  });
  it('reports LIVE_SEARCH_UNAVAILABLE when the model does not search',async()=>{
    const {provider}=transport(native());await expect(provider.research(searchRequest,signal())).rejects.toMatchObject({code:'LIVE_SEARCH_UNAVAILABLE'});
    expect(provider.getStatus()).toMatchObject({mode:'LOCAL_DEMO',search:{gatewayCapability:'unavailable',lastRequestSucceeded:false}});
  });
  it('reports unsupported gateway tool and native tool-result errors explicitly',async()=>{
    const fetcher=vi.fn<typeof fetch>(async()=>json({type:'error',error:{type:'invalid_request_error',message:'tools unsupported'}},400));
    await expect(responseCall(new OpenAINextAnthropicProvider(aiConfig(),fetcher),searchRequest,signal())).rejects.toMatchObject({code:'LIVE_SEARCH_UNAVAILABLE'});
    const failure=native([{type:'server_tool_use',id:'s',name:'web_search',input:{}},{type:'web_search_tool_result',tool_use_id:'s',content:{type:'web_search_tool_result_error',error_code:'unavailable'}},{type:'text',text:'工具不可用'}]);
    await expect(transport(failure).provider.research(searchRequest,signal())).rejects.toMatchObject({code:'LIVE_SEARCH_UNAVAILABLE'});
  });
  it('accepts genuine empty search results as insufficient evidence, not fabricated sources',async()=>{
    const value=native([{type:'server_tool_use',id:'s',name:'web_search',input:{}},{type:'web_search_tool_result',tool_use_id:'s',content:[]},{type:'text',text:'没有搜索结果。'}]);
    const response=await transport(value).provider.research(searchRequest,signal());expect(readResponse(response).annotations).toEqual([]);
  });
  it.each([[401,'invalid_key'],[429,'rate_limit']] as const)('sanitizes native HTTP %s errors',async(status,code)=>{
    const fetcher=vi.fn<typeof fetch>(async()=>json({type:'error',error:{type:'authentication_error',message:'private-upstream-details'}},status));
    const pending=responseCall(new OpenAINextAnthropicProvider(aiConfig(),fetcher),request,signal());await expect(pending).rejects.toMatchObject({code});
    try{await pending;}catch(e){expect((e as Error).message).not.toContain('private-upstream-details');}expect(fetcher.mock.calls.length).toBeLessThanOrEqual(2);
  });
  it('classifies an aborted native SDK request as timeout',async()=>{
    const fetcher=vi.fn<typeof fetch>(async()=>{throw new DOMException('private-timeout','AbortError');});const aborted=new AbortController();aborted.abort();
    await expect(responseCall(new OpenAINextAnthropicProvider(aiConfig(),fetcher),request,aborted.signal)).rejects.toMatchObject({code:'timeout'});
  });
  it.each([['max_tokens','incomplete'],['refusal','refusal'],['stop_sequence','invalid_output']] as const)('rejects stop_reason %s',async(stop,code)=>{
    await expect(transport(native(undefined,stop)).provider.analyze(request,signal())).rejects.toMatchObject({code});
  });
  it('rejects malformed envelopes, wrong models and empty text',async()=>{
    for(const value of [{content:[]},{...native(),model:'other-model'},native([])])await expect(transport(value).provider.analyze(request,signal())).rejects.toMatchObject({code:'invalid_output'});
  });
});

describe('existing evidence and approval pipeline through native adapter',()=>{
  const setup=(draft:unknown=draftFixture())=>transport(researchNative(),native([{type:'text',text:JSON.stringify(draft)}],'end_turn','synthesis'));
  it('produces the unchanged DecisionAnalysis and retains human confirmation and actual engine execution',async()=>{
    const {provider,fetcher}=setup(),service=new DecisionIntelligenceService(()=>provider),input=await aiInput();const analysis=await service.analyze(input);
    expect(analysis.mode).toBe('LIVE_AI');expect(analysis.evidenceBundle.evidence).toHaveLength(3);expect(analysis.humanReviewRequired).toBe(true);expect(analysis.usage.model).toBe('claude-sonnet-5-5');
    expect(body(fetcher,1).output_config.format.type).toBe('json_schema');expect(body(fetcher,1)).not.toHaveProperty('tools');
    const option=analysis.decisionOptions.find(o=>o.actionType==='add-lane')!,validation=await service.validate(input,analysis.analysisId,option.decisionId);
    await expect(service.apply(input,analysis.analysisId,option.decisionId,validation.validationToken!,false,'本机')).rejects.toMatchObject({code:'confirmation_required'});
    const receipt=await service.apply(input,analysis.analysisId,option.decisionId,validation.validationToken!,true,'本机');expect(receipt.checkpoint.frame.extraLane).toBe(true);expect(receipt.afterMetrics).toEqual(SimulationEngine.fromCheckpoint(receipt.checkpoint).metrics());
  });
  it('keeps original Zod string/array constraints despite provider schema conversion',async()=>{
    const draft=draftFixture();draft.situationSummary='中'.repeat(1401);expect(AnalysisDraftSchema.safeParse(draft).success).toBe(false);
    await expect(new DecisionIntelligenceService(()=>setup(draft).provider).analyze(await aiInput())).rejects.toMatchObject({code:'invalid_output'});
    const schema=providerSchema(z.toJSONSchema(AnalysisDraftSchema));expect(schema.properties).toBeDefined();
  });
  it('rejects invalid JSON, unknown evidence IDs and unsupported model actions',async()=>{
    const input=await aiInput(),invalid=transport(researchNative(),native([{type:'text',text:'not json'}]));await expect(new DecisionIntelligenceService(()=>invalid.provider).analyze(input)).rejects.toMatchObject({code:'invalid_output'});
    const bad=draftFixture();bad.decisionOptions[0].evidenceIds=['invented'];await expect(new DecisionIntelligenceService(()=>setup(bad).provider).analyze(input)).rejects.toMatchObject({code:'invalid_output'});
    const unsupported={...draftFixture(),decisionOptions:draftFixture().decisionOptions.map((o,i)=>i===0?{...o,actionType:'execute-code'}:o)};await expect(new DecisionIntelligenceService(()=>setup(unsupported).provider).analyze(input)).rejects.toMatchObject({code:'invalid_output'});
  });
  it('rejects changed snapshots and expired one-time human approvals',async()=>{
    const service=new DecisionIntelligenceService(()=>setup().provider),input=await aiInput(),a=await service.analyze(input),v=await service.validate(input,a.analysisId,'second-lane');
    const e=SimulationEngine.fromCheckpoint(input.checkpoint);e.step(1);const changed=await aiInput(e);await expect(service.validate(changed,a.analysisId,'second-lane')).rejects.toMatchObject({code:'stale_snapshot'});
    vi.useFakeTimers();vi.advanceTimersByTime(120001);await expect(service.apply(input,a.analysisId,'second-lane',v.validationToken!,true,'本机')).rejects.toMatchObject({code:'expired_approval'});
  });
  it('labels evidence caches and offers stale evidence read-only if a fresh search fails',async()=>{
    const {provider,fetcher}=transport(researchNative(),native()),research=new EvidenceResearchService(),engine=new SimulationEngine(DEFAULT_CONFIG);engine.step(70);const context=scenarioContext(engine,'campus','v');
    const first=await research.research(context,provider,'namespace',signal());expect(first.bundle.cacheStatus).toBe('fresh');
    const cached=await research.research(context,provider,'namespace',signal());expect(cached.bundle.cacheStatus).toBe('cached');expect(fetcher).toHaveBeenCalledTimes(1);
    vi.useFakeTimers();vi.advanceTimersByTime(600001);
    await expect(research.research(context,provider,'namespace',signal())).rejects.toMatchObject({code:'LIVE_SEARCH_UNAVAILABLE',cachedEvidence:{cacheStatus:'cached',retrievedAt:first.bundle.retrievedAt}});
  });
  it('does not create a client for either manual smoke command when no key is configured',async()=>{
    vi.stubEnv('OPENAI_NEXT_API_KEY','');const factory=vi.fn(()=>{throw new Error('must not create client');});
    expect(await runProviderSmoke('basic',factory)).toMatchObject({status:'BLOCKED',realAPI:false,logicalCalls:0});expect(await runProviderSmoke('search',factory)).toMatchObject({status:'BLOCKED',realAPI:false,logicalCalls:0});expect(factory).not.toHaveBeenCalled();
  });
  it('keeps basic smoke independent from search and never infers gateway search support from text',async()=>{
    const {provider}=transport(native());const basic=await runProviderSmoke('basic',()=>provider);expect(basic.status).toBe('PASS');expect(basic.searchCalls).toBe(0);expect(provider.getStatus().search.gatewayCapability).toBe('not_verified');
    expect(await runProviderSmoke('search',()=>provider)).toMatchObject({status:'BLOCKED',code:'LIVE_SEARCH_UNAVAILABLE'});
  });
});
