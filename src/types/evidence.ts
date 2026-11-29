import { z } from 'zod';

export const EvidenceSourceTypeSchema=z.enum(['national_law','administrative_regulation','departmental_policy','national_standard','industry_standard','local_regulation','official_guidance','peer_reviewed_research','official_incident_report','international_research','other','preprint']);
export const RegionSchema=z.object({code:z.string(),name:z.string(),level:z.enum(['province','city'])});
// Optional fields preserve old saved reports and historical API payloads.
export const evidenceMetadataShape={
  country:z.string().nullable().optional(),region:RegionSchema.nullable().optional(),
  issuingAuthority:z.string().nullable().optional(),documentNumber:z.string().nullable().optional(),
  legalStatus:z.enum(['in_force','expired','repealed','draft','unknown']).optional(),
  legalForce:z.enum(['binding','administrative_guidance','recommended_standard','research_evidence','case_observation','unknown']).optional(),
  effectiveAt:z.string().nullable().optional(),expiresAt:z.string().nullable().optional(),lastVerifiedAt:z.string().nullable().optional(),
  applicability:z.enum(['directly_applicable','indirect_reference','not_applicable','unknown']).optional(),
  applicableEventTypes:z.array(z.string()).optional(),scenarioTags:z.array(z.string()).optional(),
  sourceCategory:z.enum(['china_primary','local_reference','international_supplementary','unclassified']).optional(),
  originalUrl:z.url().optional(),linkStatus:z.enum(['verified','failed','not_checked']).optional(),
  linkCheckedAt:z.string().nullable().optional(),scopeNote:z.string().optional(),
  applicabilityReason:z.string().optional(),
};
export type EvidenceSourceType=z.infer<typeof EvidenceSourceTypeSchema>;
export type EvidenceMetadata=z.infer<z.ZodObject<typeof evidenceMetadataShape>>;
export type EvidenceRegion=z.infer<typeof RegionSchema>;
export type KnowledgeScenario={jurisdiction:string;country:string;displayName:string;region:EvidenceRegion|null;eventType:string;participants:number;rain:boolean};
export const DEFAULT_JURISDICTION={jurisdiction:'CN',country:'China',displayName:'中国大陆',region:null} as const;
