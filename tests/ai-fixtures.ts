import { vi } from 'vitest';
import { SimulationEngine } from '../src/simulation/engine/SimulationEngine';
import { DEFAULT_CONFIG } from '../src/types/simulation';
import { checkpointVersion } from '../src/services/decision/scenarioContext';
import type { ResponseClient,ResponseEnvelope } from '../server/ai/OpenAIGateway';
import type { AnalysisDraftSchema } from '../src/types/intelligence';
import type { z } from 'zod';

export async function aiInput(engine=new SimulationEngine(DEFAULT_CONFIG)){
  if(engine.time===0&&!engine.rain)engine.step(70);
  const checkpoint=engine.exportCheckpoint();
  return {scenarioId:'campus',checkpoint,snapshotVersion:await checkpointVersion('campus',checkpoint)};
}
export function researchFixture():ResponseEnvelope{
  const text='官方指南指出应持续监测人群，并保持入口与出口通畅。\n研究论文讨论了并行服务与到达需求之间的关系。\n官方调查报告说明岗位沟通和人群监测存在局限。';
  return {id:'mock-research-response',model:'mock-model-only',status:'completed',usage:{input_tokens:12,output_tokens:18,total_tokens:30},output:[{type:'web_search_call',status:'completed'},{type:'message',content:[{type:'output_text',text,annotations:[
    {type:'url_citation',url:'https://policy.mofcom.gov.cn/claw/clawContent.shtml?id=100335',title:'Mock official guidance',start_index:28,end_index:28},
    {type:'url_citation',url:'https://pubmed.ncbi.nlm.nih.gov/12345/',title:'Mock original research',start_index:52,end_index:52},
    {type:'url_citation',url:'https://www.cma.gov.cn/zfxxgk/gknr/flfgbz/gz/202005/P020220628619411458474.pdf#page=8',title:'Mock official investigation',start_index:text.length,end_index:text.length},
  ]}]}]};
}
export function draftFixture():z.infer<typeof AnalysisDraftSchema>{
  const base={description:'结合现场约束审核后再安排执行。',objective:'缓解签到服务压力并保留通行空间。',rationale:'可以考虑，但效果取决于人员与设备就绪情况。',prerequisites:['需要核实人员、设备与通行条件。'],expectedEffects:['可能分担签到需求，具体结果须由引擎计算。'],risks:['可能增加岗位协调负担。'],failureConditions:['场地或人员条件发生变化时可能失效。'],sideEffects:['需要持续监测相邻区域的人流。'],evidenceIds:['ev-1','ev-2','ev-3']};
  return {status:'human_review_required',situationSummary:'室外签到关闭后，应结合室内需求与可用人员审核方案。',observedFacts:['由服务端覆盖为真实引擎事实。'],assumptions:['实际场地需要现场复核。'],unknowns:['当地应急预案尚未配置。'],causalHypotheses:['签到服务减少可能改变排队需求。'],decisionOptions:[
    {...base,decisionId:'second-lane',actionType:'add-lane',title:'启用备用室内签到通道',executable:true},
    {...base,decisionId:'entry-guide',actionType:'reassign',title:'调配主会场人员负责入口引导',executable:true},
    {...base,decisionId:'retain-current',actionType:'baseline',title:'维持当前安排并加强观察',executable:false},
  ],recommendedOptionId:'second-lane',recommendationRationale:'建议优先审核备用通道，仍需人工确认且不保证最优。',evidenceIds:['ev-1','ev-2','ev-3'],limitations:['外部指导不能替代当地官方预案。'],humanReviewRequired:true};
}
export function synthesisFixture(draft:unknown=draftFixture()):ResponseEnvelope{
  return {id:'mock-synthesis-response',model:'mock-model-only',status:'completed',usage:{input_tokens:40,output_tokens:60,total_tokens:100},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(draft),annotations:[]}]}]};
}
export function mockAI(draft:unknown=draftFixture(),research=researchFixture()){
  const create=vi.fn<ResponseClient['create']>().mockResolvedValueOnce(research).mockResolvedValueOnce(synthesisFixture(draft));
  return {create,client:{create} satisfies ResponseClient};
}
