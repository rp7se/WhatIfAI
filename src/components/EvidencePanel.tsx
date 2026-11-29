import type { Evidence } from "../types/decision";
import { zh, dateTime } from "../i18n/zh";
import { evidenceView, sourceTypeText } from "../i18n/domain";
import { Status, EmptyState } from "./ui";
import { KnowledgeMetadata } from './KnowledgeMetadata';
import { toEvidenceItem } from '../services/knowledge/compatibility';
import type { KnowledgeScenario } from '../types/evidence';
import { knowledgeText } from '../i18n/knowledge';
import { legalDocumentType } from '../services/knowledge/legalTypes';
export function EvidencePanel({
  evidence,
  compact = false,
  scenario,
}: {
  evidence: Evidence[];
  compact?: boolean;
  scenario?:KnowledgeScenario;
}) {
  if (!evidence.length) return <EmptyState>{zh.ui.evidenceEmpty}</EmptyState>;
  return (
    <div className="evidence-list">
      {evidence.map((e) => {
        const v = evidenceView(e);
        return (
          <article key={e.id} className="evidence-item">
            <div className="evidence-meta">
              <Status tone="blue">{legalDocumentType(e,e.knowledgeType?knowledgeText.sourceTypes[e.knowledgeType]:sourceTypeText[e.sourceType])}</Status>
              <span>
                {e.mode === "live" ? '已保存的检索记录' : zh.ui.builtin}
              </span>
            </div>
            <h3>{v.title}</h3>
            {v.title!==e.title&&<p className="external-title">
              {zh.ui.originalTitle}：{e.title}
            </p>}
            <p>{v.summary}</p>
            {!compact&&<KnowledgeMetadata item={toEvidenceItem(e)} scenario={scenario}/>}
            <div className="evidence-footer">
              <span>{v.organization}</span>
              <a href={e.url} target="_blank" rel="noreferrer">
                {zh.ui.original}
              </a>
            </div>
            {!compact && !e.knowledgeType && (
              <dl className="source-dates">
                <dt>{zh.ui.published}</dt>
                <dd>
                  {e.publishedAt && !Number.isNaN(Date.parse(e.publishedAt))
                    ? dateTime(e.publishedAt)
                    : zh.ui.notSupplied}
                </dd>
                <dt>{zh.ui.retrieved}</dt>
                <dd>
                  {e.retrievedAt ? dateTime(e.retrievedAt) : zh.ui.notLive}
                </dd>
              </dl>
            )}
          </article>
        );
      })}
    </div>
  );
}
