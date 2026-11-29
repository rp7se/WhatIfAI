import {afterEach,expect,it,vi} from 'vitest';
import fs from 'node:fs';
import {PNG} from 'pngjs';
import {loadSceneAssets,AssetLoadError} from '../src/game/assets/loadSceneAssets';
import request from 'supertest';
import {app} from '../server/app';
const original=JSON.parse(fs.readFileSync('public/assets/characters/manifest.json','utf8'));
const missing=original.characters.attendee.url;
function mock(mode:'valid'|'404'|'html'|'dimensions'|'decode'|'layout'){
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
  if(mode==='404'&&url===missing)return new Response('missing',{status:404});
  if(mode==='html'&&url===missing)return new Response('<html>fallback</html>',{headers:{'content-type':'text/html'}});
  if(mode==='decode'&&url===missing)return new Response('damaged png',{headers:{'content-type':'image/png'}});
  if(mode==='layout'&&url==='/assets/characters/manifest.json'){const value=structuredClone(original);value.characters.attendee.frameWidth=49;return new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});}
  if(mode==='dimensions'&&url==='/assets/environment/manifest.json'){const value=JSON.parse(fs.readFileSync('public'+url,'utf8'));value.assets[0].width++;return new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});}
  return new Response(fs.readFileSync('public'+url),{headers:{'content-type':url.endsWith('.json')?'application/json':'image/png'}});
 }));
 vi.stubGlobal('createImageBitmap',async(blob:Blob)=>{const png=PNG.sync.read(Buffer.from(await blob.arrayBuffer()));return {width:png.width,height:png.height,close(){}};});
}
afterEach(()=>vi.unstubAllGlobals());
it('returns a real 404 for a missing production asset instead of the SPA document',async()=>{const response=await request(app).get('/assets/definitely-missing-cockpit.png');expect(response.status).toBe(404);expect(response.type).toBe('application/json');});
it('decodes real PNG bytes for every manifest URL and returns independent role configurations',async()=>{mock('valid');const a=await loadSceneAssets(true);expect(a.checks.every(c=>c.state==='成功'&&c.status===200)).toBe(true);expect(Object.keys(a.characters)).toHaveLength(4);expect(a.characters.attendee?.frameWidth).toBe(48);delete a.characters.attendee;const b=await loadSceneAssets();expect(b.characters.attendee).toBeDefined();});
for(const mode of ['404','html','dimensions','decode','layout'] as const)it(`reports the exact failing resource for ${mode} without treating fallback content as success`,async()=>{mock(mode);try{await loadSceneAssets(true);throw new Error('unexpected success');}catch(error){expect(error).toBeInstanceOf(AssetLoadError);const checks=(error as AssetLoadError).checks;expect(checks.some(c=>c.state==='失败')).toBe(true);if(mode==='404')expect(checks.find(c=>c.url===missing)?.status).toBe(404);}});
