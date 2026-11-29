import { useState } from "react";
import { Link } from "react-router-dom";
import type { Proposal, Evidence } from "../types/decision";
import { decisionText, proposalStatus } from "../i18n/domain";
import { zh } from "../i18n/zh";
import { Status } from "./ui";
import { EvidencePanel } from "./EvidencePanel";
export function DecisionPanel({
  proposals,
  evidence,
  onApply,
  onAdd,
  selected,
  disabled = false,
}: {
  proposals: Proposal[];
  evidence: Evidence[];
  onApply: (p: Proposal) => void;
  onAdd: (p: Proposal) => void;
  selected: string[];
  disabled?: boolean;
}) {
  const [expanded, setExpanded] = useState<string[]>([]);
  return (
    <div className="decision-list">
      {proposals.map((p, index) => (
        <article
          className={`decision-card ${p.status === "Recommended" ? "recommended" : ""}`}
          key={p.id}
        >
          <div className="decision-header">
            <span className="decision-rank">
              {zh.ui.rank} {String(index + 1).padStart(2, "0")}
            </span>
            <Status
              tone={
                p.status === "Recommended"
                  ? "blue"
                  : p.feasible
                    ? "neutral"
                    : "warning"
              }
            >
              {proposalStatus[p.status]}
            </Status>
            <span className="evidence-count">
              {zh.ui.evidenceCount}：{p.evidence.length}
            </span>
          </div>
          <h2>{p.recommendedAction}</h2>
          <p className="decision-effect">{decisionText()[p.id].effect}</p>
          <div className="decision-preview">
            <div>
              <span>{zh.ui.prerequisites}</span>
              <p>{p.assumptions[0]}</p>
            </div>
            <div>
              <span>{zh.ui.mainRisk}</span>
              <p>{p.risks[0]}</p>
            </div>
          </div>
          <button
            className="text-button"
            aria-expanded={expanded.includes(p.id)}
            onClick={() =>
              setExpanded((ids) =>
                ids.includes(p.id)
                  ? ids.filter((id) => id !== p.id)
                  : [...ids, p.id],
              )
            }
          >
            {expanded.includes(p.id) ? zh.ui.collapse : zh.ui.assumptions}
          </button>
          {expanded.includes(p.id) && (
            <div className="decision-expanded">
              <h3>{zh.ui.reasoning}</h3>
              <p>{p.reasoning}</p>
              <h3>{zh.ui.risksTitle}</h3>
              <ul>
                {p.risks.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <h3>{zh.ui.prerequisites}</h3>
              <ul>
                {p.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
              <EvidencePanel
                evidence={evidence.filter((e) => p.evidence.includes(e.id))}
                compact
              />
            </div>
          )}
          <div className="decision-actions">
            <Link className="button secondary" to={`/decisions/${p.id}`}>
              {zh.ui.viewDecision}
            </Link>
            <button
              className="button secondary"
              disabled={selected.includes(p.id)}
              onClick={() => onAdd(p)}
            >
              {selected.includes(p.id) ? zh.ui.addedCompare : zh.ui.addCompare}
            </button>
            <button
              className="button primary"
              disabled={!p.feasible || disabled}
              onClick={() => onApply(p)}
            >
              {zh.ui.applyDecision}
            </button>
          </div>
          {!p.feasible && <p className="constraint">{p.constraint}</p>}
        </article>
      ))}
    </div>
  );
}
