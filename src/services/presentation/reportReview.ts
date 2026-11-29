import {z} from 'zod';
import type {DecisionAnalysis,AIApplyReceipt} from '../../types/intelligence';
import {analysisModeLabel} from '../../i18n/analysisMode';
export const ReportReviewSchema=z.object({
 mode:z.string().max(100),analysisId:z.string().max(100),eventDescription:z.string().max(1400),summary:z.string().max(6000),
 risks:z.array(z.string().max(6000)).max(100),unknowns:z.array(z.string().max(6000)).max(100),
 citations:z.array(z.object({sourceId:z.string().max(100),title:z.string().max(500),quote:z.string().max(1400),page:z.number().int().positive().nullable(),clause:z.string().max(180).nullable(),url:z.url().refine(v=>{const u=new URL(v);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password;}).nullable()})).max(100),
 execution:z.object({time:z.number().nonnegative(),operation:z.string().max(2000),beforeVersion:z.string(),afterVersion:z.string(),beforeQueue:z.number().nonnegative(),afterQueue:z.number().nonnegative(),unreadyStations:z.number().nonnegative().nullable(),staffTasks:z.number().nonnegative().nullable()}).nullable(),
}).strict();
export type ReportReview=z.infer<typeof ReportReviewSchema>;
/** A small detached presentation record, not an execution token or new source. */
export function reportReview(analysis:DecisionAnalysis|null,receipt:AIApplyReceipt|null):ReportReview|undefined{
 if(!analysis)return undefined;
 const matching=receipt?.analysisId===analysis.analysisId&&receipt.beforeVersion===analysis.snapshotVersion&&(!receipt.outcome||receipt.outcome==='succeeded')?receipt:null;
 const hits=analysis.evidenceBundle.origin==='local_knowledge'?analysis.evidenceBundle.localEvidence??[]:[];
 return ReportReviewSchema.parse({mode:analysisModeLabel(analysis),analysisId:analysis.analysisId,eventDescription:analysis.eventDescription??'',summary:analysis.situationSummary,
 risks:analysis.localReasoning?.mainRisks??analysis.decisionOptions.flatMap(o=>o.risks),unknowns:[...analysis.unknowns,...analysis.limitations],
 citations:(analysis.localReasoning?.evidenceCitations??[]).flatMap(c=>{const hit=hits.find(h=>h.sourceId===c.sourceId);return hit&&c.quote.trim()&&hit.excerpt.replace(/\s/gu,'').includes(c.quote.replace(/\s/gu,''))&&analysis.evidenceBundle.admission?.some(a=>a.sourceId===c.sourceId&&a.status==='VERIFIED')?[{sourceId:c.sourceId,title:hit.title,quote:c.quote,page:c.pageNumber??null,clause:c.clause??null,url:hit.originalUrl}]:[];}),
 execution:matching?{time:matching.simulationTime,operation:matching.action.description,beforeVersion:matching.beforeVersion,afterVersion:matching.afterVersion,beforeQueue:matching.beforeMetrics.waiting,afterQueue:matching.afterMetrics.waiting,unreadyStations:matching.changes?.stations.filter(s=>s.afterEnabled&&!s.afterReady).length??null,staffTasks:matching.changes?.staff.length??null}:null});
}
