import {matchesCitationClause} from './CitationClause';
import { EvidenceItemSchema,type EvidenceItem,type URLCitation } from '../../src/types/intelligence';
import { AIServiceError } from './AIProvider';
import { CHINA_OFFICIAL_DOMAINS,LOCAL_DOMAINS,INTERNATIONAL_DOMAINS,RESEARCH_SOURCE_DOMAINS,sourceMetadata } from './chinaEvidencePolicy';
import type { LocalCorpus,LocalEvidenceHit,LocalCitation,DetailedCitation,EvidenceAdmission } from '../../src/types/localKnowledge';
import {excerptPages,excerptSection} from '../../src/services/knowledge/localProvenance';
import {createHash} from 'node:crypto';
import {assessEvidence} from '../../src/services/knowledge/policy';
import type {KnowledgeScenario} from '../../src/types/evidence';

export function chunkIdentity(hit:LocalEvidenceHit){return createHash('sha256').update(JSON.stringify([hit.sourceId,hit.sha256,hit.excerptStart,hit.excerptEnd])).digest('hex');}
export function quoteRange(hit:LocalEvidenceHit,quote:string){
  const positions:number[]=[];let normalized='';
  for(let i=0;i<hit.excerpt.length;i++)if(!/\s/u.test(hit.excerpt[i])){positions.push(i);normalized+=hit.excerpt[i];}
  const needle=quote.replace(/\s/gu,''),at=normalized.indexOf(needle);
  if(needle.length<2||at<0)return null;
  return {start:hit.excerptStart+positions[at],end:hit.excerptStart+positions[at+needle.length-1]+1};
}
export function evidenceAdmission(hit:LocalEvidenceHit):EvidenceAdmission{
  const p=hit.provenance,w=hit.webProvenance;
  const status=w?(w.verificationStatus!=='SOURCE_VERIFIED'?'SOURCE_UNVERIFIED':w.versionStatus!=='CURRENT'||w.extractionStatus!=='CONTENT_VERIFIED'||hit.metadata.legalStatus!=='in_force'?'VERSION_UNVERIFIED':'VERIFIED'):p?.originalSourceStatus==='SOURCE_UNVERIFIED'||p?.verificationStatus==='SOURCE_UNVERIFIED'?'SOURCE_UNVERIFIED':p&&(p.versionStatus!=='CURRENT'||hit.metadata.legalStatus!=='in_force')?'VERSION_UNVERIFIED':'VERIFIED';
  return {sourceId:hit.sourceId,title:hit.title,status,reason:status==='SOURCE_UNVERIFIED'?'正文曾匹配官方全文，但本地PDF的官方来源追溯尚未完成，不进入有效决策证据。':status==='VERSION_UNVERIFIED'?'版本或现行有效状态尚未完全确认，仅可在资料库查看，不能冒充现行依据。':'通过现有来源、正文、哈希和版本检查；适用范围仍需逐条审查。'};
}
// A reviewed local document need not use the old metadata-only catalog URL.
// This path requires actual admitted PDF/body provenance, never model metadata.
export function isDirectLocalLegalBasis(item:EvidenceItem,scope:KnowledgeScenario,hits:LocalEvidenceHit[]){
  const hit=hits.find(h=>h.sourceId===item.evidenceId),p=hit?.provenance,w=hit?.webProvenance,e=assessEvidence(item,scope);
  return !!hit&&((!!p&&p.originalSourceStatus==='VERIFIED'&&p.verificationStatus==='SOURCE_VERIFIED'&&p.extractionStatus==='CONTENT_VERIFIED'&&p.versionStatus==='CURRENT')||!!w&&w.verificationStatus==='SOURCE_VERIFIED'&&w.versionStatus==='CURRENT'&&w.extractionStatus==='CONTENT_VERIFIED')&&
    evidenceAdmission(hit).status==='VERIFIED'&&hit.originalUrl===item.url&&allowedURL(item.url)&&hit.sha256.length===64&&(p?.originalSha256??w?.originalSha256)?.length===64&&
    e.applicability==='directly_applicable'&&e.legalStatus==='in_force'&&e.legalForce==='binding'&&e.country==='China'&&hit.metadata.legalStatus==='in_force';
}

export const OFFICIAL_DOMAINS=[...CHINA_OFFICIAL_DOMAINS,...LOCAL_DOMAINS,...INTERNATIONAL_DOMAINS];
export const RESEARCH_DOMAINS=RESEARCH_SOURCE_DOMAINS;
export const ALLOWED_DOMAINS=[...OFFICIAL_DOMAINS,...RESEARCH_DOMAINS];
export const domainMatches=(host:string,domain:string)=>host===domain||host.endsWith(`.${domain}`);
export function allowedURL(value:string){
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&ALLOWED_DOMAINS.some(d=>domainMatches(u.hostname,d));}catch{return false;}
}
export function extractCitations(annotations:unknown[]):URLCitation[]{
  const result:URLCitation[]=[];
  for(const a of annotations){
    const c=a as URLCitation;
    if(c.type==='url_citation'&&typeof c.url==='string'&&allowedURL(c.url)&&typeof c.title==='string'&&Number.isInteger(c.start_index)&&Number.isInteger(c.end_index)&&c.start_index>=0&&c.end_index>=c.start_index)result.push({...c,title:c.title.slice(0,500)});
  }
  return result;
}
export class EvidenceValidator{
  validateLocalHits(hits:LocalEvidenceHit[],corpus:LocalCorpus):LocalEvidenceHit[]{
    const seen=new Set<string>();
    for(const hit of hits){
      const source=corpus.documents.find(d=>d.sourceId===hit.sourceId);
      const metadataMatches=source&&Object.entries(source).filter(([key])=>key!=='body').every(([key,value])=>JSON.stringify(hit[key as keyof LocalEvidenceHit])===JSON.stringify(value));
      if(!source||seen.has(hit.sourceId)||source.reviewStatus!=='verified'||source.contentKind==='summary'||source.sha256!==hit.sha256||
        !metadataMatches||hit.evidenceId!==hit.sourceId||!Number.isFinite(hit.retrievalScore)||hit.retrievalScore<=0||
        (hit.chunkId!==undefined&&(hit.documentId!==hit.sourceId||hit.chunkId!==chunkIdentity(hit)))||
        (source.provenance&&(JSON.stringify(hit.pdfPages)!==JSON.stringify(excerptPages(source,hit.excerptStart,hit.excerptEnd))||hit.pageOrSection!==excerptSection(source.body,hit.excerptStart,hit.excerptEnd)))||
        !source.provenance&&hit.pageOrSection!==null&&!source.body.split('\n').some(line=>line.replace(/^#{1,6}\s+/,'').slice(0,180)===hit.pageOrSection&&/^#{1,6}\s+/.test(line))||
        source.filePath!==hit.filePath||source.title!==hit.title||source.issuingOrganization!==hit.issuingOrganization||source.originalUrl!==hit.originalUrl||source.sourceType!==hit.sourceType||source.jurisdiction!==hit.jurisdiction||source.publishedAt!==hit.publishedAt||JSON.stringify(source.metadata)!==JSON.stringify(hit.metadata)||
        !Number.isInteger(hit.excerptStart)||!Number.isInteger(hit.excerptEnd)||hit.excerptStart<0||hit.excerptEnd>source.body.length||hit.excerptEnd<=hit.excerptStart||source.body.slice(hit.excerptStart,hit.excerptEnd)!==hit.excerpt)
        throw new AIServiceError('invalid_output','本地证据不属于本次已核对正文，或来源、文件与摘录不一致，已拒绝。');
      seen.add(hit.sourceId);
    }
    return hits;
  }
  localReferences(ids:string[],citations:LocalCitation[],hits:LocalEvidenceHit[],allowWhitespaceNormalization=false){
    const quoted=new Set<string>();
    for(const citation of citations){
      const hit=hits.find(h=>h.sourceId===citation.sourceId);
      if(!hit||!citation.quote.trim()||!(allowWhitespaceNormalization?quoteRange(hit,citation.quote):hit.excerpt.includes(citation.quote)))throw new AIServiceError('invalid_output','AI 引用的本地资料不存在，或引用文字不在本次实际检索片段中。');
      quoted.add(citation.sourceId);
    }
    if(ids.some(id=>!hits.some(h=>h.sourceId===id)||!quoted.has(id)))throw new AIServiceError('invalid_output','AI 引用标识或原文摘录未通过本地证据验证，未授权执行。');
  }
  detailedReferences(citations:DetailedCitation[],hits:LocalEvidenceHit[],corpus:LocalCorpus){
    this.validateLocalHits(hits,corpus);const ids=new Set<string>();
    for(const c of citations){
      const hit=hits.find(h=>h.sourceId===c.sourceId),source=corpus.documents.find(d=>d.sourceId===c.sourceId);
      if(!hit||!source||evidenceAdmission(hit).status!=='VERIFIED'||ids.has(c.citationId)||c.documentId!==hit.sourceId||c.chunkId!==chunkIdentity(hit)||c.sha256!==hit.sha256||c.evidenceType!==hit.sourceType)throw new AIServiceError('invalid_output','引用的资料、片段、哈希、版本或审核状态不匹配。');
      const range=quoteRange(hit,c.quote);
      if(!range||!(source.webProvenance?c.pageNumber===null&&source.webProvenance.articles.some(a=>range.start>=a.start&&range.end<=a.end&&a.label===c.clause):c.pageNumber!==null&&excerptPages(hit,range.start,range.end)?.includes(c.pageNumber))||!matchesCitationClause(source.body,range.start,range.end,c.clause))throw new AIServiceError('invalid_output',`引用原文、PDF页码或条款与该片段不一致。来源 ${c.sourceId}，引用 ${c.citationId}，页码 ${c.pageNumber??'网页'}，条款 ${c.clause}。`);
      ids.add(c.citationId);
    }
  }
  localItems(hits:LocalEvidenceHit[]):EvidenceItem[]{
    // These are local-file citations, never manufactured native search annotations.
    // URL-less/non-allowlisted documents stay visible as local hits but cannot
    // satisfy the existing URL-based legal sufficiency policy.
    return hits.filter(hit=>!!hit.originalUrl&&allowedURL(hit.originalUrl)).map(hit=>{
      const metadata=hit.provenance||hit.webProvenance?hit.metadata:sourceMetadata(hit.originalUrl!,hit.title);
      return EvidenceItemSchema.parse({...hit.metadata,...metadata,evidenceId:hit.sourceId,title:hit.title,publisher:hit.issuingOrganization,url:hit.originalUrl,
        originalUrl:hit.originalUrl,publishedAt:hit.publishedAt,retrievedAt:null,sourceType:hit.sourceType,
        peerReviewStatus:['peer_reviewed_research','international_research','preprint'].includes(hit.sourceType)?'unverified':'not_applicable',jurisdiction:hit.jurisdiction,
        relevantFinding:hit.excerpt.slice(0,1400),relevanceToScenario:'本地已审核正文检索片段；适用范围、法律效力和现场执行条件仍需分别审核。',
        limitations:['本地资料，不是本次实时网页检索。','文件一致性与逐字引用通过不等于确认现行法律效力或现场安全容量。'],supportingClaims:[{claimId:`${hit.sourceId}-excerpt`,text:hit.excerpt.slice(0,1400)}]});
    });
  }
  validate(items:unknown[],citations:URLCitation[]):EvidenceItem[]{
    const urls=new Set(citations.map(c=>c.url));const ids=new Set<string>();
    return items.map(value=>{
      const item=EvidenceItemSchema.parse(value);
      if(!allowedURL(item.url)||!urls.has(item.url)||ids.has(item.evidenceId))throw new AIServiceError('invalid_output','证据引用未出现在真实检索注解中，已拒绝该结果。');
      ids.add(item.evidenceId);
      // Trust the reviewed catalog for legal metadata, never a model's assertion.
      const metadata=sourceMetadata(item.url,item.title);
      Object.assign(item,{country:metadata.country,jurisdiction:metadata.jurisdiction,region:metadata.region,issuingAuthority:metadata.issuingAuthority,documentNumber:metadata.documentNumber,
        legalStatus:metadata.legalStatus,legalForce:metadata.legalForce,effectiveAt:metadata.effectiveAt,expiresAt:metadata.expiresAt,lastVerifiedAt:metadata.lastVerifiedAt,applicableEventTypes:metadata.applicableEventTypes,sourceCategory:metadata.sourceCategory});
      // A publisher domain or model assertion does not verify peer review.
      if(item.peerReviewStatus==='verified'){
        item.peerReviewStatus='unverified';item.limitations.push('尚未独立核实同行评审状态，不能将模型判断作为审核证明。');
      }
      return item;
    });
  }
  references(ids:string[],items:EvidenceItem[]){
    if(ids.some(id=>!items.some(item=>item.evidenceId===id)))throw new AIServiceError('invalid_output','决策引用了证据包中不存在的证据编号。');
  }
}
