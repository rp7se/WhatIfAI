import { it, expect } from "vitest";
import { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import { DEFAULT_CONFIG } from "../src/types/simulation";
import {
  compareRuns,
  type ComparisonRequest,
} from "../src/simulation/engine/comparison";
import { approve } from "./helpers";
const finish = (request: ComparisonRequest) => {
  const g = compareRuns(request);
  let next = g.next();
  while (!next.done) next = g.next();
  return next.value;
};
it("replays manual events and confirmed operations at the original completed-tick boundary", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(12);
  e.trigger("rain");
  e.step(58);
  approve(e, "add-lane");
  e.step(30);
  const restored = e.rewind(100);
  expect(restored.snapshot()).toEqual(e.snapshot());
  const earlier = e.rewind(30);
  expect(earlier.initialCheckpoint()).toEqual(e.initialCheckpoint());
  expect(earlier.initialCheckpoint().frame.time).toBe(0);
  expect(
    SimulationEngine.fromCheckpoint(
      earlier.exportCheckpoint(),
    ).initialCheckpoint().frame.time,
  ).toBe(0);
  expect(earlier.extraLane).toBe(false);
  earlier.step(70);
  expect(earlier.snapshot()).toEqual(e.snapshot());
});
it("never mutates the root snapshot when restoring the root, advancing or approving a branch", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG),
    origin = e.initialCheckpoint(),
    frozen = JSON.stringify(origin);
  const restored = SimulationEngine.fromCheckpoint(origin);
  restored.step(100);
  approve(restored, "add-lane");
  restored.step(150);
  expect(JSON.stringify(origin)).toBe(frozen);
  expect(restored.initialCheckpoint()).toEqual(origin);
  const twice = restored.rewind(60);
  expect(twice.initialCheckpoint()).toEqual(origin);
  expect(
    twice
      .initialCheckpoint()
      .frame.agents.every(
        (a) => a.role !== "attendee" || a.state === "pending",
      ),
  ).toBe(true);
});
it("uses the same observation duration for staff load after either branch has finished", () => {
  const e = new SimulationEngine({ ...DEFAULT_CONFIG, attendees: 20 });
  e.step(4000);
  const s = e.snapshot(7200);
  expect(s.metrics.staffWorkload).toBe(
    (e.agents
      .filter((a) => a.role !== "attendee")
      .reduce((sum, a) => sum + a.busySeconds, 0) /
      (e.config.staff * 7200)) *
      100,
  );
  expect(s.observedAt).toBe(7200);
});
it("forks every alternative from the same serialized initial snapshot and arrival table", () => {
  const e = new SimulationEngine({
    ...DEFAULT_CONFIG,
    attendees: 20,
    arrivalWindow: 300,
  });
  e.step(60);
  const initial = e.initialCheckpoint(),
    commands = e.commands(),
    base = {
      config: e.config,
      schedule: e.schedule,
      decisions: e.decisionPlan(),
      initialState: initial,
      commands,
      at: 60,
      horizon: 1800,
    };
  const lane = finish({ ...base, action: "add-lane" }),
    stagger = finish({ ...base, action: "stagger" });
  expect(lane.initialSnapshot).toEqual(stagger.initialSnapshot);
  expect(lane.initialSnapshotId).toBe(stagger.initialSnapshotId);
  expect(lane.arrivalSchedule).toEqual(stagger.arrivalSchedule);
  expect(lane.before).toEqual(stagger.before);
  expect(lane.observationWindow).toEqual(stagger.observationWindow);
  expect(lane.after.extraLane).toBe(true);
  expect(stagger.after.staggered).toBe(true);
  expect(e.extraLane || e.staggered).toBe(false);
  expect(lane.after.agents).not.toEqual(stagger.after.agents);
  lane.after.agents[0].position.x = 999;
  expect(stagger.after.agents[0].position.x).not.toBe(999);
  expect(initial.frame.agents[0].position.x).not.toBe(999);
});
it("retains common future manual events while applying a hypothetical decision", () => {
  const e = new SimulationEngine({ ...DEFAULT_CONFIG, attendees: 20 }, []);
  e.step(20);
  e.trigger("rain");
  e.step(80);
  e.trigger("catering");
  const r = finish({
    config: e.config,
    schedule: e.schedule,
    decisions: e.decisionPlan(),
    initialState: e.initialCheckpoint(),
    commands: e.commands(),
    at: 60,
    action: "add-lane",
    horizon: 400,
  });
  expect(r.before.cateringReadyAt).toBe(r.after.cateringReadyAt);
  expect(
    r.after.causalEvents.find((e) => e.eventType === "CATERING_DELAY")
      ?.occurredAt,
  ).toBe(100);
  expect(r.beforeFrames.map((f) => f.observedAt)).toEqual(
    r.afterFrames.map((f) => f.observedAt),
  );
});
it("retains a common future confirmed action with its original identity in both forks", () => {
  const e = new SimulationEngine(
    { ...DEFAULT_CONFIG, attendees: 20, arrivalWindow: 300 },
    [],
  );
  e.step(20);
  e.trigger("rain");
  e.step(100);
  approve(e, "reassign");
  const r = finish({
    config: e.config,
    schedule: e.schedule,
    decisions: e.decisionPlan(),
    initialState: e.initialCheckpoint(),
    commands: e.commands(),
    at: 60,
    action: "add-lane",
    horizon: 600,
  });
  expect(r.before.reassigned && r.after.reassigned).toBe(true);
  expect(r.before.decisions.find((d) => d.id === "reassign")?.actionId).toBe(
    r.after.decisions.find((d) => d.id === "reassign")?.actionId,
  );
  expect(r.before.extraLane).toBe(false);
  expect(r.after.extraLane).toBe(true);
});
it("derives explanations and changed metrics from actual snapshots and referenced logs", () => {
  const e = new SimulationEngine({ ...DEFAULT_CONFIG, attendees: 20 });
  const r = finish({
    config: e.config,
    schedule: e.schedule,
    decisions: [],
    action: "add-lane",
    at: 60,
    horizon: 1800,
  });
  for (const row of r.analysis.metrics)
    expect(row.delta).toBe(
      row.before === null || row.after === null ? null : row.after - row.before,
    );
  expect(
    r.analysis.trace.some((t) =>
      t.eventIds.some((id) =>
        r.after.causalEvents.some(
          (e) => e.eventId === id && e.eventType === "SECOND_DESK_OPENED",
        ),
      ),
    ),
  ).toBe(true);
  expect(
    r.analysis.newEvents.every(
      (e) => !r.before.causalEvents.some((b) => b.eventKey === e.eventKey),
    ),
  ).toBe(true);
});
