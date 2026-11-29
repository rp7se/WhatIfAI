import { z } from 'zod';
import { EvidenceSourceTypeSchema,evidenceMetadataShape } from './evidence';

export const PDFProvenanceSchema=z.object({
  originalFile:z.string().min(1),originalSha256:z.string().regex(/^[a-f0-9]{64}$/),originalSize:z.number().int().positive(),pageCount:z.number().int().positive(),
  revisionDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  verificationStatus:z.enum(['SOURCE_VERIFIED','SOURCE_UNVERIFIED']),
  extractionStatus:z.enum(['EXTRACTED','CONTENT_VERIFIED','OCR_REQUIRED']),
  versionStatus:z.enum(['CURRENT','UNKNOWN','SUPERSEDED','DUPLICATE']),
  extractionMethod:z.enum(['pdf_text','windows_ocr']),
  originalSourceStatus:z.enum(['VERIFIED','SOURCE_UNVERIFIED']).optional(),
  pages:z.array(z.object({page:z.number().int().positive(),start:z.number().int().nonnegative(),end:z.number().int().positive()}).strict()).min(1),
}).strict();

export const WebProvenanceSchema=z.object({
  carrier:z.literal('official_html'),originalFile:z.string().min(1),originalSha256:z.string().regex(/^[a-f0-9]{64}$/),originalSize:z.number().int().positive(),
  fetchedAt:z.iso.datetime(),verificationStatus:z.enum(['SOURCE_VERIFIED','SOURCE_UNVERIFIED']),versionStatus:z.enum(['CURRENT','UNKNOWN','SUPERSEDED']),
  extractionStatus:z.enum(['CONTENT_VERIFIED','PENDING']),
  articles:z.array(z.object({label:z.string().min(1).max(180),start:z.number().int().nonnegative(),end:z.number().int().positive()}).strict()).min(1),
}).strict();
export const LocalDocumentSchema=z.object({
  sourceId:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,89}$/),title:z.string().min(1).max(500),
  issuingOrganization:z.string().min(1).max(300),sourceType:EvidenceSourceTypeSchema,
  jurisdiction:z.string().min(1).max(80),publishedAt:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  originalUrl:z.url().refine(value=>['http:','https:'].includes(new URL(value).protocol)).nullable(),filePath:z.string().min(1).max(300),sha256:z.string().regex(/^[a-f0-9]{64}$/),
  contentKind:z.enum(['original_text','verified_transcription','summary']),reviewStatus:z.enum(['verified','pending']),
  reviewedBy:z.string().min(1).nullable(),reviewedAt:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  metadata:z.object(evidenceMetadataShape).strict(),
  provenance:PDFProvenanceSchema.optional(),
  webProvenance:WebProvenanceSchema.optional(),
}).strict();
export const LocalManifestSchema=z.object({version:z.literal(1),documents:z.array(LocalDocumentSchema).max(500)}).strict();
export type LocalDocument=z.infer<typeof LocalDocumentSchema>;
export type LoadedLocalDocument=LocalDocument&{body:string};
export type LocalEvidenceHit=LocalDocument&{evidenceId:string;excerpt:string;excerptStart:number;excerptEnd:number;pageOrSection:string|null;retrievalScore:number;pdfPages?:number[];documentId?:string;chunkId?:string};
export type LocalKnowledgeInventory={status:'not_imported'|'ready'|'needs_review'|'invalid';indexOnlyCount:number;listedDocuments:number;readableDocuments:number;usableDocuments:number;revision:string;issues:{sourceId:string|null;reason:string}[]};
export type LocalCorpus={documents:LoadedLocalDocument[];inventory:LocalKnowledgeInventory};
export const LocalCitationSchema=z.object({sourceId:z.string().min(1).max(90),quote:z.string().min(2).max(1400)}).strict();
export type LocalCitation=z.infer<typeof LocalCitationSchema>;
export const DetailedCitationSchema=LocalCitationSchema.extend({
  citationId:z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/),documentId:z.string().min(1).max(90),chunkId:z.string().regex(/^[a-f0-9]{64}$/),
  pageNumber:z.number().int().positive().nullable(),clause:z.string().min(1).max(180),sha256:z.string().regex(/^[a-f0-9]{64}$/),evidenceType:EvidenceSourceTypeSchema,
}).strict();
export type DetailedCitation=z.infer<typeof DetailedCitationSchema>;
export type EvidenceAdmission={sourceId:string;title:string;status:'VERIFIED'|'SOURCE_UNVERIFIED'|'VERSION_UNVERIFIED';reason:string};
export type LocalReasoning={mainRisks:string[];monitoringIndicators:string[];chainEvents:string[];confidence:'low'|'medium'|'high';evidenceCitations:(LocalCitation&Partial<Omit<DetailedCitation,keyof LocalCitation>>)[]};
