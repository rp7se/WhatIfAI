import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Plus,
  Play,
  FileText,
  SlidersHorizontal,
  Building2,
  ChevronRight,
} from "lucide-react";
import { useWorkspace } from "../state/WorkspaceProvider";
import { zh, dateTime, countZh } from "../i18n/zh";
import { eventView } from "../i18n/domain";
import {
  PageHeading,
  Panel,
  Dialog,
  Status,
  DataList,
  EmptyState,
} from "../components/ui";
import { MetricsPanel } from "../components/MetricsPanel";
import { TrendChart } from "../components/TrendChart";
import { Timeline } from "../components/Timeline";
import { ScenarioPanel } from "../components/ScenarioPanel";
import { clock } from "../utils/format";
export function DashboardPage() {
  const w = useWorkspace(),
    s = w.sim.snapshot;
  const risks = s.events.filter((e) => e.severity !== "info");
  return (
    <>
      <PageHeading
        title={zh.page.dashboard[0]}
        description={zh.page.dashboard[1]}
        actions={
          <Link className="button primary" to="/scenarios?create=1">
            <Plus size={16} />
            {zh.ui.create}
          </Link>
        }
      />
      <section className="overview-banner">
        <div className="banner-main">
          <span className="overline">{zh.ui.currentActivity}</span>
          <h2>{w.active.name}</h2>
          <p>{w.active.description}</p>
          <div className="banner-meta">
            <span>{dateTime(w.active.startAt)}</span>
            <span>
              {zh.ui.attendees} {countZh(w.active.config.attendees)}
            </span>
            <span>
              {zh.ui.staff} {countZh(w.active.config.staff)}
            </span>
          </div>
        </div>
        <div className="banner-side">
          <Status
            tone={s.halted ? "danger" : risks.length ? "warning" : "success"}
          >
            {s.halted
              ? zh.ui.halted
              : risks.length
                ? `${risks.length} ${zh.ui.risks}`
                : zh.ui.operational}
          </Status>
          <Link className="button primary" to="/simulation">
            <Play size={15} />
            {s.time ? zh.ui.continue : zh.ui.simulate}
          </Link>
          <small>
            {zh.ui.measuredAt} {clock(s.time)}
          </small>
        </div>
      </section>
      <MetricsPanel metrics={s.metrics} compact />
      <div className="quick-actions">
        <Link to="/configuration">
          <SlidersHorizontal size={20} />
          <span>{zh.ui.configure}</span>
          <ChevronRight size={16} />
        </Link>
        <Link to="/decisions">
          <Building2 size={20} />
          <span>{zh.ui.decisions}</span>
          <ChevronRight size={16} />
        </Link>
        <Link to="/reports">
          <FileText size={20} />
          <span>{zh.ui.viewReport}</span>
          <ChevronRight size={16} />
        </Link>
      </div>
      <div className="two-columns">
        <Panel
          title={zh.ui.queueTrend}
          action={<Link to="/simulation">{zh.ui.simulate}</Link>}
        >
          <TrendChart history={s.history} />
        </Panel>
        <Panel
          title={zh.ui.pending}
          action={<Link to="/decisions">{zh.ui.details}</Link>}
        >
          {risks.length ? (
            <div className="task-list">
              {risks
                .slice(-3)
                .reverse()
                .map((e) => (
                  <Link key={e.id} to="/simulation/events">
                    <Status
                      tone={e.severity === "critical" ? "danger" : "warning"}
                    >
                      {clock(e.time)}
                    </Status>
                    <span>
                      <strong>{eventView(e).title}</strong>
                      <small>{eventView(e).detail}</small>
                    </span>
                    <ChevronRight size={16} />
                  </Link>
                ))}
            </div>
          ) : (
            <div className="next-step">
              <h3>{zh.ui.riskNone}</h3>
              <p>{zh.ui.riskHint}</p>
              <Link to="/simulation" className="text-button">
                {zh.ui.nextStep}
              </Link>
            </div>
          )}
        </Panel>
      </div>
      <div className="two-columns">
        <Panel
          title={zh.ui.recentActivities}
          action={<Link to="/scenarios">{zh.ui.all}</Link>}
        >
          <div className="simple-list">
            {w.data.scenarios.slice(0, 3).map((scenario) => (
              <Link to={`/scenarios/${scenario.id}`} key={scenario.id}>
                <span>
                  <strong>{scenario.name}</strong>
                  <small>
                    {countZh(scenario.config.attendees)} ·{" "}
                    {dateTime(scenario.startAt)}
                  </small>
                </span>
                <Status tone={scenario.id === w.active.id ? "blue" : "neutral"}>
                  {scenario.id === w.active.id ? zh.ui.active : zh.ui.draft}
                </Status>
              </Link>
            ))}
          </div>
        </Panel>
        <Panel
          title={zh.ui.recentRuns}
          action={<Link to="/reports">{zh.ui.all}</Link>}
        >
          {w.data.reports.length ? (
            <div className="simple-list">
              {w.data.reports.slice(0, 3).map((r) => (
                <Link key={r.id} to={`/reports/${r.id}`}>
                  <span>
                    <strong>{r.scenarioName}</strong>
                    <small>{dateTime(r.createdAt)}</small>
                  </span>
                  <span>
                    {r.metrics.checkedIn}/{r.metrics.total}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              action={
                <Link className="text-button" to="/reports">
                  {zh.ui.viewReport}
                </Link>
              }
            >
              {zh.ui.noRuns}
            </EmptyState>
          )}
        </Panel>
      </div>
    </>
  );
}
export function ScenariosPage() {
  const w = useWorkspace(),
    navigate = useNavigate();
  const [search, setSearch] = useState(""),
    [creating, setCreating] = useState(
      new URLSearchParams(location.search).has("create"),
    ),
    [name, setName] = useState(""),
    [description, setDescription] = useState(""),
    [error, setError] = useState("");
  const list = w.data.scenarios.filter((s) =>
    `${s.name}${s.description}`.includes(search),
  );
  return (
    <>
      <PageHeading
        title={zh.page.scenarios[0]}
        description={zh.page.scenarios[1]}
        actions={
          <button className="button primary" onClick={() => setCreating(true)}>
            <Plus size={16} />
            {zh.ui.createScenario}
          </button>
        }
      />
      <div className="list-toolbar">
        <input
          className="search-input"
          aria-label={zh.ui.scenarioSearch}
          placeholder={zh.ui.scenarioSearch}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <span className="muted">
          {list.length} {zh.nav.scenarios}
        </span>
      </div>
      <div className="scenario-grid">
        {list.map((s) => (
          <Link className="scenario-card" to={`/scenarios/${s.id}`} key={s.id}>
            <div className={`venue-preview ${s.config.layout}`}>
              <div className="venue-preview-room" />
              <div className="venue-preview-entry" />
              <Building2 size={34} />
            </div>
            <div className="scenario-card-content">
              <div className="section-heading">
                <h2>{s.name}</h2>
                {s.id === w.active.id && (
                  <Status tone="blue">{zh.ui.active}</Status>
                )}
              </div>
              <p>{s.description}</p>
              <div className="scenario-card-stats">
                <span>
                  <strong>{s.config.attendees}</strong>
                  {zh.ui.person}
                </span>
                <span>
                  {zh.ui.staff} {s.config.staff}
                </span>
                <span>
                  {s.config.layout === "standard"
                    ? zh.ui.normalVenue
                    : zh.ui.narrowVenue}
                </span>
              </div>
              <div className="scenario-card-footer">
                <span>{dateTime(s.startAt)}</span>
                <span>{zh.ui.openScenario}</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
      {!list.length && <EmptyState>{zh.ui.noScenarios}</EmptyState>}
      {creating && (
        <Dialog title={zh.ui.createScenario} onClose={() => setCreating(false)}>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) {
                setError(zh.ui.fieldRequired);
                return;
              }
              const id = w.createScenario(name.trim(), description);
              setCreating(false);
              navigate(`/scenarios/${id}`);
            }}
          >
            <label className="form-field">
              <span>{zh.ui.scenarioName}</span>
              <input
                value={name}
                maxLength={80}
                placeholder={zh.ui.namePlaceholder}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="form-field">
              <span>{zh.ui.description}</span>
              <textarea
                value={description}
                maxLength={600}
                placeholder={zh.ui.descriptionPlaceholder}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="error-text">
                {error}
              </p>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setCreating(false)}
              >
                {zh.ui.cancel}
              </button>
              <button className="button primary">{zh.ui.createScenario}</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
export function ScenarioDetailPage() {
  const w = useWorkspace(),
    { id } = useParams(),
    navigate = useNavigate();
  const scene = w.data.scenarios.find((s) => s.id === id);
  if (!scene) return <EmptyState>{zh.ui.noScenarios}</EmptyState>;
  const enter = (path: string) => {
    if (scene.id !== w.active.id) w.activate(scene.id);
    navigate(path);
  };
  return (
    <>
      <PageHeading
        title={scene.name}
        description={scene.description}
        actions={
          <>
            <button
              className="button secondary"
              onClick={() => enter("/configuration")}
            >
              {zh.ui.configure}
            </button>
            <button
              className="button primary"
              onClick={() => enter("/simulation")}
            >
              <Play size={16} />
              {zh.ui.simulate}
            </button>
          </>
        }
      />
      <div className="two-columns">
        <Panel title={zh.ui.overview}>
          <DataList
            values={[
              [zh.ui.scenarioName, scene.name],
              [zh.ui.date, dateTime(scene.startAt)],
              [zh.ui.duration, String(scene.config.durationMinutes)],
              [zh.ui.attendees, countZh(scene.config.attendees)],
              [zh.ui.staff, countZh(scene.config.staff)],
              [zh.ui.budget, String(scene.config.budget)],
              [zh.ui.seed, String(scene.config.seed)],
            ]}
          />
        </Panel>
        <Panel title={zh.ui.roster}>
          <DataList
            values={[
              [
                zh.ui.venue,
                scene.config.layout === "standard"
                  ? zh.ui.normalVenue
                  : zh.ui.narrowVenue,
              ],
              [
                zh.ui.entrance,
                scene.config.layout === "standard" ? "6 米" : "3 米",
              ],
              [zh.ui.desks, String(scene.config.desks)],
              [zh.ui.service, `${scene.config.serviceSeconds} ${zh.ui.second}`],
              [zh.ui.arrival, `${scene.config.arrivalWindow} ${zh.ui.second}`],
              [zh.ui.emergencyAccess, zh.ui.reserved],
            ]}
          />
        </Panel>
      </div>
      <Panel title={zh.ui.disruptions}>
        <div className="scenario-events">
          <div>
            <h3>{zh.ui.rain}</h3>
            <p>{zh.ui.scheduledRain}</p>
          </div>
          <div>
            <h3>{zh.ui.catering}</h3>
            <p>{zh.ui.scheduledCatering}</p>
          </div>
          <div>
            <h3>{zh.ui.initialDecision}</h3>
            <p>{zh.ui.reorderNote}</p>
          </div>
        </div>
      </Panel>
      <p className="notice">{zh.ui.modelScope}</p>
      <Link className="text-button" to="/scenarios">
        {zh.ui.back} · {zh.nav.scenarios}
      </Link>
    </>
  );
}
export function ConfigurationPage() {
  const w = useWorkspace();
  return (
    <>
      <PageHeading
        title={zh.page.configuration[0]}
        description={zh.page.configuration[1]}
      />
      <ScenarioPanel scenario={w.active} onApply={w.updateScenario} />
    </>
  );
}
