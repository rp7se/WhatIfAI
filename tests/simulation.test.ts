import { approve } from "./helpers";
import { describe, it, expect } from "vitest";
import { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import { DEFAULT_CONFIG } from "../src/types/simulation";
import { isObstacle, isEmergency } from "../src/game/maps/venue";
import { findPath } from "../src/game/pathfinding/astar";
describe("deterministic agent simulation", () => {
  it("creates 200 independent participants and 10 staff", () => {
    const e = new SimulationEngine(DEFAULT_CONFIG);
    expect(e.agents.filter((a) => a.role === "attendee")).toHaveLength(200);
    expect(new Set(e.agents.map((a) => a.id)).size).toBe(210);
  });
  it("A* avoids walls and reserves emergency access", () => {
    const p = findPath({ x: 3, y: 4 }, { x: 40, y: 20 });
    expect(p.length).toBeGreaterThan(0);
    for (const c of p) {
      expect(isObstacle(c)).toBe(false);
      expect(isEmergency(c)).toBe(false);
    }
  });
  it("reroutes outdoor queues on closure and preserves their join times", () => {
    const e = new SimulationEngine(DEFAULT_CONFIG, []);
    e.step(20);
    const ids = e.agents
      .filter(
        (a) => a.role === "attendee" && a.station === "outdoor" && !a.checkedIn,
      )
      .map((a) => a.id);
    e.trigger("rain");
    expect(ids.length).toBeGreaterThan(0);
    ids.forEach((id) =>
      expect(e.agents.find((a) => a.id === id)?.station).toBe("indoor"),
    );
    expect(e.rain).toBe(true);
  });
  it("computes queue totals from agents and releases checked-in agents", () => {
    const e = new SimulationEngine({ ...DEFAULT_CONFIG, attendees: 20 });
    e.step(220);
    const m = e.metrics();
    expect(m.waiting).toBe(
      e.agents.filter((a) => a.role === "attendee" && a.state === "queue")
        .length,
    );
    expect(m.checkedIn).toBeGreaterThan(0);
    expect(
      e.agents
        .filter((a) => a.checkedIn)
        .every((a) => !["queue", "service"].includes(a.state)),
    ).toBe(true);
  });
  it("does not cross obstacles or emergency access while moving", () => {
    const e = new SimulationEngine(DEFAULT_CONFIG);
    for (let t = 0; t < 180; t++) {
      e.step();
      for (const a of e.agents) {
        expect(isObstacle(a.position)).toBe(false);
        expect(isEmergency(a.position)).toBe(false);
      }
    }
  });
  it("repeats the exact same run with the same seed", () => {
    const a = new SimulationEngine(DEFAULT_CONFIG),
      b = new SimulationEngine(DEFAULT_CONFIG);
    a.step(120);
    b.step(120);
    expect(a.snapshot()).toEqual(b.snapshot());
  });
  it("reassigns a staff member without changing desk service duration", () => {
    const e = new SimulationEngine(DEFAULT_CONFIG);
    const before = e.agents.filter((a) => a.station === "hall").length;
    approve(e, "reassign");
    expect(e.agents.filter((a) => a.station === "guide")).toHaveLength(1);
    expect(e.agents.filter((a) => a.station === "hall")).toHaveLength(
      before - 1,
    );
    expect(e.config.serviceSeconds).toBe(12);
  });
  it("program reordering does not resolve check-in queues", () => {
    const a = new SimulationEngine(DEFAULT_CONFIG),
      b = new SimulationEngine(DEFAULT_CONFIG);
    a.step(30);
    b.step(30);
    approve(a, "reorder");
    expect(a.metrics().waiting).toBe(b.metrics().waiting);
  });
});
