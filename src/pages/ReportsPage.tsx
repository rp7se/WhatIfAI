import {RehearsalJourney} from '../components/RehearsalJourney';
import {RehearsalSummary} from '../components/RehearsalSummary';
import {reportReview} from '../services/presentation/reportReview';
import { Link, useNavigate, useParams } from "react-router-dom";
import { Download, Printer, Save } from "lucide-react";
import { useWorkspace } from "../state/WorkspaceProvider";
import type { SavedReport } from "../state/storage";
import { zh, dateTime } from "../i18n/zh";
import { decisionText } from "../i18n/domain";
import {
  PageHeading,
  Panel,
  DataList,
  EmptyState,
  Status,
} from "../components/ui";
import { MetricsPanel } from "../components/MetricsPanel";
import { Timeline } from "../components/Timeline";
import { reportMarkdown, downloadText } from "../services/reports";
import { clock } from "../utils/format";
export function ReportsPage() {
  const w = useWorkspace(),
    { id } = useParams(),
    navigate = useNavigate(),
    s = w.sim.snapshot;
  const current: SavedReport = {
    decisionReview:reportReview(w.intelligence.analysis,w.intelligence.receipt),
    modelVersion: "simulation-2.0",
    id: "preview",
    scenarioId: w.active.id,
    scenarioName: w.active.name,
    createdAt: new Date().toISOString(),
    time: s.time,
    config: w.active.config,
    metrics: s.metrics,
    events: s.events,
    decisions: s.decisions,
    complete: s.complete,
    halted: s.halted,
    evidence: w.analysis.evidence,
  };
  const report = id ? w.data.reports.find((r) => r.id === id) : current;
  if (!report) return <EmptyState>{zh.ui.noRuns}</EmptyState>;
  return (
    <>
      <RehearsalJourney/>
      <PageHeading
        title={zh.page.reports[0]}
        description={zh.page.reports[1]}
        actions={
          <>
            <button className="button secondary" onClick={() => window.print()}>
              <Printer size={15} />
              {zh.ui.print}
            </button>
            <button
              className="button secondary"
              onClick={() => {
                downloadText(
                  `${report.scenarioName}-演练报告.md`,
                  reportMarkdown(report, report.evidence ?? []),
                );
                w.notify(zh.ui.reportExported);
              }}
            >
              <Download size={15} />
              {zh.ui.export}
            </button>
            <button
              className="button primary"
              onClick={() => navigate(`/reports/${w.saveReport()}`)}
            >
              <Save size={15} />
              {zh.ui.saveReport}
            </button>
          </>
        }
      />
      {report.modelVersion !== "simulation-2.0" && (
        <p className="notice">
          这是旧版演练快照，等待指标保留当时口径；使用新版指标请重新运行演练。
        </p>
      )}
      <div className="report-layout">
        <aside className="report-index panel">
          <h2>{zh.ui.savedReports}</h2>
          <Link className={!id ? "selected" : ""} to="/reports">
            {zh.ui.reportPreview}
          </Link>
          {w.data.reports.length ? (
            w.data.reports.map((r) => (
              <Link
                className={r.id === id ? "selected" : ""}
                to={`/reports/${r.id}`}
                key={r.id}
              >
                <strong>{r.scenarioName}</strong>
                <small>{dateTime(r.createdAt)}</small>
              </Link>
            ))
          ) : (
            <p className="muted small">{zh.ui.noRuns}</p>
          )}
        </aside>
        <article className="report-document">
          <div className="report-heading">
            <span>{zh.brand}</span>
            <h2>{zh.ui.reportTitle}</h2>
            <p>{report.scenarioName}</p>
            <Status
              tone={
                report.halted
                  ? "danger"
                  : report.complete
                    ? "success"
                    : "neutral"
              }
            >
              {report.halted
                ? zh.ui.halted
                : report.complete
                  ? zh.ui.completed
                  : id
                    ? zh.ui.savedReports
                    : zh.ui.reportPreview}
            </Status>
          </div>
          <DataList
            values={[
              [zh.ui.generated, dateTime(report.createdAt)],
              [zh.ui.measuredAt, clock(report.time)],
              [zh.ui.seed, String(report.config.seed)],
              [zh.ui.attendees, String(report.config.attendees)],
              [zh.ui.staff, String(report.config.staff)],
            ]}
          />
          <h3>{zh.ui.reportSummary}</h3>
          <RehearsalSummary report={report}/>
          <MetricsPanel metrics={report.metrics} compact />
          <h3>{zh.ui.decisionHistory}</h3>
          {report.decisions.length ? (
            <ol className="report-decisions">
              {report.decisions.map((d, index) => (
                <li key={`${d.id}${index}`}>
                  <time>{clock(d.time)}</time>
                  <span>
                    {decisionText()[d.id].recommendedAction} ·{" "}
                    {d.operator ?? "旧版未记录操作人"}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">{zh.ui.noDecisions}</p>
          )}
          <h3>{zh.ui.timeline}</h3>
          <Timeline events={report.events} />
          <h3>{zh.ui.unresolved}</h3>
          <p>{zh.ui.reportLimit}</p>
          <p className="notice">{zh.disclaimer}</p>
        </article>
      </div>
    </>
  );
}
