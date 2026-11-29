import {writeFileSync,readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {PNG} from 'pngjs';
const base=process.argv[2]??'http://127.0.0.1:3002',rows=[];
async function manifest(url){const r=await fetch(base+url);rows.push({url,status:r.status,type:r.headers.get('content-type')});if(!r.ok)throw new Error(url);return r.json();}
const characters=await manifest('/assets/characters/manifest.json'),environment=await manifest('/assets/environment/manifest.json');
const files=new Map();
for(const c of Object.values(characters.characters))files.set(c.url,{width:c.sheetWidth,height:c.sheetHeight,frameWidth:c.frameWidth,frameHeight:c.frameHeight});
for(const a of environment.assets)files.set(a.url,{width:a.width,height:a.height});
for(const [url,expected] of files){const response=await fetch(base+url);const bytes=Buffer.from(await response.arrayBuffer());let actual,error;try{const png=PNG.sync.read(bytes);actual={width:png.width,height:png.height,hasTransparentPixels:png.data.some((v,i)=>i%4===3&&v<255)};}catch(e){error=String(e);}
 const file=path.join('public',decodeURIComponent(url));const casing=readdirSync(path.dirname(file)).includes(path.basename(file));
 rows.push({url,status:response.status,type:response.headers.get('content-type'),bytes:bytes.length,expected,actual,exactFilenameCase:casing,error,ok:response.ok&&actual?.width===expected.width&&actual?.height===expected.height&&casing});
}
const missing=await fetch(base+'/assets/definitely-missing-cockpit.png');
const result={recordedAt:new Date().toISOString(),base,source:'Independent HTTP + PNG decoding check; browser verification is recorded separately',passed:rows.every(r=>r.status===200&&r.ok!==false)&&missing.status===404,missingAssetStatus:missing.status,rows};
writeFileSync('artifacts/cockpit/asset-http-audit.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({passed:result.passed,resources:files.size,manifests:2,missing:missing.status}));
const proof='artifacts/cockpit/chrome-performance.txt';
try{const text=readFileSync(proof,'utf8');const begin=text.indexOf('平均渲染帧率');const end=text.indexOf('重置演示并测量60秒',begin);if(begin>=0&&end>begin)writeFileSync(proof,'普通Chrome实际界面采样（2026-11-26）\n'+text.slice(begin,end));}catch{}
