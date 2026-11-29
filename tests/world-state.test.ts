import { approve } from "./helpers";
import { describe, it, expect } from "vitest";
import { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import { DEFAULT_CONFIG } from "../src/types/simulation";
import { isEmergency, isObstacle } from "../src/game/maps/venue";
describe("unified world and agent invariants", () => {
  it("exposes 200 independently typed world agents and explicit topology without renderer objects", () => {
    const e = new SimulationEngine(DEFAULT_CONFIG),
      w = e.worldState();
    expect(w.agents.filter((a) => a.role === "attendee")).toHaveLength(200);
    expect(w.randomSeed).toBe(DEFAULT_CONFIG.seed);
    expect(w.tick).toBe(w.simulationTime);
    expect(w.zones.every((z) => z.areaSquareMeters === z.cells.length)).toBe(
      true,
    );
    expect(w.exits.every((exit) => exit.reserved)).toBe(true);
    expect(
      w.agents.every(
        (a) => a.velocity && a.currentRoute && a.checkInFinishTime === null,
      ),
    ).toBe(true);
  });
  it("captures detached snapshots and resumes all private service and routing state exactly", () => {
    const a = new SimulationEngine(DEFAULT_CONFIG);
    a.step(80);
    approve(a, "add-lane");
    a.step(17);
    const frozen = a.snapshot(),
      c = a.exportCheckpoint(),
      b = SimulationEngine.fromCheckpoint(JSON.parse(JSON.stringify(c)));
    a.step(150);
    b.step(150);
    expect(b.snapshot()).toEqual(a.snapshot());
    expect(frozen.time).toBe(97);
    expect(frozen.agents).not.toEqual(a.agents);
    b.agents[0].position.x = 999;
    expect(a.agents[0].position.x).not.toBe(999);
    expect(c.frame.agents[0].position.x).not.toBe(999);
  });
  it("computes completed-person waits and exact current queue states", () => {
    const e = new SimulationEngine({ ...DEFAULT_CONFIG, attendees: 20 });
    expect(e.metrics().averageWait).toBeNull();
    e.step(250);
    const checked = e.agents.filter(
        (a) => a.role === "attendee" && a.checkedIn,
      ),
      m = e.metrics();
    expect(checked.length).toBeGreaterThan(0);
    expect(m.averageWait).toBe(
      checked.reduce((s, a) => s + a.wait, 0) / checked.length,
    );
    expect(m.waiting).toBe(e.agents.filter((a) => a.state === "queue").length);
    expect(m.awaitingCheckIn).toBe(m.waiting + m.movingToQueue + m.inService);
    checked.forEach((a) => {
      expect(a.checkInStartTime).not.toBeNull();
      expect(a.checkInFinishTime).toBeGreaterThanOrEqual(a.checkInStartTime!);
      expect(a.state).not.toBe("queue");
    });
  });
  it("replans around a new obstacle and moves only one legal cell per tick", () => {
    const e = new SimulationEngine(DEFAULT_CONFIG, []);
    e.step(10);
    const a = e.agents.find((a) => a.route.length > 2)!;
    const p = a.route.find(
      (p) =>
        !e.agents.some(
          (b) =>
            b.state !== "pending" &&
            b.position.x === p.x &&
            b.position.y === p.y,
        ),
    )!;
    expect(p).toBeDefined();
    e.setDynamicObstacles([p]);
    for (let t = 0; t < 60; t++) {
      const before = new Map(e.agents.map((a) => [a.id, { ...a.position }]));
      e.step();
      for (const a of e.agents.filter((a) => a.state !== "pending")) {
        const prev = before.get(a.id)!;
        if (a.arrivedAt !== e.time)
          expect(
            Math.abs(a.position.x - prev.x) + Math.abs(a.position.y - prev.y),
          ).toBeLessThanOrEqual(1);
        expect(isObstacle(a.position) || isEmergency(a.position)).toBe(false);
        expect(a.position).not.toEqual(p);
      }
    }
  });
});
