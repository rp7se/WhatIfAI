import OpenAI from 'openai';
import type {ResponseClient,ProviderRequest,ResponseEnvelope} from './AIProvider';
import {AIServiceError} from './AIProvider';
import {observedFetch,traceTransport} from './TransportDiagnostic';
export const GPT_MODEL='gpt-6.1-sol';
export function canonicalGPTModel(value:string){if(!['GPT-6.1 Sol',GPT_MODEL].includes(value))throw new AIServiceError('model_unavailable','生产模型仅允许 GPT-6.1 Sol。',503);return GPT_MODEL;}
export type GPTConfiguration={model:string;apiKey:string;apiBaseURL:string;timeoutMs?:number};
/** apiBaseURL must be explicitly confirmed (including any API prefix); never append /v1. */
export class OpenAICompatibleProvider implements ResponseClient{
 private client:OpenAI;private model:string;
 constructor(config:GPTConfiguration,fetcher:typeof fetch=globalThis.fetch){
  this.model=canonicalGPTModel(config.model);
  if(!config.apiKey)throw new AIServiceError('missing_key','未配置服务端密钥。',503);
  const url=new URL(config.apiBaseURL);if(url.protocol!=='https:')throw new AIServiceError('invalid_context','API地址必须使用HTTPS。',400);
  const timeout=config.timeoutMs??45000;if(!Number.isInteger(timeout)||timeout<45000||timeout>90000)throw new AIServiceError('invalid_context','超时配置无效。',400);
  this.client=new OpenAI({apiKey:config.apiKey,baseURL:config.apiBaseURL,maxRetries:0,timeout,fetch:observedFetch(fetcher,[config.apiKey])});
 }
 create(params:ProviderRequest,options:{signal:AbortSignal}):Promise<ResponseEnvelope>{
  return traceTransport(options.signal,async()=>{
   if(params.tools?.length)throw new AIServiceError('invalid_context','此适配器不允许搜索或工具调用。',400);
   if(params.text?.format?.type!=='json_schema')throw new AIServiceError('invalid_context','必须提供严格JSON Schema。',400);
   const schema=params.text.format.schema;
   const check=(v:any)=>{if(!v||typeof v!=='object')return;if(v.type==='object'&&(v.additionalProperties!==false||Object.keys(v.properties??{}).some(k=>!v.required?.includes(k))))throw new AIServiceError('invalid_output','Wire Schema对象必须严格且属性全部必填。');if(v.properties)Object.values(v.properties).forEach(check);if(v.items)check(v.items);for(const key of ['anyOf','oneOf','allOf'])v[key]?.forEach(check);};check(schema);
   const response=await this.client.chat.completions.create({model:this.model,stream:false,messages:[{role:'system',content:params.instructions??''},{role:'user',content:typeof params.input==='string'?params.input:JSON.stringify(params.input)}],max_completion_tokens:params.max_output_tokens??6500,response_format:{type:'json_schema',json_schema:{name:params.text.format.name,strict:true,schema}},...(params.reasoning?.effort?{reasoning_effort:params.reasoning.effort}:{})},{signal:options.signal});
   if(options.signal.aborted)throw new AIServiceError('cancelled','请求已取消，拒绝迟到响应。',499);
   if(response.model!==this.model)throw new AIServiceError('invalid_output','返回模型标识不一致。');
   const choice=response.choices[0];if(!choice)throw new AIServiceError('invalid_output','缺少模型选择结果。');
   if(choice.message.refusal)throw new AIServiceError('refusal','模型拒绝请求。');
   if(choice.finish_reason==='length')throw new AIServiceError('incomplete','模型输出达到长度限制。');
   if(choice.finish_reason!=='stop'||choice.message.tool_calls?.length||!choice.message.content)throw new AIServiceError('invalid_output','模型未正常结束或返回未授权工具调用。');
   const u=response.usage;return {id:response.id,model:response.model,status:'completed',output:[{type:'message',content:[{type:'output_text',text:choice.message.content,annotations:[]}]}],usage:u?{input_tokens:u.prompt_tokens,output_tokens:u.completion_tokens,total_tokens:u.total_tokens}:null};
  });
 }
}
export function productionGPTClient():ResponseClient{
 const model=process.env.AI_MODEL||GPT_MODEL;canonicalGPTModel(model);
 const provider=process.env.AI_PROVIDER||'openai-compatible';
 const root=process.env.AI_BASE_URL||'https://api.openai-next.com';
 const base=process.env.AI_API_BASE_URL||(root.replace(/\/$/,'').endsWith('/v1')?root.replace(/\/$/,''):root.replace(/\/$/,'')+'/v1');
 if(provider!=='openai-compatible'||(process.env.AI_PROTOCOL&&process.env.AI_PROTOCOL!=='chat-completions'))throw new AIServiceError('model_unavailable','GPT网关协议配置不符；未发送请求。',503);
 return new OpenAICompatibleProvider({model,apiKey:process.env.OPENAI_NEXT_API_KEY??'',apiBaseURL:base,timeoutMs:Number(process.env.AI_REQUEST_TIMEOUT_MS||45000)});
}
