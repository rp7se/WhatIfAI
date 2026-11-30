import type { ResponseCreateParamsNonStreaming } from 'openai/resources/responses/responses';
import type { UsageRecord } from '../../src/types/intelligence';
import { gptConfig } from './config';
import { OpenAINextAnthropicProvider } from './OpenAINextAnthropicProvider';
import { AIServiceError,type ResponseClient,type ResponseEnvelope } from './AIProvider';
export { AIServiceError,type ResponseClient,type ResponseEnvelope } from './AIProvider';

export function officialClient():ResponseClient{
  // A timeout can leave billable upstream work running. Decisions are never
  // automatically replayed; a new explicit user request is required.
  return new OpenAINextAnthropicProvider(undefined,undefined,2,{},0);
}
export function classifyError(error:unknown):AIServiceError {
  if(error instanceof AIServiceError)return error;
  const e=error as {status?:number;name?:string;searchDiagnostics?:AIServiceError['searchDiagnostics'];transportDiagnostic?:AIServiceError['transportDiagnostic']};
  const attach=(result:AIServiceError)=>{result.searchDiagnostics=e?.searchDiagnostics;result.transportDiagnostic=e?.transportDiagnostic;return result;};
  if(e?.status===401)return attach(new AIServiceError('invalid_key','OpenAI Next 密钥无效或已失效，请在服务端更新配置。',502));
  if(e?.status===403||e?.status===404)return attach(new AIServiceError('model_unavailable',`当前账户无权访问模型 ${gptConfig().model}，或该模型不存在，请检查 OpenAI Next 账户权限。`,502));
  if(e?.status===429)return attach(new AIServiceError('rate_limit','OpenAI Next 请求受到速率或额度限制，请稍后重试。',429,true));
  if(e?.transportDiagnostic?.abortKind==='DEADLINE'||e?.transportDiagnostic?.failureKind==='SIGNAL_TIMEOUT'||e?.transportDiagnostic?.failureKind==='SDK_TIMEOUT'||(e?.transportDiagnostic?.networkAbortObserved&&!e?.transportDiagnostic?.callerAborted))return attach(new AIServiceError('timeout','AI 请求在客户端超时，未应用决策；上游是否完成及是否计费未知。',504,true));
  if(e?.transportDiagnostic?.callerAborted&&e.transportDiagnostic.fetchAttempts>0)return attach(new AIServiceError('cancelled','AI 请求已取消，未接受迟到响应，未应用任何决策。',499));
  if(e?.status===408||e?.status===504)return attach(new AIServiceError('timeout',`AI 服务返回 HTTP ${e.status}，未应用任何决策；上游完成和计费状态未知。`,504,true));
  if(e?.name?.includes('Timeout')||e?.name?.includes('Abort'))return attach(new AIServiceError('timeout','AI 分析超时，未应用任何决策，可稍后重试。',504,true));
  return attach(new AIServiceError('provider_error','OpenAI Next 模型服务暂不可用，未应用任何决策。',502,true));
}
export function readResponse(response:ResponseEnvelope){
  if(response.status==='incomplete')throw new AIServiceError('incomplete','模型输出未完成，请重试或调整服务端输出限制。');
  if(response.status!=='completed')throw new AIServiceError('provider_error','模型请求未成功完成。');
  let text='';const annotations:unknown[]=[];
  for(const item of response.output){
    const node=item as {type?:string;content?:{type:string;text?:string;annotations?:unknown[]}[]};
    if(node.type!=='message')continue;
    for(const c of node.content??[]){
      if(c.type==='refusal')throw new AIServiceError('refusal','模型拒绝为当前情境生成建议，请由合格安全负责人审核。');
      if(c.type==='output_text'){text+=c.text??'';annotations.push(...c.annotations??[]);}
    }
  }
  if(!text)throw new AIServiceError('invalid_output','模型未返回有效的分析内容。');
  return {text,annotations};
}
export async function responseCall(client:ResponseClient,params:Omit<ResponseCreateParamsNonStreaming,'model'>,signal:AbortSignal){
  const config=gptConfig();
  try{return await client.create({...params,model:config.model}, {signal});}
  catch(error){throw classifyError(error);}
}
export function usageRecord(responses:ResponseEnvelope[],began:number):UsageRecord{
  const known=responses.length>0&&responses.every(r=>r.usage);
  return {model:responses.at(-1)?.model??null,responseIds:responses.flatMap(r=>r.responseIds??(r.id?[r.id]:[])),
    inputTokens:known?responses.reduce((n,r)=>n+r.usage!.input_tokens,0):null,outputTokens:known?responses.reduce((n,r)=>n+r.usage!.output_tokens,0):null,totalTokens:known?responses.reduce((n,r)=>n+r.usage!.total_tokens,0):null,
    webSearchCalls:responses.flatMap(r=>r.output).filter(x=>(x as {type?:string}).type==='web_search_call').length,durationMs:Date.now()-began,cached:false};
}
