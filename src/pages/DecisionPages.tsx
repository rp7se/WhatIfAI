import {RehearsalJourney} from '../components/RehearsalJourney';
import { Link, useParams } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { useWorkspace } from "../state/WorkspaceProvider";
import { zh, dateTime } from "../i18n/zh";
import { analysisNotice, decisionText, proposalStatus } from "../i18n/domain";
import {
  PageHeading,
  Panel,
  Status,
  DataList,
  EmptyState,
} from "../components/ui";
import { DecisionPanel } from "../components/DecisionPanel";
import { EvidencePanel } from "../components/EvidencePanel";
import { AIIntelligencePanel } from '../components/AIIntelligencePanel';
import { aiText } from '../i18n/intelligence';
import {DecisionValidationRecord} from '../components/DecisionValidationRecord';
export function DecisionsPage() {
  const w = useWorkspace();
  return (
    <>
      <RehearsalJourney/>
      <PageHeading
        title={zh.page.decisions[0]}
        description={zh.page.decisions[1]}
        actions={
          <>
            <Link className="button secondary" to="/comparison">
              {zh.nav.comparison}（{w.data.plans.length}）
            </Link>
            <button
              className="button primary"
              disabled={!!w.intelligence.busy || !w.sim.started || w.sim.snapshot.halted || !w.sim.snapshot.causalEvents.some(e=>e.eventType!=='WORLD_INITIALIZED')}
              onClick={() => void w.intelligence.analyze(w.intelligence.providerConfigured===false)}
            >
              <RefreshCw size={15} className={w.intelligence.busy ? "spin" : ""} />
              {w.intelligence.busy ? zh.ui.analyzing : w.intelligence.providerConfigured===false?'开始本地演示分析':aiText.analyze}
            </button>
          </>
        }
      />
      <AIIntelligencePanel showTrigger={false}/>
      <DecisionValidationRecord/>
      {!w.intelligence.analysis&&<><div className="analysis-strip">
        <Status tone={w.analysis.aiMode === "openai" ? "success" : "neutral"}>
          {w.analysis.aiMode === "openai" ? zh.ui.liveAI : zh.ui.demo}
        </Status>
        <span>
          {zh.ui.analysisTime} {dateTime(w.analysis.generatedAt)}
        </span>
        {w.sim.snapshot.time - w.analysisAt > 120 && (
          <span className="warning-text">{zh.ui.stale}</span>
        )}
      </div>
      <DecisionPanel
        proposals={w.analysis.decisions}
        evidence={w.analysis.evidence}
        onApply={w.requestApproval}
        onAdd={(p) => w.addPlan(p.id)}
        selected={w.data.plans}
        disabled={w.sim.snapshot.halted || w.sim.snapshot.complete}
      />
      <Panel title={zh.ui.analysisNotice}>
        <p>{analysisNotice(w.analysis)}</p>
        <p className="muted">{zh.ui.reviewHint}</p>
      </Panel>
      </>}
    </>
  );
}
export function DecisionDetailPage() {
  const w = useWorkspace(),
    { id } = useParams();
  const proposal = w.analysis.decisions.find((p) => p.id === id);
  if (!proposal)
    return (
      <EmptyState action={<Link to="/decisions">{zh.nav.decisions}</Link>}>
        {zh.ui.noDecision}
      </EmptyState>
    );
  return (
    <>
      <PageHeading
        title={proposal.recommendedAction}
        description={decisionText()[proposal.id].effect}
        actions={
          <>
            <button
              className="button secondary"
              onClick={() => w.addPlan(proposal.id)}
              disabled={w.data.plans.includes(proposal.id)}
            >
              {w.data.plans.includes(proposal.id)
                ? zh.ui.addedCompare
                : zh.ui.addCompare}
            </button>
            <Link className="button secondary" to="/comparison">
              {zh.nav.comparison}
            </Link>
            <button
              className="button primary"
              disabled={
                !proposal.feasible ||
                w.sim.snapshot.halted ||
                w.sim.snapshot.complete
              }
              onClick={() => w.requestApproval(proposal)}
            >
              {zh.ui.applyDecision}
            </button>
          </>
        }
      />
      <Panel title={zh.ui.reasoning}>
        <div className="section-heading">
          <Status tone={proposal.status === "Recommended" ? "blue" : "warning"}>
            {proposalStatus[proposal.status]}
          </Status>
          <span className="muted">
            {zh.ui.evidenceCount} {proposal.evidence.length}
          </span>
        </div>
        <p>{proposal.reasoning}</p>
        <DataList
          values={[
            [zh.ui.coreEffect, decisionText()[proposal.id].effect],
            [zh.ui.prerequisites, proposal.constraint],
          ]}
        />
      </Panel>
      <div className="two-columns">
        <Panel title={zh.ui.advantages}>
          <ul className="text-list">
            {proposal.advantages.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Panel>
        <Panel title={zh.ui.risksTitle}>
          <ul className="text-list">
            {proposal.risks.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </Panel>
      </div>
      <Panel title={zh.ui.prerequisites}>
        <ul className="text-list">
          {proposal.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </Panel>
      <Panel title={zh.ui.evidenceBasis}>
        <EvidencePanel
          evidence={w.analysis.evidence.filter((e) =>
            proposal.evidence.includes(e.id),
          )}
          compact
        />
      </Panel>
      <p className="notice">{zh.ui.reviewHint}</p>
    </>
  );
}
