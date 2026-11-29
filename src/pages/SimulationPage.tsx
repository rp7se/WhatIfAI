import { WorldDiagnostics } from "../components/WorldDiagnostics";
import { CausalityGraph } from "../components/CausalityGraph";
import { simText } from "../i18n/simulation";
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Play,
  Pause,
  RotateCcw,
  Maximize,
  Route,
  AlertTriangle,
} from "lucide-react";
import { useWorkspace } from "../state/WorkspaceProvider";
import { zh } from "../i18n/zh";
import { clock } from "../utils/format";
import { PageHeading, Panel, Dialog, Status, DataList } from "../components/ui";
import { SimulationCanvas } from "../components/SimulationCanvas";
import { MetricsPanel } from "../components/MetricsPanel";
import { Timeline } from "../components/Timeline";
import { TrendChart } from "../components/TrendChart";
export function SimulationPage() {
  const w = useWorkspace(),
    s = w.sim.snapshot,
    fullscreen = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [routes, setRoutes] = useState(w.data.settings.routes),
    [selected, setSelected] = useState<string | null>(null),
    [emergency, setEmergency] = useState(false),
    [incident, setIncident] = useState("fire");
  const replayLimit = useRef({ revision: w.sim.revision, time: s.time });
  if (replayLimit.current.revision !== w.sim.revision)
    replayLimit.current = { revision: w.sim.revision, time: s.time };
  replayLimit.current.time = Math.max(replayLimit.current.time, s.time);
  const agent = s.agents.find((a) => a.id === selected);
  const status = s.halted
    ? zh.ui.halted
    : s.complete
      ? zh.ui.completed
      : w.sim.playing
        ? zh.ui.running
        : zh.ui.paused;
  return (
    <>
      <PageHeading
        title={zh.page.simulation[0]}
        description={zh.page.simulation[1]}
        actions={
          <>
            <Link className="button secondary" to="/simulation/events">
              {zh.ui.viewEvents}
            </Link>
            <Link className="button secondary" to="/reports">
              {zh.ui.viewReport}
            </Link>
            <button
              className="button danger-outline"
              onClick={() => {
                w.sim.setPlaying(false);
                setEmergency(true);
              }}
            >
              <AlertTriangle size={15} />
              {zh.ui.emergency}
            </button>
          </>
        }
      />
      <MetricsPanel metrics={s.metrics} compact />
      <section className="simulation-stage" ref={fullscreen}>
        <div className="stage-heading">
          <div>
            <strong>{w.active.name}</strong>
            <Status
              tone={s.halted ? "danger" : w.sim.playing ? "success" : "neutral"}
            >
              {status}
            </Status>
          </div>
          <div className="stage-tools">
            <span className="muted small">
              {zh.ui.seed} {w.active.config.seed}
            </span>
            <button
              className={`icon-button ${routes ? "selected" : ""}`}
              aria-label={zh.ui.routes}
              aria-pressed={routes}
              onClick={() => setRoutes(!routes)}
            >
              <Route size={18} />
            </button>
            <button
              className="icon-button"
              aria-label={zh.ui.fullscreen}
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen();
                else
                  void fullscreen.current
                    ?.requestFullscreen()
                    .catch(() => w.notify(zh.ui.fullscreenError));
              }}
            >
              <Maximize size={18} />
            </button>
          </div>
        </div>
        <SimulationCanvas
          key={w.sim.revision}
          snapshot={s}
          routes={routes}
          onSelect={setSelected}
          layout={w.active.config.layout}
          focusEvent={w.focusedEvent}
        />
        <div className="simulation-controls">
          <button
            className="icon-button"
            aria-label={zh.ui.restart}
            onClick={w.reset}
          >
            <RotateCcw size={17} />
          </button>
          <button
            className="button primary"
            disabled={s.halted || s.complete}
            onClick={() => w.sim.setPlaying(!w.sim.playing)}
          >
            {w.sim.playing ? <Pause size={15} /> : <Play size={15} />}
            <span>{w.sim.playing ? zh.ui.pause : zh.ui.play}</span>
          </button>
          <time>{clock(s.time)}</time>
          <input
            type="range"
            aria-label={zh.ui.simulationTimeline}
            min="0"
            max={Math.max(replayLimit.current.time, 1)}
            value={s.time}
            disabled={s.halted || !s.time}
            onChange={(e) => w.sim.seek(Number(e.target.value))}
          />
          <div className="speed-controls" aria-label={zh.ui.speed}>
            {[1, 2, 4].map((n) => (
              <button
                key={n}
                className={w.sim.speed === n ? "selected" : ""}
                onClick={() => w.sim.setSpeed(n)}
              >
                {n}×
              </button>
            ))}
          </div>
        </div>
        <div className="stage-footer">
          <span>{zh.ui.clockNote}</span>
          <span>
            {zh.ui.emergencyAccess} · {zh.ui.reserved}
          </span>
        </div>
      </section>
      {w.focusedEvent && (
        <div className="notice focus-notice">
          已定位：{simText.eventTypes[w.focusedEvent.eventType]}
          <button className="text-button" onClick={w.clearEventFocus}>
            恢复全景
          </button>
        </div>
      )}
      <div className="two-columns">
        <Panel title={zh.ui.disruptions}>
          <div className="disruption-list">
            {(["rain", "catering"] as const).map((type) => {
              const active = type === "rain" ? s.rain : !!s.cateringReadyAt;
              return (
                <div key={type}>
                  <div>
                    <strong>
                      {type === "rain" ? zh.ui.rain : zh.ui.catering}
                    </strong>
                    <small>
                      {type === "rain"
                        ? zh.ui.scheduledRain
                        : zh.ui.scheduledCatering}
                    </small>
                  </div>
                  <button
                    className="button secondary small-button"
                    disabled={active || s.halted || s.complete}
                    onClick={() => {
                      w.triggerEvent(type);
                    }}
                  >
                    {active ? zh.ui.triggered : zh.ui.trigger}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="initial-decision">
            <h3>{zh.ui.reorder}</h3>
            <p>{zh.ui.reorderNote}</p>
            <button
              className="text-button"
              disabled={s.reordered || s.halted || s.complete}
              onClick={w.applyInitial}
            >
              {s.reordered ? zh.ui.verified : zh.ui.recordDecision}
            </button>
          </div>
        </Panel>
        <Panel title={zh.ui.queueTrend}>
          <TrendChart history={s.history} />
        </Panel>
      </div>
      <Panel
        title={zh.ui.timeline}
        action={<Link to="/simulation/events">{zh.ui.showAllEvents}</Link>}
      >
        <Timeline events={s.events} limit={4} />
      </Panel>
      <WorldDiagnostics snapshot={s} />
      <Panel title={simText.causalTitle}>
        <CausalityGraph
          events={s.causalEvents}
          onJump={(e) => {
            w.sim.seek(e.occurredAt);
            navigate("/simulation");
          }}
          onLocate={(e) => {
            w.locateEvent(e);
            navigate("/simulation");
          }}
        />
      </Panel>
      {agent && (
        <Dialog title={zh.ui.agentDetail} onClose={() => setSelected(null)}>
          <DataList
            values={[
              [zh.ui.agentId, agent.id],
              [zh.ui.role, zh.canvas.roles[agent.role]],
              [zh.ui.state, zh.canvas.states[agent.state]],
              [
                zh.ui.zone,
                zh.canvas.zones[agent.zone as keyof typeof zh.canvas.zones] ??
                  zh.ui.zone,
              ],
              [zh.ui.position, `(${agent.position.x}, ${agent.position.y})`],
              [zh.ui.routeCells, String(agent.route.length)],
            ]}
          />
        </Dialog>
      )}
      {emergency && (
        <Dialog
          title={zh.ui.emergencyTitle}
          onClose={() => setEmergency(false)}
        >
          <p>{zh.ui.emergencyBody}</p>
          <label className="form-field">
            <span>{zh.ui.incidentType}</span>
            <select
              value={incident}
              onChange={(e) => setIncident(e.target.value)}
            >
              <option value="fire">{zh.ui.fire}</option>
              <option value="injury">{zh.ui.injury}</option>
              <option value="evacuation">{zh.ui.evacuation}</option>
            </select>
          </label>
          <div className="modal-actions">
            <button
              className="button secondary"
              onClick={() => setEmergency(false)}
            >
              {zh.ui.cancel}
            </button>
            <button
              className="button danger"
              onClick={() => {
                w.sim.engineRef.current!.emergencyStop(
                  incident === "fire"
                    ? zh.ui.fire
                    : incident === "injury"
                      ? zh.ui.injury
                      : zh.ui.evacuation,
                );
                w.sim.publish();
                w.sim.setPlaying(false);
                setEmergency(false);
              }}
            >
              {zh.ui.stop}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
export function EventsPage() {
  const w = useWorkspace(),
    navigate = useNavigate();
  return (
    <>
      <PageHeading
        title={zh.ui.timeline}
        description={zh.ui.eventImpact}
        actions={
          <Link className="button secondary" to="/simulation">
            {zh.ui.back} · {zh.nav.simulation}
          </Link>
        }
      />
      <Panel title={simText.causalTitle}>
        <CausalityGraph
          events={w.sim.snapshot.causalEvents}
          onJump={(e) => {
            w.sim.seek(e.occurredAt);
            navigate("/simulation");
          }}
          onLocate={(e) => {
            w.locateEvent(e);
            navigate("/simulation");
          }}
        />
      </Panel>
      <Panel>
        <Timeline events={w.sim.snapshot.events} />
      </Panel>
    </>
  );
}
