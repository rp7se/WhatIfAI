import { readFile,realpath,stat } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { LocalManifestSchema,type LocalCorpus,type LocalEvidenceHit,type LoadedLocalDocument } from '../../src/types/localKnowledge';
import { CHINA_KNOWLEDGE } from '../../src/services/knowledge/chinaCatalog';
import { regionMatches } from '../../src/services/knowledge/policy';
import type { EvidenceRegion } from '../../src/types/evidence';
import {excerptPages,excerptSection} from '../../src/services/knowledge/localProvenance';

const digest=(text:string|Uint8Array)=>createHash('sha256').update(text).digest('hex');
const contained=(root:string,file:string)=>{const relative=path.relative(root,file);return !!relative&&!relative.startsWith('..')&&!path.isAbsolute(relative);};
const priority=(d:LoadedLocalDocument)=>d.jurisdiction!=='CN'||d.metadata.country!=='China'?90:
  ['national_law','administrative_regulation','departmental_policy','national_standard','industry_standard','local_regulation'].includes(d.sourceType)?d.metadata.region?.level==='city'?2:d.metadata.region?1:0:
  d.sourceType==='official_guidance'?10:['peer_reviewed_research','international_research'].includes(d.sourceType)?20:d.sourceType==='official_incident_report'?30:40;
function terms(value:string){
  const normalized=value.normalize('NFKC').toLowerCase().replace(/应该|如何|进行|应当|需要|发生|之后|以后|相关|期间|兼顾|遭遇|[时后的和及与]/g,' ').replace(/高校/g,'学校').replace(/紧急情况/g,'应急');
  return [...new Set([...(normalized.match(/[a-z0-9_-]{2,}/g)??[]),...Array.from(normalized.matchAll(/[\u3400-\u9fff]+/g)).flatMap(m=>m[0].length<2?[m[0]]:Array.from({length:m[0].length-1},(_,i)=>m[0].slice(i,i+2)))])].slice(0,160);
}

export class LocalKnowledgeService{
  constructor(readonly root=path.resolve('knowledge'),readonly manifestName='manifest.json'){}
  async load():Promise<LocalCorpus>{
    const documents:LoadedLocalDocument[]=[],issues:LocalCorpus['inventory']['issues']=[],bodySourceIds=new Set<string>();
    let listedDocuments=0,readableDocuments=0,revision='empty',root:string;
    try{root=await realpath(this.root);}catch{return {documents,inventory:{status:'not_imported',indexOnlyCount:CHINA_KNOWLEDGE.length,listedDocuments:0,readableDocuments:0,usableDocuments:0,revision,issues:[{sourceId:null,reason:'知识库目录尚未导入。'}]}};}
    try{
      if(!/^manifest(?:\.[a-zA-Z0-9_-]+)*\.json$/.test(this.manifestName))throw new Error('manifest-path');
      const manifestPath=await realpath(path.join(root,this.manifestName));
      if(!contained(root,manifestPath))throw new Error('outside');
      const raw=await readFile(manifestPath,'utf8');revision=digest(raw);
      const parsed=LocalManifestSchema.safeParse(JSON.parse(raw));
      if(!parsed.success)throw new Error('manifest');
      listedDocuments=parsed.data.documents.length;const ids=new Set<string>();
      for(const doc of parsed.data.documents){
        if(ids.has(doc.sourceId)){issues.push({sourceId:doc.sourceId,reason:'资料标识重复，拒绝整个资料清单。'});return {documents:[],inventory:{status:'invalid',indexOnlyCount:CHINA_KNOWLEDGE.length,listedDocuments,readableDocuments,usableDocuments:0,revision,issues}};}
        ids.add(doc.sourceId);
        try{
          if(path.isAbsolute(doc.filePath)||doc.filePath.includes('\\')||doc.filePath.split('/').includes('..')||!/^documents\/.+\.(?:txt|md)$/.test(doc.filePath))throw new Error('path');
          const actual=await realpath(path.resolve(root,doc.filePath));if(!contained(root,actual))throw new Error('outside');
          const file=await stat(actual);if(!file.isFile()||file.size>2*1024*1024)throw new Error('size');
          const bytes=await readFile(actual),body=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'');readableDocuments++;
          if(!body.trim()||digest(bytes)!==doc.sha256)throw new Error('hash');
          bodySourceIds.add(doc.sourceId);
          if(doc.provenance){
            const p=doc.provenance;
            if(p.verificationStatus!=='SOURCE_VERIFIED'||p.extractionStatus!=='CONTENT_VERIFIED'||['SUPERSEDED','DUPLICATE'].includes(p.versionStatus)){
              issues.push({sourceId:doc.sourceId,reason:`原件审核尚未通过：${p.verificationStatus} / ${p.extractionStatus} / ${p.versionStatus}；不作为可信正文。`});continue;
            }
            if(!/^originals\/.+\.pdf$/i.test(p.originalFile)||p.originalFile.includes('\\')||p.originalFile.split('/').includes('..'))throw new Error('original-path');
            const original=await realpath(path.resolve(root,p.originalFile));if(!contained(root,original))throw new Error('original-outside');
            const originalStat=await stat(original);if(!originalStat.isFile()||originalStat.size!==p.originalSize)throw new Error('original-size');
            const originalBytes=await readFile(original);if(!originalBytes.subarray(0,5).equals(Buffer.from('%PDF-'))||digest(originalBytes)!==p.originalSha256)throw new Error('original-hash');
            let offset=0,lastPage=0;
            for(const page of p.pages){if(page.start!==offset||page.end<=page.start||page.end>body.length||page.page<=lastPage||page.page>p.pageCount)throw new Error('page-map');offset=page.end;lastPage=page.page;}
            if(offset!==body.length)throw new Error('page-map-end');
          }
          if(doc.webProvenance){
            const p=doc.webProvenance;
            if(doc.provenance||p.verificationStatus!=='SOURCE_VERIFIED'||p.extractionStatus!=='CONTENT_VERIFIED'||p.versionStatus==='SUPERSEDED')throw new Error('web-review');
            if(!/^originals\/.+\.html$/.test(p.originalFile)||p.originalFile.includes('\\')||p.originalFile.split('/').includes('..'))throw new Error('web-path');
            const actual=await realpath(path.resolve(root,p.originalFile));if(!contained(root,actual))throw new Error('web-outside');
            const bytes=await readFile(actual);if(bytes.length!==p.originalSize||digest(bytes)!==p.originalSha256||!/<html[\s>]/i.test(bytes.toString('utf8')))throw new Error('web-hash');
            let offset=0;
            for(const article of p.articles){if(article.start!==offset||article.end<=article.start||article.end>body.length||!body.slice(article.start,article.end).startsWith('# '+article.label+'\n'))throw new Error('article-map');offset=article.end;}
            if(offset!==body.length)throw new Error('article-map-end');
          }
          if(doc.contentKind==='summary'||doc.reviewStatus!=='verified'||!doc.reviewedBy||!doc.reviewedAt){issues.push({sourceId:doc.sourceId,reason:'摘要或尚未经人工核对的正文不作为可信检索证据。'});continue;}
          documents.push({...doc,body});
        }catch{issues.push({sourceId:doc.sourceId,reason:'资料正文缺失、格式不支持、路径越界、过大或内容校验失败；已排除。'});}
      }
      // Include verified content hashes; modified files cannot reuse an old analysis key.
      revision=digest(JSON.stringify([revision,documents.map(d=>[d.sourceId,d.sha256]),issues]));
      return {documents,inventory:{status:documents.length?issues.length?'needs_review':'ready':listedDocuments?'needs_review':'not_imported',indexOnlyCount:CHINA_KNOWLEDGE.filter(index=>!bodySourceIds.has(index.evidenceId)).length,listedDocuments,readableDocuments,usableDocuments:documents.length,revision,issues}};
    }catch{return {documents:[],inventory:{status:'invalid',indexOnlyCount:CHINA_KNOWLEDGE.length,listedDocuments,readableDocuments,usableDocuments:0,revision,issues:[{sourceId:null,reason:'本地资料清单无效，未使用任何来源。'}]}};}
  }
  search(corpus:LocalCorpus,query:string,region:EvidenceRegion|null=null,limit=8):LocalEvidenceHit[]{
    const tokens=terms(query);if(!tokens.length)return [];
    return corpus.documents.filter(d=>regionMatches(d.metadata.region,region)&&!['expired','repealed','draft'].includes(d.metadata.legalStatus??'unknown')&&(!d.metadata.expiresAt||Date.parse(d.metadata.expiresAt)>Date.now())&&(!d.metadata.effectiveAt||Date.parse(d.metadata.effectiveAt)<=Date.now())).flatMap(doc=>{
      const body=doc.body.toLowerCase(),searchBody=body.replace(/\s+/g,''),header=`${doc.title} ${doc.issuingOrganization}`.toLowerCase();
      const matched=tokens.filter(t=>searchBody.includes(t));if(!matched.length)return [];
      const score=matched.reduce((n,t)=>n+1+(header.includes(t)?2:0),0)/tokens.length;
      // Rank real section windows instead of always returning the first generic word.
      const positions=[0,...[...doc.body.matchAll(/^#{1,6}\s+/gm)].map(m=>m.index)];
      const candidates=[...new Set(positions)].map(start=>({start,end:Math.min(doc.body.length,start+700)}));
      const best=candidates.map(c=>{
        const window=body.slice(c.start,c.end).replace(/\s+/g,'');
        return {...c,weight:tokens.reduce((sum,t)=>sum+(['学校','组织','人员','单位','突发','发事','事件'].includes(t)?.25:1)*Math.log1p(window.split(t).length-1),0)};
      }).sort((a,b)=>b.weight-a.weight||a.start-b.start)[0];
      const {start,end}=best;
      const heading=excerptSection(doc.body,start,end);
      const {body:_,...metadata}=doc;
      return [{...metadata,evidenceId:doc.sourceId,documentId:doc.sourceId,chunkId:digest(JSON.stringify([doc.sourceId,doc.sha256,start,end])),excerpt:doc.body.slice(start,end),excerptStart:start,excerptEnd:end,pageOrSection:heading,retrievalScore:Number(score.toFixed(6)),...(doc.provenance?{pdfPages:excerptPages(doc,start,end)}:{})}];
    }).sort((a,b)=>priority({...a,body:''})-priority({...b,body:''})||b.retrievalScore-a.retrievalScore||a.sourceId.localeCompare(b.sourceId,'en')).slice(0,Math.max(0,Math.min(limit,12)));
  }
}
