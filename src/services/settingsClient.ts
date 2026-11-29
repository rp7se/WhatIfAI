import { zh } from '../i18n/zh';

export async function readSettingsResponse<T>(response:Response):Promise<T>{
  let body:unknown;
  try{body=await response.json();}catch{throw new Error('服务端未返回有效配置数据，请检查本机服务与代理端口。');}
  if(!response.ok){
    const message=body&&typeof body==='object'&&'error' in body&&typeof body.error==='string'?body.error:'';
    throw new Error(/[\u3400-\u9fff]/.test(message)?`${message.slice(0,240)}（HTTP ${response.status}）`:zh.ui.settingsError);
  }
  return body as T;
}
export function settingsFailureMessage(error:unknown){return error instanceof Error&&/[\u3400-\u9fff]/.test(error.message)?error.message:'无法连接本机配置服务，请检查后端是否启动及代理端口是否一致。';}
