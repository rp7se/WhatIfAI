import { createHash } from 'node:crypto';
import { DEFAULT_AI_MODEL,DEFAULT_AI_PROVIDER,DEFAULT_AI_BASE_URL } from '../../src/config/ai';
export function aiConfig(){
  return {apiKey:process.env.WHATIF_LOCAL_DEMO_ONLY==='1'?'':process.env.OPENAI_NEXT_API_KEY||'',model:process.env.AI_MODEL||DEFAULT_AI_MODEL,
    provider:process.env.AI_PROVIDER||DEFAULT_AI_PROVIDER,baseURL:process.env.AI_BASE_URL||DEFAULT_AI_BASE_URL,effort:'none' as const};
}
export type AIConfig=ReturnType<typeof aiConfig>;
export function configFingerprint(config:AIConfig){return createHash('sha256').update(JSON.stringify(config)).digest('hex');}
