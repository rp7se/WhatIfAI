import {afterEach,expect,it,vi} from 'vitest';
import {aiConfig,aiRequestTimeoutMs} from '../server/ai/config';
import {OpenAINextAnthropicProvider} from '../server/ai/OpenAINextAnthropicProvider';
afterEach(()=>vi.unstubAllEnvs());
it.each([undefined,'','45000','90000','60000'] as const)('accepts timeout %s',value=>{
 vi.stubEnv('AI_REQUEST_TIMEOUT_MS','');expect(aiRequestTimeoutMs(value)).toBe(value?Number(value):45000);
});
it.each(['44999','90001','NaN','Infinity','50000.5','-1'])('rejects invalid timeout %s',value=>expect(()=>aiRequestTimeoutMs(value)).toThrow(/45000/));
it('preserves constructor arguments and configures SDK without network',()=>{
 vi.stubEnv('AI_REQUEST_TIMEOUT_MS','90000');
 const fetcher=vi.fn<typeof fetch>();
 const provider=new OpenAINextAnthropicProvider({...aiConfig(),apiKey:'mock-only-timeout'},fetcher,0,{},0);
 const sdk=(provider as unknown as {client:{timeout:number;maxRetries:number}}).client;
 expect(sdk.timeout).toBe(90000);expect(sdk.maxRetries).toBe(0);expect(fetcher).not.toHaveBeenCalled();
});
it('keeps production constructor retry default unchanged',()=>{
 vi.stubEnv('AI_REQUEST_TIMEOUT_MS','');
 const p=new OpenAINextAnthropicProvider({...aiConfig(),apiKey:'mock-only-default'},vi.fn<typeof fetch>());
 const sdk=(p as unknown as {client:{timeout:number;maxRetries:number}}).client;
 expect(sdk.timeout).toBe(45000);expect(sdk.maxRetries).toBe(1);
});
