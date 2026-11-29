import type {EvidenceRegion} from './evidence';
export type KnowledgeStage='METADATA_ONLY'|'FULL_TEXT_IMPORTED'|'VERIFIED_VERSION_ONLY'|'VERIFIED_CURRENT'|'VERIFIED_HISTORICAL'|'DRAFT_ONLY'|'NOT_FOUND'|'NOT_APPLICABLE';
export type KnowledgeAuditRecord={
 sourceId:string;title:string;issuingAuthority:string|null;documentType:string;documentNumber:string|null;officialSourceUrl:string|null;region:EvidenceRegion|null;publishedAt:string|null;
 status:KnowledgeStage;originalFileObtained:boolean;fullTextObtained:boolean;documentHashVerified:boolean;bodyHashVerified:boolean;captureHashVerified:boolean;sourceVerified:boolean;versionVerified:boolean;currentValidityConfirmed:boolean;indexedForRetrieval:boolean;decisionAdmitted:boolean;
 originalFilePath:string|null;originalDocumentSha256:string|null;expectedOriginalDocumentSha256:string|null;bodyFilePath:string|null;bodySha256:string|null;expectedBodySha256:string|null;captureFilePath:string|null;captureSha256:string|null;captureRole:'full_text'|'filing_directory'|'supporting_capture'|null;
 aliasOf:string|null;amends:string|null;applicability:'direct'|'indirect'|'excluded'|'unknown';notes:string[];
 pageMapping:{page:number;start:number;end:number}[];articleMapping:{label:string;start:number;end:number}[];mappingVerified:boolean;
};
export type KnowledgeAudit={
 schemaVersion:1;manifestName:string;region:EvidenceRegion|null;revision:string;records:KnowledgeAuditRecord[];
 counts:{originalIndexCount:number;currentLegacyIndexCount:number;historicalMetadataSubsetCount:number;legacyWithOwnBody:number;legacyWithoutOwnBody:number;legacyAliasCount:number;legacyNotApplicableCount:number;documentRecordCount:number;fullTextCount:number;indexedForRetrievalCount:number;decisionAdmittedCount:number;registryRecordCount:number};
 legacyCrosswalk:{sourceId:string;hasOwnBody:boolean;aliasOf:string|null;inHistoricalTenRowSubset:boolean;status:KnowledgeStage}[];issues:string[];
};
