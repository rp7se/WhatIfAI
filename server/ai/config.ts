import { createHash } from 'node:crypto';
import { DEFAULT_AI_MODEL,DEFAULT_AI_PROVIDER,DEFAULT_AI_BASE_URL } from '../../src/config/ai';
export function aiRequestTimeoutMs(value=process.env.AI_REQUEST_TIMEOUT_MS):number{
  if(value===undefined||value.trim()==='')return 45000;
  const timeout=Number(value);
  if(!Number.isInteger(timeout)||timeout<45000||timeout>90000)throw new Error('AI_REQUEST_TIMEOUT_MS 必须为 45000–90000 的整数。');
  return timeout;
}
export function aiConfig(){
  return {apiKey:process.env.WHATIF_LOCAL_DEMO_ONLY==='1'?'':process.env.OPENAI_NEXT_API_KEY||'',model:process.env.AI_MODEL==='GPT-6.1 Sol'?'gpt-6.1-sol':process.env.AI_MODEL||DEFAULT_AI_MODEL,
    provider:process.env.AI_PROVIDER||DEFAULT_AI_PROVIDER,baseURL:process.env.AI_BASE_URL||DEFAULT_AI_BASE_URL,effort:'none' as const};
}
export type AIConfig=ReturnType<typeof aiConfig>;
export function configFingerprint(config:AIConfig){return createHash('sha256').update(JSON.stringify(config)).digest('hex');}
