import {legalDocumentTypes} from '../../src/services/knowledge/legalTypes';
import {readFile,realpath,stat} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {LocalManifestSchema} from '../../src/types/localKnowledge';
import {CHINA_KNOWLEDGE} from '../../src/services/knowledge/chinaCatalog';
import {HANDAN_REGION,regionMatches,assessEvidence,defaultKnowledgeScenario} from '../../src/services/knowledge/policy';
import type {EvidenceRegion} from '../../src/types/evidence';
import type {KnowledgeAudit,KnowledgeAuditRecord} from '../../src/types/knowledgeAudit';
import {LocalKnowledgeService} from './LocalKnowledgeService';
import {evidenceAdmission} from './EvidenceValidator';

const sha=(bytes:string|Uint8Array)=>createHash('sha256').update(bytes).digest('hex');

// Audit data is never an arbitrary file reader. In particular .env, parent paths,
// symlinks outside knowledge, and source titles can never select a file.
async function fileHash(root:string,value:string|null|undefined){
 if(!value)return null;
 const relative=value.replace(/^knowledge\//,'');
 if(!/^(?:originals\/.+\.(?:pdf|html)|documents\/.+\.(?:md|txt))$/i.test(relative)||relative.includes('\\')||relative.split('/').includes('..'))return null;
 try{const base=await realpath(root),actual=await realpath(path.join(base,relative)),rel=path.relative(base,actual);if(!rel||rel.startsWith('..')||path.isAbsolute(rel))return null;const s=await stat(actual);if(!s.isFile()||s.size>100*1024*1024)return null;return {filePath:'knowledge/'+relative,sha256:sha(await readFile(actual))};}catch{return null;}
}
export async function buildKnowledgeAudit(knowledge:LocalKnowledgeService,region:EvidenceRegion|null=HANDAN_REGION):Promise<KnowledgeAudit>{
 const corpus=await knowledge.load(),issues:string[]=[];
 if(corpus.inventory.status==='invalid')throw new Error('audit-manifest-invalid');
 // These two immutable records preserve exactly what earlier phases reviewed.
 const historical=JSON.parse(await readFile(path.resolve('knowledge/handan-audit.json'),'utf8'));
 const oldRows=historical.previousTwelveIndexes as {sourceId:string}[];
 const originalIndex=JSON.parse(await readFile(path.resolve('artifacts/phase2-4/knowledge-inventory.json'),'utf8')).chinaIndex as {sourceId:string}[];
 const originalIds=originalIndex.map(row=>row.sourceId);
 if(originalIds.length!==new Set(originalIds).size)issues.push('原始索引存在重复sourceId。');
 if(originalIds.some(id=>!CHINA_KNOWLEDGE.some(e=>e.evidenceId===id))||CHINA_KNOWLEDGE.some(e=>!originalIds.includes(e.evidenceId)))issues.push('原始索引与当前清单不一致，不能声称全部保留。');
 const manifest=LocalManifestSchema.parse(JSON.parse(await readFile(path.join(knowledge.root,knowledge.manifestName),'utf8')));
 const records:KnowledgeAuditRecord[]=[];
 const ids=[...new Set([...CHINA_KNOWLEDGE.map(e=>e.evidenceId),...historical.sources.map((r:{sourceId:string})=>r.sourceId),...manifest.documents.map(d=>d.sourceId)])] as string[];
 for(const sourceId of ids){
  const d=manifest.documents.find(d=>d.sourceId===sourceId),index=CHINA_KNOWLEDGE.find(e=>e.evidenceId===sourceId),review=historical.sources.find((r:{sourceId:string})=>r.sourceId===sourceId),p=d?.provenance??d?.webProvenance;
  const body=await fileHash(knowledge.root,d?.filePath),original=await fileHash(knowledge.root,p?.originalFile),filing=['hd-warning-dissemination-2026','hd-weather-defense-notice-2026'].includes(sourceId);
  const capture=await fileHash(knowledge.root,d?.webProvenance?.originalFile??(filing?review?.originalFilePath:null));
  const bodyOK=!!body&&body.sha256===d?.sha256,originalOK=!!original&&original.sha256===p?.originalSha256;
  const sourceVerified=!!p&&p.verificationStatus==='SOURCE_VERIFIED'&&(!d?.provenance||d.provenance.originalSourceStatus==='VERIFIED');
  const fullTextObtained=!!body&&!!d&&d.contentKind!=='summary';
  const versionVerified=sourceVerified&&originalOK&&bodyOK&&fullTextObtained&&p?.extractionStatus==='CONTENT_VERIFIED'&&d?.reviewStatus==='verified'&&!!d.publishedAt;
  const sourceRegion=d?.metadata.region??index?.region??(review?.jurisdiction?.city?HANDAN_REGION:review?.jurisdiction?.province?{code:'CN-13',name:'河北省',level:'province' as const}:null);
  const applicable=regionMatches(sourceRegion,region),loaded=corpus.documents.find(doc=>doc.sourceId===sourceId);
  const timeOK=(!d?.metadata.expiresAt||Date.parse(d.metadata.expiresAt)>Date.now())&&(!d?.metadata.effectiveAt||Date.parse(d.metadata.effectiveAt)<=Date.now());
  const currentValidityConfirmed=timeOK&&sourceVerified&&originalOK&&versionVerified&&p?.versionStatus==='CURRENT'&&d?.metadata.legalStatus==='in_force';
  const indexed=!!loaded&&applicable&&timeOK&&!['expired','repealed','draft'].includes(d?.metadata.legalStatus??'unknown');
  const admitted=indexed&&currentValidityConfirmed&&evidenceAdmission(loaded as never).status==='VERIFIED';
  const status:KnowledgeAuditRecord['status']=review?.legalStatus==='DRAFT_ONLY'?'DRAFT_ONLY':review?.legalStatus==='NOT_FOUND'?'NOT_FOUND':!applicable?'NOT_APPLICABLE':p?.versionStatus==='SUPERSEDED'?'VERIFIED_HISTORICAL':currentValidityConfirmed&&admitted?'VERIFIED_CURRENT':versionVerified?'VERIFIED_VERSION_ONLY':fullTextObtained?'FULL_TEXT_IMPORTED':'METADATA_ONLY';
  const aliasOf=sourceId==='cn-rain-warning-guide'?'cn-weather-warning-rule':null;
  const notes:string[]=[review?.verificationNotes??index?.scopeNote??'原文、版本和适用性仍须核实。'];
  if(filing)notes.push('此处网页SHA仅核验备案目录抓取；法规原件路径和原件SHA均为空。');
  if(aliasOf)notes.push('同一预警办法附件的索引别名，不重复计算为独立正文或来源。');
  if(body&&!bodyOK||original&&!originalOK)issues.push(sourceId+'：文件哈希不匹配。');
  const indirect=d?.metadata.applicability==='indirect_reference'||d?.metadata.legalForce==='administrative_guidance'||!!index&&assessEvidence(index,defaultKnowledgeScenario(200,true,region)).applicability==='indirect_reference';
  records.push({sourceId,title:d?.title??review?.documentTitle??index?.title??sourceId,issuingAuthority:d?.issuingOrganization??review?.issuingAuthority??index?.publisher??null,documentType:legalDocumentTypes[sourceId]??'资料类型待核实',documentNumber:d?.metadata.documentNumber??review?.documentNumber??index?.documentNumber??null,officialSourceUrl:d?.originalUrl??review?.officialSourceUrl??index?.url??null,region:sourceRegion,publishedAt:d?.publishedAt??review?.publishedAt??index?.publishedAt??null,
   status,originalFileObtained:!!original,fullTextObtained,documentHashVerified:originalOK,bodyHashVerified:bodyOK,captureHashVerified:!!capture&&(d?.webProvenance?capture.sha256===d.webProvenance.originalSha256:capture.sha256===review?.sha256),sourceVerified,versionVerified,currentValidityConfirmed,indexedForRetrieval:indexed,decisionAdmitted:admitted,
   originalFilePath:original?.filePath??null,originalDocumentSha256:original?.sha256??null,expectedOriginalDocumentSha256:p?.originalSha256??null,bodyFilePath:body?.filePath??null,bodySha256:body?.sha256??null,expectedBodySha256:d?.sha256??null,captureFilePath:capture?.filePath??null,captureSha256:capture?.sha256??null,captureRole:capture?filing?'filing_directory':'full_text':null,
   aliasOf,amends:sourceId==='cn-emergency-law-amendment-2026'?'cn-emergency-law-2024':null,applicability:!applicable?'excluded':indirect?'indirect':admitted?'direct':'unknown',notes,
   pageMapping:d?.provenance?.pages??[],articleMapping:d?.webProvenance?.articles??[],mappingVerified:!!loaded});
 }
 const legacyCrosswalk=CHINA_KNOWLEDGE.map(e=>{const r=records.find(r=>r.sourceId===e.evidenceId)!;return {sourceId:e.evidenceId,hasOwnBody:r.fullTextObtained,aliasOf:r.aliasOf,inHistoricalTenRowSubset:oldRows.some(row=>row.sourceId===e.evidenceId),status:r.status};});
 const counts={originalIndexCount:originalIndex.length,currentLegacyIndexCount:legacyCrosswalk.length,historicalMetadataSubsetCount:oldRows.length,legacyWithOwnBody:legacyCrosswalk.filter(r=>r.hasOwnBody).length,legacyWithoutOwnBody:legacyCrosswalk.filter(r=>!r.hasOwnBody).length,legacyAliasCount:legacyCrosswalk.filter(r=>r.aliasOf).length,legacyNotApplicableCount:legacyCrosswalk.filter(r=>r.status==='NOT_APPLICABLE').length,documentRecordCount:manifest.documents.length,fullTextCount:records.filter(r=>r.fullTextObtained).length,indexedForRetrievalCount:records.filter(r=>r.indexedForRetrieval).length,decisionAdmittedCount:records.filter(r=>r.decisionAdmitted).length,registryRecordCount:records.length};
 return {schemaVersion:1,manifestName:knowledge.manifestName,region,revision:sha(JSON.stringify([corpus.inventory.revision,records])),records,counts,legacyCrosswalk,issues};
}
