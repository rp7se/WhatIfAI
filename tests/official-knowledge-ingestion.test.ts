import {afterAll,afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {mkdtemp,mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {LocalKnowledgeService} from '../server/ai/LocalKnowledgeService';
import {EvidenceValidator} from '../server/ai/EvidenceValidator';
import {CHINA_KNOWLEDGE} from '../src/services/knowledge/chinaCatalog';
import type {LocalCorpus,LocalDocument,LocalEvidenceHit} from '../src/types/localKnowledge';
import {excerptPages} from '../src/services/knowledge/localProvenance';

const service=new LocalKnowledgeService(),validator=new EvidenceValidator(),roots:string[]=[];
let corpus:LocalCorpus,hits:LocalEvidenceHit[];
const hash=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
beforeAll(async()=>{vi.stubGlobal('fetch',vi.fn(()=>{throw new Error('No external API allowed');}));corpus=await service.load();hits=service.search(corpus,'暴雨 预警 疏散 应急 处置');});
afterAll(()=>vi.unstubAllGlobals());
afterEach(async()=>{for(const root of roots.splice(0)){if(!root.startsWith(path.resolve(tmpdir())+path.sep+'whatif-official-'))throw new Error('Unsafe cleanup');await rm(root,{recursive:true,force:true});}});
// Adversarial copies live only in isolated temporary directories. Production
// documents and PDFs are never changed by these tests.
async function altered(change:(d:LocalDocument)=>void){
 const source=corpus.documents.find(d=>d.sourceId==='cn-meteorological-disaster-regulations')!;
 const {body,...metadata}=source;const doc=structuredClone(metadata),root=await mkdtemp(path.join(tmpdir(),'whatif-official-'));roots.push(root);
 await mkdir(path.join(root,'documents'));await mkdir(path.join(root,'originals'));
 await writeFile(path.join(root,source.filePath),body);await copyFile(path.join(service.root,source.provenance!.originalFile),path.join(root,source.provenance!.originalFile));
 change(doc);await writeFile(path.join(root,'manifest.json'),JSON.stringify({version:1,documents:[doc]}));return new LocalKnowledgeService(root);
}

describe('real official PDF ingestion (offline, no Claude)',()=>{
 it('loads four content-verified documents while preserving twelve catalog records and ten metadata-only indexes',()=>{
  expect(CHINA_KNOWLEDGE).toHaveLength(12);expect(corpus.inventory).toMatchObject({status:'ready',listedDocuments:4,usableDocuments:4,indexOnlyCount:10,issues:[]});
  expect(new Set(corpus.documents.map(d=>d.sourceId)).size).toBe(4);
 });
 it.each(['cn-meteorological-disaster-regulations','cn-university-fire-rule','cn-emergency-law-2024','cn-national-emergency-plan-2025'])('checks original and extracted bytes and page coverage: %s',async id=>{
  const doc=corpus.documents.find(d=>d.sourceId===id)!;expect(doc).toBeDefined();
  expect(hash(await readFile(path.join(service.root,doc.filePath)))).toBe(doc.sha256);
  expect(hash(await readFile(path.join(service.root,doc.provenance!.originalFile)))).toBe(doc.provenance!.originalSha256);
  expect(doc.provenance!.pages[0].start).toBe(0);expect(doc.provenance!.pages.at(-1)!.end).toBe(doc.body.length);
 });
 it.each([['cn-meteorological-disaster-regulations',48],['cn-university-fire-rule',51],['cn-emergency-law-2024',106]] as const)('preserves complete clause numbering for %s', (id,count)=>{
  const doc=corpus.documents.find(d=>d.sourceId===id)!;expect([...doc.body.matchAll(/^### 第[一二三四五六七八九十百零]+条/gm)]).toHaveLength(count);
 });
 it('keeps the law explanation and financial policy out of the legal corpus',()=>{
  const law=corpus.documents.find(d=>d.sourceId==='cn-emergency-law-2024')!,plan=corpus.documents.find(d=>d.sourceId==='cn-national-emergency-plan-2025')!;
  expect(law.body).not.toContain('关于修订');expect(plan.body).not.toContain('五篇大文章');expect(plan.provenance!.pages.map(p=>p.page)).toEqual([5,6,7,8,9,10,11]);
 });
 it('uses reviewed OCR transcription, retaining raw OCR separately without indexing it',()=>{
  const plan=corpus.documents.find(d=>d.sourceId==='cn-national-emergency-plan-2025')!;
  expect(plan.contentKind).toBe('verified_transcription');expect(plan.provenance!.extractionMethod).toBe('windows_ocr');expect(plan.filePath).not.toContain('.ocr.');
  expect(plan.body).toContain('深入推进');expect(plan.body).toContain('5.6责任与奖惩');expect(plan.metadata.applicability).toBe('indirect_reference');expect(plan.metadata.effectiveAt).toBeNull();
 });
 it.each([
  ['学校遭遇暴雨时应该如何进行预警和防范？','cn-meteorological-disaster-regulations','预警'],
  ['高校发生紧急情况时应该如何组织人员疏散？','cn-university-fire-rule','疏散'],
  ['突发事件发生后，相关单位应当如何开展应急处置？','cn-emergency-law-2024','应急'],
  ['发生重大突发事件后，应如何组织应急响应和资源协调？','cn-national-emergency-plan-2025','响应'],
 ] as const)('retrieves attributable real text: %s',(query,id,word)=>{
  const results=validator.validateLocalHits(service.search(corpus,query),corpus),hit=results.find(h=>h.sourceId===id)!;
  expect(hit).toBeDefined();expect(hit.excerpt).toContain(word);expect(hit.pdfPages!.length).toBeGreaterThan(0);expect(hit.pageOrSection).toBeTruthy();
 });
 it('retrieves multiple relevant documents without elevating national coordination guidance to a campus mandate',()=>{
  const results=service.search(corpus,'校园暴雨期间，如何兼顾人员疏散、消防通道畅通和应急资源调配？');
  expect(results).toHaveLength(4);expect(results.find(h=>h.sourceId==='cn-national-emergency-plan-2025')!.metadata.applicability).toBe('indirect_reference');
 });
 it('maps excerpt offsets to the actual PDF pages without inventing page zero',()=>{
  for(const hit of hits){expect(hit.pdfPages).toEqual(excerptPages(hit,hit.excerptStart,hit.excerptEnd));expect(hit.pdfPages!.every(p=>p>0&&p<=hit.provenance!.pageCount)).toBe(true);}
 });
});

describe('ten required citation and integrity acceptance cases',()=>{
 it('1 accepts a correct sourceId and literal source quote',()=>{
  expect(()=>validator.validateLocalHits(hits,corpus)).not.toThrow();const h=hits[0];expect(()=>validator.localReferences([h.sourceId],[{sourceId:h.sourceId,quote:h.excerpt.slice(0,100)}],hits)).not.toThrow();
 });
 it('2 rejects a nonexistent sourceId',()=>{expect(()=>validator.localReferences(['invented'],[{sourceId:'invented',quote:hits[0].excerpt}],hits)).toThrow();});
 it('3 rejects an altered quote',()=>{const h=hits[0];expect(()=>validator.localReferences([h.sourceId],[{sourceId:h.sourceId,quote:'并不存在的强制性模拟场地容量为99999人。'}],hits)).toThrow();});
 it('4 rejects a nonexistent or incorrect PDF page',()=>{for(const pdfPages of [[999],[0],[1]]){const h=structuredClone(hits.find(h=>h.pdfPages![0]>1)!);h.pdfPages=pdfPages;expect(()=>validator.validateLocalHits([h],corpus)).toThrow();}});
 it('5 rejects an incorrect original file hash',async()=>{const kb=await altered(d=>d.provenance!.originalSha256='0'.repeat(64));expect((await kb.load()).documents).toEqual([]);});
 it('6 rejects a nonexistent clause number',()=>{const h=structuredClone(hits[0]);h.pageOrSection='第九百九十九条';expect(()=>validator.validateLocalHits([h],corpus)).toThrow();});
 it('7 does not promote regional metadata-only regulations to national verified evidence',()=>{
  const regional=CHINA_KNOWLEDGE.find(d=>d.evidenceId==='gd-weather-defense-rule')!;expect(regional.region?.code).toBe('CN-44');
  const h=structuredClone(hits[0]);h.sourceId=regional.evidenceId;h.sourceType='national_law';h.jurisdiction='CN';h.metadata.region=null;expect(()=>validator.validateLocalHits([h],corpus)).toThrow();
 });
 it('8 excludes a superseded version even if its text and PDF hashes match',async()=>{const kb=await altered(d=>d.provenance!.versionStatus='SUPERSEDED');expect((await kb.load()).documents).toEqual([]);});
 it('9 cannot use a catalog-only index as verified full text',()=>{const h=structuredClone(hits[0]);h.sourceId='cn-large-event-regulation';h.evidenceId=h.sourceId;expect(()=>validator.validateLocalHits([h],corpus)).toThrow();});
 it('10 rejects cross-source quotes',()=>{const source=hits.find(h=>h.sourceId==='cn-university-fire-rule')!,other=hits.find(h=>h.sourceId==='cn-emergency-law-2024')!;expect(()=>validator.localReferences([other.sourceId],[{sourceId:other.sourceId,quote:source.excerpt}],hits)).toThrow();});
});

describe('fail-closed PDF provenance review',()=>{
 it.each(['unverified','unreviewed','duplicate','missingPage','wrongOffset','traversal','wrongTextHash'] as const)('rejects %s',async condition=>{
  const kb=await altered(d=>{const p=d.provenance!;
   if(condition==='unverified')p.verificationStatus='SOURCE_UNVERIFIED';if(condition==='unreviewed')p.extractionStatus='EXTRACTED';if(condition==='duplicate')p.versionStatus='DUPLICATE';
   if(condition==='missingPage')p.pages[0].page=999;if(condition==='wrongOffset')p.pages[1].start++;
   if(condition==='traversal')p.originalFile='originals/../../package.json';if(condition==='wrongTextHash')d.sha256='0'.repeat(64);
  });expect((await kb.load()).documents).toEqual([]);
 });
 it('rejects a provenance hash forged only in a returned hit',()=>{const h=structuredClone(hits[0]);h.provenance!.originalSha256='f'.repeat(64);expect(()=>validator.validateLocalHits([h],corpus)).toThrow();});
 it('retrieval is deterministic and contains no native search citation',()=>{expect(service.search(corpus,'暴雨 预警 疏散 应急 处置')).toEqual(hits);expect(hits.every(h=>!('citations' in h))).toBe(true);});
});
