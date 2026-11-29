import {RehearsalJourney} from '../components/RehearsalJourney';
import { BranchExplanation } from "../components/BranchExplanation";
import { useState } from "react";
import { useWorkspace } from "../state/WorkspaceProvider";
import type { PlanId } from "../state/storage";
import { zh } from "../i18n/zh";
import { decisionText } from "../i18n/domain";
import { PageHeading, Panel, EmptyState, Status } from "../components/ui";
import { ComparisonPanel } from "../components/ComparisonPanel";
import { metricRows, downloadText } from "../services/reports";
import { clock } from "../utils/format";
export function ComparisonPage() {
  const w = useWorkspace(),
    [active, setActive] = useState<string>("");
  const pair = w.pairs.find((p) => p.id === active) ?? w.pairs[0];
  const names: Record<PlanId, string> = {
    baseline: zh.ui.baseline,
    "add-lane": decisionText()["add-lane"].recommendedAction,
    stagger: decisionText().stagger.recommendedAction,
    reassign: decisionText().reassign.recommendedAction,
  };
  const plans = Object.keys(names) as PlanId[];
  const records = w.pairs.length
    ? [
        ...(w.data.plans.includes("baseline")
          ? [{ id: "baseline", metrics: w.pairs[0].result.before.metrics }]
          : []),
        ...w.pairs.map((p) => ({ id: p.id, metrics: p.result.after.metrics })),
      ]
    : [];
  const exportData = () => {
    downloadText(
      "方案对比结果.json",
      JSON.stringify(
        {
          scenario: w.active,
          seed: pair?.result.seed,
          initialSnapshotId: pair?.result.initialSnapshotId,
          arrivalSchedule: pair?.result.arrivalSchedule,
          observationWindow: pair?.result.observationWindow,
          results: w.pairs.map((p) => ({
            id: p.id,
            applied: p.result.applied,
            at: p.result.at,
            before: p.result.before.metrics,
            after: p.result.after.metrics,
            analysis: p.result.analysis,
          })),
          notice: zh.disclaimer,
        },
        null,
        2,
      ),
      "application/json;charset=utf-8",
    );
  };
  return (
    <>
      <RehearsalJourney/>
      <PageHeading
        title={zh.page.comparison[0]}
        description={zh.page.comparison[1]}
        actions={
          <button
            className="button primary"
            disabled={
              w.data.plans.length < 2 ||
              w.progress !== null ||
              w.sim.snapshot.halted
            }
            onClick={() => void w.runComparison()}
          >
            {zh.ui.runCompare}
          </button>
        }
      />
      <Panel title={zh.ui.compareSelection}>
        <p className="muted">{zh.ui.compareHelp}</p>
        <div className="plan-options">
          {plans.map((id) => (
            <label
              key={id}
              className={`plan-option ${w.data.plans.includes(id) ? "selected" : ""}`}
            >
              <input
                type="checkbox"
                checked={w.data.plans.includes(id)}
                disabled={w.progress !== null}
                onChange={() => w.togglePlan(id)}
              />
              <span>
                <strong>{names[id]}</strong>
                <small>
                  {id === "baseline"
                    ? zh.ui.baselineHelp
                    : decisionText()[id].effect}
                </small>
              </span>
            </label>
          ))}
        </div>
      </Panel>
      {w.compareError && (
        <div className="notice danger-text" role="alert">
          {w.compareError}
        </div>
      )}
      {w.progress !== null ? (
        <Panel title={zh.ui.comparing}>
          <div className="comparison-progress">
            <progress max="1" value={w.progress} />
            <strong>{Math.round(w.progress * 100)}%</strong>
          </div>
          <p className="muted">{zh.ui.horizon}</p>
          <button className="button secondary" onClick={w.cancelComparison}>
            {zh.ui.cancelCompare}
          </button>
        </Panel>
      ) : !pair ? (
        <Panel>
          <EmptyState>{zh.ui.compareEmpty}</EmptyState>
          <p className="muted small">{zh.ui.compareFuture}</p>
        </Panel>
      ) : (
        <>
          <Panel
            title={zh.ui.comparisonResults}
            action={
              <button className="button secondary" onClick={exportData}>
                {zh.ui.exportData}
              </button>
            }
          >
            <details><summary>查看观测末尾的完整指标</summary><div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{zh.ui.metricDetail}</th>
                    {records.map((r) => (
                      <th key={r.id}>{names[r.id as PlanId]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {metricRows(records[0].metrics).map((row, index) => (
                    <tr key={row.key}>
                      <td>{row.label}</td>
                      {records.map((record) => {
                        const entry = metricRows(record.metrics)[index];
                        return (
                          <td key={record.id}>
                            {entry.value === null
                              ? entry.unavailable
                              : entry.format(entry.value)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div></details>
          </Panel>
          <Panel title={zh.ui.replay}>
            <div
              className="tabs"
              role="tablist"
              aria-label={zh.ui.comparedPlans}
            >
              {w.pairs.map((p) => (
                <button
                  role="tab"
                  aria-selected={pair.id === p.id}
                  className={pair.id === p.id ? "selected" : ""}
                  onClick={() => setActive(p.id)}
                  key={p.id}
                >
                  {names[p.id]}
                </button>
              ))}
            </div>
            <div className="replay-meta">
              <span>
                {zh.ui.seed} {pair.result.seed}
              </span>
              <span>
                {zh.ui.interventionAt} {clock(pair.result.at)}
              </span>
              <Status tone={pair.result.applied ? "success" : "warning"}>
                {pair.result.applied ? zh.ui.verified : zh.ui.notApplied}
              </Status>
            </div>
            {(!pair.result.before.complete || !pair.result.after.complete) && (
              <p className="notice">{zh.ui.incomplete}</p>
            )}
            <ComparisonPanel result={pair.result} config={w.active.config} />
            <details><summary>差异来源、日志与最终指标变化</summary><BranchExplanation result={pair.result} />
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{zh.ui.metricDetail}</th>
                    <th>{zh.ui.before}</th>
                    <th>{zh.ui.after}</th>
                    <th>{zh.ui.difference}</th>
                  </tr>
                </thead>
                <tbody>
                  {metricRows(pair.result.before.metrics).map((row, index) => {
                    const after = metricRows(pair.result.after.metrics)[index];
                    const delta =
                      row.value === null || after.value === null
                        ? null
                        : after.value - row.value;
                    return (
                      <tr key={row.key}>
                        <td>{row.label}</td>
                        <td>
                          {row.value === null
                            ? row.unavailable
                            : row.format(row.value)}
                        </td>
                        <td>
                          {after.value === null
                            ? after.unavailable
                            : after.format(after.value)}
                        </td>
                        <td
                          className={
                            delta === null || Math.abs(delta) < 0.05 || row.key === "staffWorkload"
                              ? ""
                              : delta < 0
                                ? "success-text"
                                : "danger-text"
                          }
                        >
                          {delta === null
                            ? "—"
                            : Math.abs(delta) < 0.05
                              ? zh.ui.unchanged
                              : `${delta > 0 ? "+" : "−"}${row.key === "staffWorkload" ? `${Math.abs(delta).toFixed(1)} ${zh.ui.percentagePoint}` : row.format(Math.abs(delta))}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div></details>
          </Panel>
        </>
      )}
    </>
  );
}
