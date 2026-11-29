import {runDecisionSmoke} from '../server/ai/decisionSmoke';
import {analysisModeLabel} from '../src/i18n/analysisMode';
import {KnowledgeMetadata} from '../src/components/KnowledgeMetadata';
import {CHINA_KNOWLEDGE} from '../src/services/knowledge/chinaCatalog';
import {currentEvidenceReview} from '../src/services/knowledge/currentReview';
import {afterAll,afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createHash,randomUUID} from 'node:crypto';
import {renderToStaticMarkup} from 'react-dom/server';
import {OpenAINextAnthropicProvider} from '../server/ai/OpenAINextAnthropicProvider';
import {aiConfig} from '../server/ai/config';
import {classifyError,responseCall,usageRecord,officialClient} from '../server/ai/OpenAIGateway';
import {handanKnowledge,HANDAN_KNOWLEDGE_MANIFEST} from '../server/ai/handanKnowledge';
import {LocalKnowledgeService} from '../server/ai/LocalKnowledgeService';
import {EvidenceValidator,evidenceAdmission} from '../server/ai/EvidenceValidator';
import {citationCandidates} from '../server/ai/citationCandidates';
import {EvidenceResearchService} from '../server/ai/EvidenceResearchService';
import {DecisionIntelligenceService} from '../server/ai/DecisionIntelligenceService';
import {buildDecisionContext} from '../server/ai/DecisionContext';
import {initialWorkspace,initialWorkspaceForPageLoad} from '../src/state/storage';
import {HANDAN_REGION,regionMatches} from '../src/services/knowledge/policy';
import {HandanKnowledgeAudit} from '../src/components/HandanKnowledgeAudit';
import {LocalEvidenceList} from '../src/components/LocalKnowledgePanel';
import type {LocalDocument,LocalCorpus} from '../src/types/localKnowledge';
import {aiInput} from './ai-fixtures';
import {engineeringClient} from './decision-integration-fixtures';
import audit from '../knowledge/handan-audit.json';

const dirs:string[]=[],secret='MOCK_REMEDIATION_ONLY_NEVER_REAL';
beforeEach(()=>{vi.stubEnv('OPENAI_NEXT_API_KEY',secret);vi.stubEnv('AI_PROVIDER','openai-next-anthropic');vi.stubEnv('AI_MODEL','claude-sonnet-5-5');vi.stubEnv('AI_BASE_URL','https://api.openai-next.com');vi.stubGlobal('fetch',()=>{throw new Error('Real network prohibited');});});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();});
afterAll(async()=>{for(const d of dirs)await rm(d,{recursive:true,force:true});});
const request={model:'claude-sonnet-5-5',input:'Mock-only decision'};
const native=(extra:Record<string,unknown>={})=>({id:'msg_mock',type:'message',role:'assistant',model:'claude-sonnet-5-5',stop_reason:'end_turn',content:[{type:'text',text:'仅供Mock验证的中文响应。'}],usage:{input_tokens:3,output_tokens:4},...extra});
const json=(body:unknown,status=200,headers:Record<string,string>={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
const provider=(fetcher:typeof fetch)=>new OpenAINextAnthropicProvider(aiConfig(),fetcher,0,{},0);
async function failure(fetcher:typeof fetch){try{await responseCall(provider(fetcher),request,new AbortController().signal);throw new Error('expected rejection');}catch(e){return classifyError(e);}}

describe('remediation provider diagnostics — Mock transport only',()=>{
 it.each([408,429,500,502,503,504])('retains exact upstream HTTP %s without retries or response bodies',async status=>{
   const f=vi.fn<typeof fetch>(async()=>json({error:{type:'api_error',message:secret+' sensitive thinking encrypted_content'}},status,{'request-id':'req_mock'}));
   const e=await failure(f);expect(e.transportDiagnostic).toMatchObject({httpStatus:status,providerRequestId:'req_mock',fetchAttempts:1,failureKind:'HTTP_ERROR',usage:'UNKNOWN',billing:'UNKNOWN'});
   expect(e.code).toBe(status===429?'rate_limit':[408,504].includes(status)?'timeout':'provider_error');expect(f).toHaveBeenCalledTimes(1);expect(JSON.stringify(e)).not.toContain(secret);
 });
 it('records the actual SDK 45-second timer and fetch abort without waiting in real time',async()=>{
   vi.useFakeTimers();let started=false;
   const p=provider(async(_u,init)=>{started=true;return new Promise((_resolve,reject)=>{init?.signal?.addEventListener('abort',()=>reject(new DOMException('secret','AbortError')),{once:true});});});
   const pending=p.analyze(request,new AbortController().signal).catch(classifyError);
   for(let n=0;n<30&&!started;n++)await vi.advanceTimersByTimeAsync(0);expect(started).toBe(true);
   await vi.advanceTimersByTimeAsync(45001);const e=await pending;
   expect(e).toMatchObject({code:'timeout',transportDiagnostic:{failureKind:'SDK_TIMEOUT',phaseAtFailure:'fetch_started',networkAbortObserved:true,httpStatus:null,callerAborted:false}});
 });
 it('keeps connection timeout evidence separate from a generic SDK timeout',async()=>{
   const e=await failure(async()=>{throw Object.assign(new TypeError('fetch failed'),{cause:{code:'UND_ERR_CONNECT_TIMEOUT'}});});
   expect(e.transportDiagnostic?.networkFailureKind).toBe('CONNECT_TIMEOUT');expect(e.transportDiagnostic?.httpStatus).toBeNull();
 });
 it('propagates caller cancellation to the real SDK fetch signal',async()=>{
   const controller=new AbortController();let signal:AbortSignal|null|undefined;
   const pending=responseCall(provider(async(_u,init)=>{signal=init?.signal;return new Promise((_r,reject)=>signal?.addEventListener('abort',()=>reject(new DOMException('','AbortError')),{once:true}));}),request,controller.signal).catch(classifyError);
   await vi.waitFor(()=>expect(signal).toBeDefined());controller.abort();const e=await pending;
   expect(signal?.aborted).toBe(true);expect(e).toMatchObject({code:'cancelled',transportDiagnostic:{callerAborted:true,networkAbortObserved:true,failureKind:'CALLER_ABORT'}});
 });
 it('rejects a late response even when a custom transport ignores cancellation',async()=>{
   const controller=new AbortController();let finish:(r:Response)=>void=()=>{},started=false;
   const pending=provider(async()=>{started=true;return new Promise(r=>{finish=r;});}).analyze(request,controller.signal).catch(classifyError);
   await vi.waitFor(()=>expect(started).toBe(true));controller.abort();finish(json(native()));
   expect(await pending).toMatchObject({code:'cancelled'});
 });
 it('preserves the legacy pre-aborted error code while explicitly recording unsent cancellation',async()=>{
   const c=new AbortController();c.abort();const f=vi.fn<typeof fetch>();
   const e=await provider(f).analyze(request,c.signal).catch(classifyError);expect(e).toMatchObject({transportDiagnostic:{fetchAttempts:0,failureKind:'CALLER_ABORT',callerAborted:true}});expect(f).not.toHaveBeenCalled();
 });
 it('keeps absent usage, billing and provider IDs unknown instead of zero',async()=>{
   const r=await provider(async()=>json(native({id:undefined,usage:undefined}))).analyze(request,new AbortController().signal);
   expect(r.usage).toBeNull();expect(r.transportDiagnostic).toMatchObject({providerRequestId:'NOT_AVAILABLE',responseId:'NOT_AVAILABLE',usage:'UNKNOWN',billing:'UNKNOWN'});expect(usageRecord([r],Date.now()).totalTokens).toBeNull();
 });
 it('retains only allowlisted transport identifiers and no sensitive response blocks',async()=>{
   const r=await provider(async()=>json(native({id:secret,content:[{type:'thinking',thinking:secret,signature:secret},{type:'text',text:'中文。'}]}),200,{'request-id':secret})).analyze(request,new AbortController().signal);
   const s=JSON.stringify(r.transportDiagnostic);expect(s).not.toContain(secret);for(const field of ['Authorization','thinking','signature','encrypted_content'])expect(s).not.toContain(field);expect(r.transportDiagnostic?.providerRequestId).toBe('NOT_AVAILABLE');
 });
 it('separates received headers from an invalid or truncated JSON body',async()=>{
   const e=await failure(async()=>new Response('{',{headers:{'content-type':'application/json','request-id':'req_body'}}));
   expect(e.transportDiagnostic).toMatchObject({httpStatus:200,providerRequestId:'req_body',phaseAtFailure:'headers_received',failureKind:'INVALID_RESPONSE'});
 });
});

const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
async function htmlFixture(){
 const root=await mkdtemp(path.join(tmpdir(),'whatif-remediation-'));dirs.push(root);await mkdir(path.join(root,'documents'));await mkdir(path.join(root,'originals'));
 const original='<html><body>Mock测试夹具，不是真实法规：第十五条学校预警接收。</body></html>',body='# 第十五条\nMock测试夹具：学校预警接收。\n';
 await writeFile(path.join(root,'originals/test.html'),original);await writeFile(path.join(root,'documents/test.md'),body);
 const doc:LocalDocument={sourceId:'mock-hd-current-2026',title:'Mock邯郸二〇二六版本测试资料',issuingOrganization:'Mock机构',sourceType:'local_regulation',jurisdiction:'CN',publishedAt:'2026-08-12',originalUrl:'https://www.hdrd.gov.cn/mock-only',filePath:'documents/test.md',sha256:sha(body),contentKind:'original_text',reviewStatus:'verified',reviewedBy:'Mock only',reviewedAt:'2026-11-29',metadata:{country:'China',region:HANDAN_REGION,legalStatus:'in_force',legalForce:'binding',applicability:'directly_applicable',linkStatus:'verified'},webProvenance:{carrier:'official_html',originalFile:'originals/test.html',originalSha256:sha(original),originalSize:Buffer.byteLength(original),fetchedAt:'2026-11-29T00:00:00.000Z',verificationStatus:'SOURCE_VERIFIED',versionStatus:'CURRENT',extractionStatus:'CONTENT_VERIFIED',articles:[{label:'第十五条',start:0,end:body.length}]}};
 const write=()=>writeFile(path.join(root,'manifest.json'),JSON.stringify({version:1,documents:[doc]}));await write();return {root,doc,body,write,k:new LocalKnowledgeService(root)};
}
describe('Handan knowledge applicability and original citation controls',()=>{
 it('uses the Handan revision in production composition while preserving historical manifests',async()=>{expect(handanKnowledge().manifestName).toBe(HANDAN_KNOWLEDGE_MANIFEST);const s=await readFile('server/app.ts','utf8');expect(s).toContain('localKnowledge:handanKnowledge()');expect((await handanKnowledge().load()).inventory.listedDocuments).toBe(7);});
 it('sets the actual default and migrates only an unspecified campus region without changing engine configuration',()=>{const data=initialWorkspace();expect(data.scenarios[0].region).toEqual(HANDAN_REGION);const old=structuredClone(data);delete old.scenarios[0].region;expect(initialWorkspaceForPageLoad(old).scenarios[0].region).toEqual(HANDAN_REGION);expect(initialWorkspaceForPageLoad(old).scenarios[0].config).toEqual(data.scenarios[0].config);});
 it('does not overwrite an explicitly selected region during page reload',()=>{const d=initialWorkspace();d.scenarios[0].region={code:'CN-31',name:'上海市',level:'province'};expect(initialWorkspaceForPageLoad(d).scenarios[0].region?.code).toBe('CN-31');});
 it('filters geography national to Hebei to Handan, excluding unrelated jurisdictions',()=>{expect(regionMatches(null,HANDAN_REGION)).toBe(true);expect(regionMatches({code:'CN-13',name:'河北省',level:'province'},HANDAN_REGION)).toBe(true);expect(regionMatches(HANDAN_REGION,HANDAN_REGION)).toBe(true);expect(regionMatches({code:'CN-44',name:'广东省',level:'province'},HANDAN_REGION)).toBe(false);});
 it('admits a fully verified 2026 HTML fixture with real article anchors and no fabricated PDF page',async()=>{const {k}=await htmlFixture(),c=await k.load(),h=k.search(c,'学校预警',HANDAN_REGION);expect(h).toHaveLength(1);expect(evidenceAdmission(h[0]).status).toBe('VERIFIED');const refs=citationCandidates(h,c);expect(refs[0]).toMatchObject({pageNumber:null,clause:'第十五条'});expect(()=>new EvidenceValidator().detailedReferences(refs,h,c)).not.toThrow();});
 it('rejects an old article number rather than silently relabelling a current quote',async()=>{const {k}=await htmlFixture(),c=await k.load(),h=k.search(c,'学校',HANDAN_REGION),refs=citationCandidates(h,c);refs[0].clause='第十九条';expect(()=>new EvidenceValidator().detailedReferences(refs,h,c)).toThrow();});
 it('does not permit a fake PDF page on an HTML citation',async()=>{const {k}=await htmlFixture(),c=await k.load(),h=k.search(c,'学校',HANDAN_REGION),refs=citationCandidates(h,c);refs[0].pageNumber=1;expect(()=>new EvidenceValidator().detailedReferences(refs,h,c)).toThrow();});
 it('rejects changed original HTML even if the body itself is unchanged',async()=>{const {k,root}=await htmlFixture();await writeFile(path.join(root,'originals/test.html'),'<html>tampered</html>');expect((await k.load()).documents).toHaveLength(0);});
 it('rejects changed extracted body SHA256',async()=>{const {k,root}=await htmlFixture();await writeFile(path.join(root,'documents/test.md'),'tampered');expect((await k.load()).documents).toHaveLength(0);});
 it('rejects invalid article offsets and incomplete article maps',async()=>{const {k,doc,write}=await htmlFixture();doc.webProvenance!.articles[0].end--;await write();expect((await k.load()).documents).toHaveLength(0);});
 it.each(['expired','draft','repealed'] as const)('does not retrieve a %s legal document',async legalStatus=>{const {k,doc,write}=await htmlFixture();doc.metadata.legalStatus=legalStatus;await write();expect(k.search(await k.load(),'学校',HANDAN_REGION)).toHaveLength(0);});
 it('excludes unknown versions and source-unverified HTML from effective evidence',async()=>{const {k,doc,write}=await htmlFixture();doc.webProvenance!.versionStatus='UNKNOWN';await write();expect(evidenceAdmission(k.search(await k.load(),'学校',HANDAN_REGION)[0]).status).toBe('VERSION_UNVERIFIED');doc.webProvenance!.verificationStatus='SOURCE_UNVERIFIED';await write();expect((await k.load()).documents).toHaveLength(0);});
 it('keeps both Handan filing entries metadata-only without invented dates or full text',()=>{for(const id of ['hd-warning-dissemination-2026','hd-weather-defense-notice-2026']){const r=audit.sources.find(s=>s.sourceId===id)!;expect(r.legalStatus).toBe('METADATA_ONLY');expect(r.fullTextObtained).toBe(false);expect(r.effectiveFrom).toBeNull();expect(r.decisionAdmitted).toBe(false);}});
 it('does not mistake the Hebei amendment decision for the consolidated rainstorm rule',()=>{const r=audit.sources.find(s=>s.sourceId==='hb-rainstorm-defense-current')!;expect(r.fullTextObtained).toBe(false);expect(r.decisionAdmitted).toBe(false);expect(r.amendmentHistory).toHaveLength(1);});
 it('preserves the national 2026 amendment separately and links article 29 to the old law',async()=>{const c=await handanKnowledge().load(),a=c.documents.find(d=>d.sourceId==='cn-emergency-law-amendment-2026')!;expect(a.body).toContain('省级以上人民政府有关部门');expect(a.body).toContain('本决定自公布之日起施行');expect(audit.sources.find(s=>s.sourceId===a.sourceId)!.amendmentHistory[0]).toMatchObject({relatedSourceId:'cn-emergency-law-2024',article:'第二十九条'});expect(c.documents.some(d=>d.sourceId==='cn-emergency-law-2024')).toBe(false);});
 it('never treats a draft hearing as promulgation or admission',()=>{const r=audit.sources.find(s=>s.sourceId==='hd-school-safety-draft-2026')!;expect(r.legalStatus).toBe('DRAFT_ONLY');expect(r.currentValidityConfirmed).toBe(false);expect(r.decisionAdmitted).toBe(false);});
 it('retrieves the real 27-article Hebei body but explicitly withholds current legal admission',async()=>{const k=handanKnowledge(),c=await k.load(),h=k.search(c,'气象信息 预警 学校',HANDAN_REGION,12).find(h=>h.sourceId==='hb-meteorological-information-2024')!;expect(h).toBeDefined();expect(h.webProvenance?.articles).toHaveLength(27);expect(evidenceAdmission(h).status).toBe('VERSION_UNVERIFIED');expect(h.pdfPages).toBeUndefined();});
 it('refuses fabricated quotations and nonexistent source IDs',async()=>{const {k}=await htmlFixture(),c=await k.load(),h=k.search(c,'学校',HANDAN_REGION),v=new EvidenceValidator();expect(()=>v.localReferences(['missing'],[{sourceId:'missing',quote:'学校'}],h)).toThrow();expect(()=>v.localReferences([h[0].sourceId],[{sourceId:h[0].sourceId,quote:'伪造已经安全'}],h)).toThrow();});
 it('shows metadata and HTML carrier boundaries in Chinese',async()=>{const markup=renderToStaticMarkup(<HandanKnowledgeAudit/>);expect(markup).toContain('草案动态，不作现行依据');expect(markup).toContain('邯政办规');const {k}=await htmlFixture(),c=await k.load();expect(renderToStaticMarkup(<LocalEvidenceList hits={k.search(c,'学校',HANDAN_REGION)}/>)).toContain('无 PDF 页码');});
});

describe('decision completeness and unavailable facts — pure Mock',()=>{
 async function setup(){const i={...await aiInput(),requestId:randomUUID(),simulationId:randomUUID(),region:HANDAN_REGION,snapshotSequence:1,snapshotTimestamp:'2026-11-29T00:00:00.000Z',paused:true,eventDescription:'暴雨导致室外签到关闭，核实预警和备用通道。'},k=handanKnowledge(),service=new DecisionIntelligenceService(()=>engineeringClient(),{localKnowledge:k}),{engine,context:base}=await service.world(i),c=await k.load(),context=buildDecisionContext(engine,base,c.inventory.revision,i);return {i,k,service,c,context,engine};}
 it('explicitly marks missing school plans, warning reception and real-world measures unavailable',async()=>{const {context}=await setup();expect(context.warningReception).toEqual({officialWarning:'unavailable',staffReceived:'unavailable',transmissionDelay:'unavailable',schoolEmergencyPlan:'unavailable'});expect(context.unavailableFields).toContain('realWaitingTime');expect(context.unavailableFields).toContain('realAccidentProbability');});
 it('uses real queue states and separates targets, readiness and rehearsal weather',async()=>{const {context,engine}=await setup();expect(context.people.queued).toBe(engine.snapshot().agents.filter(a=>a.role==='attendee'&&a.state==='queue').length);expect(context.weather.source).toBe('local_rehearsal_script');expect(context.people.totalAgents).toBe(210);expect(context.serviceState.find(s=>s.id==='extra')).toMatchObject({ready:false,enabled:false});});
 it('excludes all newly unresolved sources from the effective bundle',async()=>{const {k,c,context}=await setup(),r=await new EvidenceResearchService(k).researchLocal(context,'学校 气象 预警 暴雨 应急',c);expect(r.bundle.localEvidence?.every(h=>!h.webProvenance)).toBe(true);expect(r.bundle.evidence.some(e=>e.region&&e.region.code.startsWith('CN-44'))).toBe(false);});
 it('refuses to recommend executable options when no local evidence is available',async()=>{const {i,service}=await setup();const empty:LocalCorpus={documents:[],inventory:{status:'not_imported',indexOnlyCount:12,listedDocuments:0,readableDocuments:0,usableDocuments:0,revision:'empty',issues:[]}};vi.spyOn(service.localKnowledge,'load').mockResolvedValue(empty);await expect(service.analyze(i)).rejects.toMatchObject({code:'invalid_output'});expect(service.progress(i.requestId)?.state).not.toBe('READY_FOR_REVIEW');});
 it('completes Handan Mock analysis, one-time approval and a validated engine receipt',async()=>{const {i,service}=await setup();const a=await service.analyze(i);expect(a.context?.region).toEqual(HANDAN_REGION);expect(a.mode).toBe('LIVE_AI');const o=a.decisionOptions.find(o=>o.executable)!;const bound={...i,contextHash:a.contextHash};const approval=await service.validate(bound,a.analysisId,o.decisionId);expect(approval.ok).toBe(true);const receipt=await service.apply(bound,a.analysisId,o.decisionId,approval.validationToken!,true,'Mock审核员');expect(receipt.changes).toBeDefined();await expect(service.apply(bound,a.analysisId,o.decisionId,approval.validationToken!,true,'Mock审核员')).rejects.toBeDefined();});
});

 it('labels a Mock model as testing rather than real Claude while retaining the verified business contract',()=>{expect(analysisModeLabel({mode:'LIVE_AI',usage:{model:'MOCK_TEST_ONLY'}} as never)).toBe('模拟测试分析（Mock，非真实 AI）');expect(analysisModeLabel({mode:'LIVE_AI',usage:{model:'claude-sonnet-5-5'}} as never)).toContain('实时');});
 it('does not call the entire emergency response law expired when displaying a superseded original',()=>{const item=currentEvidenceReview(CHINA_KNOWLEDGE.find(x=>x.evidenceId==='cn-emergency-law-2024')!);const html=renderToStaticMarkup(<KnowledgeMetadata item={item}/>);expect(html).toContain('不代表整部法律失效');expect(html).toContain('版本被修正日期');expect(html).not.toContain('已失效、废止或尚为草案');});

 it('persists safe transport diagnostics in a failed smoke report using only a Mock factory',async()=>{
   const i={...await aiInput(),simulationId:randomUUID(),region:HANDAN_REGION,snapshotSequence:1,snapshotTimestamp:'2026-11-29T00:00:00.000Z',paused:true,eventDescription:'校园暴雨，核验签到。'};
   const r=await runDecisionSmoke(i,()=>provider(async()=>json({error:{type:'api_error',message:secret}},504,{'request-id':'req_mock_support'})),{knowledge:handanKnowledge()});
   expect(r.transportDiagnostic).toMatchObject({httpStatus:504,providerRequestId:'req_mock_support',fetchAttempts:1,billing:'UNKNOWN'});expect(r.approved).toBe(false);expect(r.executed).toBe(false);expect(JSON.stringify(r)).not.toContain(secret);
 });

 it('does not automatically replay a production decision after a retryable HTTP failure',async()=>{
   const f=vi.fn<typeof fetch>(async()=>json({error:{type:'api_error',message:'Mock retryable error'}},503));vi.stubGlobal('fetch',f);
   await expect(responseCall(officialClient(),request,new AbortController().signal)).rejects.toMatchObject({code:'provider_error',transportDiagnostic:{httpStatus:503,fetchAttempts:1}});expect(f).toHaveBeenCalledTimes(1);
 });

 it('does not retrieve an expired file despite a stale in_force metadata label',async()=>{const {k,doc,write}=await htmlFixture();doc.metadata.expiresAt='2020-01-01';await write();expect(k.search(await k.load(),'学校',HANDAN_REGION)).toHaveLength(0);});
 it('keeps PDF page checks mandatory after adding the HTML carrier',async()=>{const k=handanKnowledge(),c=await k.load(),h=k.search(c,'学校 预警 暴雨',HANDAN_REGION,12).filter(h=>evidenceAdmission(h).status==='VERIFIED'),refs=citationCandidates(h,c);expect(refs.length).toBeGreaterThan(0);refs[0].pageNumber=null;expect(()=>new EvidenceValidator().detailedReferences(refs,h,c)).toThrow();});
