import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Whitelist platform variables; do not even access inherited secret values.
export function demoEnvironment(source:NodeJS.ProcessEnv,root=process.cwd()):NodeJS.ProcessEnv{
 const env:NodeJS.ProcessEnv={};
 for(const name of ['PATH','Path','SystemRoot','SYSTEMROOT','ComSpec','COMSPEC','PATHEXT','TEMP','TMP','USERPROFILE','APPDATA','LOCALAPPDATA','ProgramFiles','ProgramFiles(x86)','PORT'])if(source[name]!==undefined)env[name]=source[name];
 return {...env,DOTENV_CONFIG_PATH:path.join(root,'artifacts','mvp','empty-env','no-env-file'),OPENAI_NEXT_API_KEY:'',OPENAI_API_KEY:'',TAVILY_API_KEY:'',WHATIF_LOCAL_DEMO_ONLY:'1',NODE_ENV:'production'};
}
async function run(args:string[],env:NodeJS.ProcessEnv){
 await new Promise<void>((resolve,reject)=>{const child=spawn(process.execPath,args,{stdio:'inherit',env,windowsHide:true});child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(new Error(`子进程退出码：${code}`)));});
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const env=demoEnvironment(process.env);
 try{
  if(process.argv[2]==='build'){await run(['node_modules/typescript/bin/tsc','--noEmit'],env);await run(['--import','tsx','scripts/build-demo.mts'],env);}
  else if(process.argv[2]==='start'){console.log('本地演示模式：不读取环境文件，不调用外部模型。');await run(['dist-server/index.js'],env);}
  else throw new Error('请使用 npm run demo:build 或 npm run demo。');
 }catch(error){console.error(error instanceof Error?error.message:'本地演示启动失败。');process.exitCode=1;}
}
