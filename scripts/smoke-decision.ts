import {readFile,mkdir,writeFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {runDecisionSmoke} from '../server/ai/decisionSmoke';
import {DecisionIntelligenceService,type SnapshotInput} from '../server/ai/DecisionIntelligenceService';
import {EvidenceResearchService} from '../server/ai/EvidenceResearchService';
import {handanKnowledge as currentKnowledge} from '../server/ai/handanKnowledge';
import {aiConfig} from '../server/ai/config';
import {safeDecisionDiagnostic} from '../server/ai/safeDecisionDiagnostic';
import {readResponse} from '../server/ai/OpenAIGateway';
import type {DecisionAnalysis} from '../src/types/intelligence';

// Default is a read-only preparation pass. Environment files and the real
// provider are loaded ONLY after the future operator supplies the explicit flag.
const allowReal=process.argv.includes('--allow-real-api'),index=process.argv.indexOf('--snapshot');
const snapshotFile=index>=0?process.argv[index+1]:'artifacts/phase2-4-2/smoke-snapshot.json';
if(!snapshotFile||path.extname(snapshotFile)!=='.json'||path.basename(snapshotFile).startsWith('.env'))throw new Error('请提供只读模拟快照 JSON 文件。');
const info=await stat(snapshotFile);if(info.size>2*1024*1024)throw new Error('模拟快照文件过大。');
let input:SnapshotInput;try{input=JSON.parse(await readFile(snapshotFile,'utf8'));}catch{throw new Error('快照不是有效JSON，未调用模型。');}
const knowledge=currentKnowledge(),{context}=await new DecisionIntelligenceService(undefined,{localKnowledge:knowledge}).world(input);
const {bundle}=await new EvidenceResearchService(knowledge).researchLocal(context,input.eventDescription??'');
let report:Record<string,unknown>={status:'PREPARED',REAL_API_VALIDATION:'PENDING',realAPI:false,logicalCalls:0,approved:false,executed:false,
  snapshotVersion:input.snapshotVersion,totalParticipants:context.totalParticipants,arrivedParticipants:context.arrivedParticipants,notArrived:context.totalParticipants-context.arrivedParticipants,
  evidenceStatus:bundle.status,evidenceSourceIds:bundle.localEvidence?.map(e=>e.sourceId)??[],excludedEvidence:bundle.admission?.filter(e=>e.status!=='VERIFIED').map(e=>({sourceId:e.sourceId,status:e.status})),missingCategories:bundle.missingCategories};
const outputIndex=process.argv.indexOf('--output-dir'),directory=outputIndex>=0?process.argv[outputIndex+1]:'artifacts/phase2-4-2';
if(!directory||!/^artifacts\/[a-zA-Z0-9_-]+$/.test(directory))throw new Error('诊断目录必须位于项目 artifacts 的单层子目录。');
await mkdir(directory,{recursive:true});let analysis:DecisionAnalysis|undefined,responseText:string|undefined,sensitiveValues:string[]=[];
if(allowReal){
  const dotenv=await import('dotenv');dotenv.config({quiet:true});
  const config=aiConfig();sensitiveValues=[config.apiKey];
  if(!config.apiKey)report={...report,status:'BLOCKED',REAL_API_VALIDATION:'BLOCKED',code:'missing_key',failureMessage:'未配置现有服务端密钥，未发送请求。'};
  else{
    // Exclusive ledger: a repeated command in the same acceptance directory must
    // never consume a second real request, even after a crash or failed output.
    await writeFile(path.join(directory,'real-ai-attempt.json'),JSON.stringify({startedAt:new Date().toISOString(),maximumLogicalCalls:1,retries:0,continuations:0,snapshotVersion:input.snapshotVersion}),{flag:'wx'});
    report={...report,...await runDecisionSmoke(input,undefined,{knowledge,onAnalysis:value=>{analysis=value;},onResponse:value=>{responseText=readResponse(value).text;}})};
  }
}
report=safeDecisionDiagnostic({...report,...(analysis?{analysis}:{}),...(responseText?{normalizedResponseText:responseText}:{})},sensitiveValues) as Record<string,unknown>;
const file=path.join(directory,`decision-smoke-${allowReal?'real':'prepared'}-${new Date().toISOString().replace(/[:.]/g,'-')}.json`);
await writeFile(file,JSON.stringify(report,null,2));
if(allowReal)await writeFile(path.join(directory,'real-ai-result.json'),JSON.stringify(report,null,2));
const {analysis:_analysis,normalizedResponseText:_text,...summary}=report;console.log(JSON.stringify(summary,null,2));
if(allowReal&&report.status!=='PASS')process.exitCode=1;
