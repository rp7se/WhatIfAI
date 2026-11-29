import { it, expect } from "vitest";
import { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import { DEFAULT_CONFIG } from "../src/types/simulation";
import { isEmergency, isObstacle, zoneAt } from "../src/game/maps/venue";
import { approve } from "./helpers";
it("keeps every normal queue target and planned route outside walls and emergency access", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(80);
  approve(e, "add-lane");
  for (let t = 0; t < 300; t++) {
    e.step();
    for (const a of e.agents) {
      expect(isEmergency(a.target) || isObstacle(a.target)).toBe(false);
      expect(a.route.some((p) => isEmergency(p) || isObstacle(p))).toBe(false);
    }
  }
});
it("keeps queue reservations stable when no arrival, completion or event changes their order", () => {
  const e = new SimulationEngine(
    { ...DEFAULT_CONFIG, attendees: 20, arrivalWindow: 30, serviceSeconds: 60 },
    [],
  );
  e.step(50);
  const before = new Map(
    e.agents
      .filter(
        (a) => a.state !== "pending" && !a.checkedIn && a.role === "attendee",
      )
      .map((a) => [a.id, { ...a.target }]),
  );
  e.step(5);
  for (const [id, target] of before)
    expect(e.agents.find((a) => a.id === id)!.target).toEqual(target);
});
it("derives area, total population, density and geometric occupancy from current agents", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(120);
  const m = e.metrics(),
    zones = e.worldState().zones;
  for (const z of zones) {
    const active = e.agents.filter(
      (a) => a.state !== "pending" && zoneAt(a.position) === z.id,
    );
    expect(m.zonePopulation[z.id]).toBe(active.length);
    expect(m.zoneAreaSquareMeters[z.id]).toBe(z.cells.length);
    expect(m.zoneDensity[z.id]).toBe(
      z.cells.length ? active.length / z.cells.length : null,
    );
    expect(m.zoneOccupancyRate[z.id]).toBe(
      z.cells.length ? (active.length / z.cells.length) * 100 : null,
    );
    expect(z.capacity).toBeNull();
  }
});
it("preserves pending approval and cancellation across a complete checkpoint", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(70);
  const action = e.requestAction("add-lane");
  const restored = SimulationEngine.fromCheckpoint(
    JSON.parse(JSON.stringify(e.exportCheckpoint())),
  );
  expect(restored.snapshot().decisionActions.at(-1)?.status).toBe(
    "awaiting-approval",
  );
  restored.cancelAction(action.actionId);
  expect(restored.extraLane).toBe(false);
  expect(restored.confirmAction(action.actionId, "负责人", true).ok).toBe(
    false,
  );
});
it("rejects damaged checkpoints, unsupported schema and altered queue membership", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(100);
  const a = e.exportCheckpoint();
  a.modelSchema = 9 as 1;
  expect(() => SimulationEngine.fromCheckpoint(a)).toThrow();
  const b = e.exportCheckpoint();
  b.runtime.queues.indoor.push("missing-agent");
  expect(() => SimulationEngine.fromCheckpoint(b)).toThrow();
  const c = e.exportCheckpoint();
  c.frame.agents[0].position.x = Infinity;
  expect(() => SimulationEngine.fromCheckpoint(c)).toThrow();
});
it("rejects a cached origin polluted with future live-world timestamps", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(60);
  const c = e.exportCheckpoint();
  c.runtime.origin!.frame.agents.find((a) => a.role === "attendee")!.arrivedAt =
    60;
  expect(() => SimulationEngine.fromCheckpoint(c)).toThrow();
});
it("links a genuinely approved action to its actual desk and staff changes", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(70);
  approve(e, "add-lane");
  const events = e.snapshot().causalEvents,
    confirmed = events.find((v) => v.eventType === "DECISION_APPROVED")!,
    desk = events.find((v) => v.eventType === "SECOND_DESK_REQUESTED")!;
  expect(confirmed.triggerCondition.observed.operator).toBe("测试活动负责人");
  expect(desk.causedBy).toContain(confirmed.eventId);
  expect(e.snapshot().decisionActions[0].appliedAt).toBe(
    e.decisions.find((d) => d.id === "add-lane")!.time,
  );
});
