import { z } from 'zod';
import type { Metrics } from './simulation';
import type { EngineCheckpoint } from './world';
import type { ActionPrerequisite, DecisionAction } from './actions';
import { EvidenceSourceTypeSchema,evidenceMetadataShape } from './evidence';
import { LocalCitationSchema,DetailedCitationSchema,type LocalEvidenceHit,type LocalKnowledgeInventory,type LocalReasoning,type EvidenceAdmission } from './localKnowledge';

const copy=z.string().min(1).max(1400);
const copies=z.array(copy).max(12);
export const ActionTypeSchema=z.enum(['add-lane','stagger','reassign','reorder','baseline','conceptual']);
export const EvidenceItemSchema=z.object({
  ...evidenceMetadataShape,
  evidenceId:z.string().min(1).max(90),title:copy,publisher:copy,url:z.url(),
  publishedAt:z.string().nullable(),retrievedAt:z.string().nullable(),
  sourceType:EvidenceSourceTypeSchema,
  peerReviewStatus:z.enum(['verified','unverified','not_applicable','unknown']),
  jurisdiction:z.string().nullable(),relevantFinding:copy,relevanceToScenario:copy,
  limitations:copies,supportingClaims:z.array(z.object({claimId:copy,text:copy}).strict()).min(1).max(8),
}).strict();
export type EvidenceItem=z.infer<typeof EvidenceItemSchema>;
export type URLCitation={type:'url_citation';url:string;title:string;start_index:number;end_index:number;provider?:'anthropic_native';cited_text?:string};
export type EvidenceBundle={
  evidence:EvidenceItem[];citations:URLCitation[];researchText:string;
  status:'ready'|'insufficient_evidence'|'local_demo';queryFingerprint:string;queries:string[];
  missingCategories:string[];retrievedAt:string|null;cacheStatus?:'fresh'|'cached';
  origin?:'local_knowledge'|'native_search';localEvidence?:LocalEvidenceHit[];knowledgeInventory?:LocalKnowledgeInventory;
  admission?:EvidenceAdmission[];nativeSearchState?:import('../../server/ai/SearchDiagnostics').SearchState|null;
};
const factField=z.enum(['people.total','people.arrived','people.notArrived','people.checkedIn','people.notCheckedIn','people.arrivedNotCheckedIn','people.queued','people.moving','people.staff','people.totalAgents','simulationTime']);
const claim=z.object({kind:z.enum(['legal','inference','assumption']),text:copy,rationale:copy,citationIds:z.array(z.string()).max(8),snapshotFields:z.array(factField).max(8)}).strict();
export const OptionDetailsSchema=z.object({
  executionOrder:z.array(ActionTypeSchema).max(1),resourceRequirements:copies.min(1),dependencies:copies,assumptions:copies,
  monitoringIndicators:copies.min(1),reversibility:copy,fallback:copy,
  chainEvents:z.array(z.object({triggerAction:ActionTypeSchema,expectedChange:copy,affectedEntities:z.array(z.string()).min(1).max(16),possibleEvent:copy,risks:copies.min(1),monitoringIndicators:copies.min(1),confidence:z.enum(['low','medium','high']),classification:z.literal('hypothesis'),rationale:copy,citationIds:z.array(z.string()).max(8),snapshotFields:z.array(factField).max(8)}).strict()).min(1).max(6),
  claims:z.array(claim).min(1).max(8),
}).strict();
export const DecisionOptionSchema=z.object({
  decisionId:z.string().regex(/^[a-z][a-z0-9-]{0,59}$/),actionType:ActionTypeSchema,
  title:copy,description:copy,objective:copy,rationale:copy,prerequisites:copies,
  expectedEffects:copies,risks:copies,failureConditions:copies,sideEffects:copies,
  evidenceIds:z.array(z.string()).max(12),executable:z.boolean(),
}).strict();
export const AnalysisDraftSchema=z.object({
  status:z.enum(['ready','insufficient_context','insufficient_evidence','human_review_required','failed']),
  situationSummary:copy,observedFacts:copies,assumptions:copies,unknowns:copies,causalHypotheses:copies,
  decisionOptions:z.array(DecisionOptionSchema).min(2).max(3),recommendedOptionId:z.string().nullable(),
  recommendationRationale:copy,evidenceIds:z.array(z.string()).max(20),limitations:copies,
  humanReviewRequired:z.literal(true),
}).strict();
export type DecisionOption=z.infer<typeof DecisionOptionSchema>&{actionParameters?:Record<string,never>;details?:z.infer<typeof OptionDetailsSchema>};
export const LocalAnalysisDraftSchema=AnalysisDraftSchema.extend({
  mainRisks:copies.min(1),monitoringIndicators:copies.min(1),chainEvents:copies,
  confidence:z.enum(['low','medium','high']),evidenceCitations:z.array(LocalCitationSchema).max(24),
}).strict();
export const DecisionReasoningSchema=z.object({
  facts:z.array(z.object({field:factField,value:z.number().finite()}).strict()).min(1).max(16),
  rejectedAlternatives:z.array(z.object({optionId:z.string(),reason:copy}).strict()).min(1).max(2),
  revisitConditions:copies.min(1),
  comparison:z.array(z.object({optionId:z.string(),safety:copy,riskControl:copy,resourceDemand:copy,flowEffects:copy,queueEffects:copy,capacity:copy,difficulty:copy,secondaryRisks:copy,reversibility:copy,fallback:copy}).strict()).min(2).max(3),
}).strict();
// Extends the existing model contract; historical/non-PDF analyses retain v1.
export const DecisionDraftV2Schema=LocalAnalysisDraftSchema.extend({
  observedFacts:copies.max(0),
  evidenceCitations:z.array(DetailedCitationSchema).max(24),decisionReasoning:DecisionReasoningSchema,
  decisionOptions:z.array(DecisionOptionSchema.extend({actionParameters:z.object({}).strict(),details:OptionDetailsSchema,
    prerequisites:copies.min(1),expectedEffects:copies.min(1),risks:copies.min(1),failureConditions:copies.min(1),sideEffects:copies.min(1)}).strict()).min(2).max(3),
}).strict();
export type DecisionValidation={ok:boolean;checks:ActionPrerequisite[];reasons:string[]};
export type UsageRecord={model:string|null;responseIds:string[];inputTokens:number|null;outputTokens:number|null;totalTokens:number|null;webSearchCalls:number;durationMs:number;cached:boolean;outcome?:'success'|'failed'};
export type DecisionAnalysis=Omit<z.infer<typeof AnalysisDraftSchema>,'decisionOptions'>&{
  analysisId:string;scenarioId:string;eventId:string|null;snapshotVersion:string;simulationTime:number;
  generatedAt:string;mode:'LIVE_AI'|'LOCAL_DEMO';evidenceBundle:EvidenceBundle;usage:UsageRecord;
  decisionOptions:(DecisionOption&{validation:DecisionValidation})[];
  localReasoning?:LocalReasoning;eventDescription?:string;
  schemaVersion?:2;context?:import('../../server/ai/DecisionContext').DecisionContext;contextHash?:string;decisionReasoning?:z.infer<typeof DecisionReasoningSchema>;
};
export type AIErrorCode='LIVE_SEARCH_UNAVAILABLE'|'missing_key'|'invalid_key'|'model_unavailable'|'rate_limit'|'timeout'|'cancelled'|'incomplete'|'refusal'|'invalid_output'|'provider_error'|'invalid_context'|'stale_snapshot'|'unsupported_action'|'prerequisite_failed'|'confirmation_required'|'expired_approval'|'not_found'|'validation_failed'|'execution_failed';
export type ExecutionFailureReceipt={analysisId:string;decisionId:string;actionType:string;beforeVersion:string;simulationTime:number;accepted:false;reportedOutcome:'partial'|'failed'|'unavailable';beforeMetrics:Metrics;afterMetrics:null;successfulActions:null;failedActions:{actionType:string;code:AIErrorCode;message:string}[]};
export type AIErrorBody={mode:'LOCAL_DEMO';error:{code:AIErrorCode;message:string;retryable:boolean};cachedEvidence?:EvidenceBundle;executionFailure?:ExecutionFailureReceipt};
export type AIValidationResult=DecisionValidation&{validationToken:string|null;snapshotVersion:string;action:DecisionAction|null;contextHash?:string;actionHash?:string};
export type AIApplyReceipt={
  commandId:string;analysisId:string;decisionId:string;beforeVersion:string;afterVersion:string;
  simulationTime:number;beforeMetrics:Metrics;afterMetrics:Metrics;checkpoint:EngineCheckpoint;
  action:DecisionAction;comparisonKind:'before_after_actual';
  outcome?:'succeeded'|'partial'|'failed';
  beforeCheckpoint?:EngineCheckpoint;changes?:{zones:{id:string;before:number;after:number}[];staff:{id:string;before:string;after:string;beforePosition:{x:number;y:number};afterPosition:{x:number;y:number};destination:{x:number;y:number}}[];eventsAdded:string[];stations:{id:string;beforeEnabled:boolean;afterEnabled:boolean;beforeReady:boolean;afterReady:boolean}[];people:{before:number;after:number};queue:{before:number;after:number};actions:{actionType:string;status:'succeeded'|'failed';reason:string|null}[]};
};
export type DecisionLifecycle='ANALYSIS_PENDING'|'ANALYSIS_RUNNING'|'ANALYSIS_COMPLETED'|'INSUFFICIENT_EVIDENCE'|'VALIDATION_FAILED'|'READY_FOR_REVIEW'|'APPROVED'|'REJECTED'|'STALE'|'EXECUTING'|'EXECUTED'|'EXECUTION_FAILED'|'CANCELLED';
export type AnalysisProgress={requestId:string;state:DecisionLifecycle;steps:{step:'snapshot'|'event'|'retrieval'|'evidence'|'claude'|'options'|'validation'|'review';status:'running'|'completed'|'failed'}[];analysisId:string|null;errorCode:AIErrorCode|null};
