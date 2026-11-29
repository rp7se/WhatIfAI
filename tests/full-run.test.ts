import { approve } from "./helpers";
import { expect, it } from "vitest";
import { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import { DEFAULT_CONFIG } from "../src/types/simulation";
import { cellKey } from "../src/game/pathfinding/astar";
import { isEmergency, isObstacle } from "../src/game/maps/venue";
it("finishes a full 200-person baseline without overlaps or blocked emergency routes", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  for (let t = 0; t < 7200 && !e.complete; t++) {
    e.step();
    const active = e.agents.filter((a) => a.state !== "pending");
    expect(new Set(active.map((a) => cellKey(a.position))).size).toBe(
      active.length,
    );
    expect(
      active.some((a) => isObstacle(a.position) || isEmergency(a.position)),
    ).toBe(false);
  }
  expect(e.complete).toBe(true);
  expect(e.metrics().checkedIn).toBe(200);
  expect(e.metrics().waiting).toBe(0);
  expect(e.metrics().zoneOccupancy["Main hall"]).toBe(200);
  expect(
    e.agents
      .filter((a) => a.role === "attendee")
      .every((a) => a.state === "seated"),
  ).toBe(true);
}, 30000);
it("finishes the same seed with an added lane and computes observed differences", () => {
  const before = new SimulationEngine(DEFAULT_CONFIG),
    after = new SimulationEngine(DEFAULT_CONFIG);
  before.step(90);
  after.step(90);
  expect(approve(after, "add-lane").ok).toBe(true);
  before.step(7100);
  after.step(7100);
  expect(before.complete).toBe(true);
  expect(after.complete).toBe(true);
  expect(after.metrics().completionTime).not.toBe(
    before.metrics().completionTime,
  );
  expect(after.metrics().total).toBe(before.metrics().total);
  expect(after.metrics().checkedIn).toBe(200);
}, 30000);
it("supports a different seed, narrow entrance and a larger staff roster", () => {
  const e = new SimulationEngine({
    ...DEFAULT_CONFIG,
    seed: 42,
    layout: "narrow",
    staff: 20,
  });
  e.step(7000);
  expect(e.complete).toBe(true);
  expect(e.metrics().zoneOccupancy["Main hall"]).toBe(200);
}, 30000);
it("keeps future decisions during repeated rewind reconstruction", () => {
  const original = new SimulationEngine(DEFAULT_CONFIG);
  original.step(90);
  approve(original, "add-lane");
  const first = new SimulationEngine(DEFAULT_CONFIG, original.schedule);
  original.decisionPlan().forEach((d) => first.scheduleDecision(d));
  first.step(30);
  const second = new SimulationEngine(DEFAULT_CONFIG, first.schedule);
  first.decisionPlan().forEach((d) => second.scheduleDecision(d));
  second.step(100);
  expect(second.extraLane).toBe(true);
  expect(second.decisions.find((d) => d.id === "add-lane")?.time).toBe(90);
});
it("rejects staggered admission when everyone has already arrived", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(100);
  expect(approve(e, "stagger").ok).toBe(false);
});

it("never reports a negative wait when service starts in the arrival tick", () => {
  const e = new SimulationEngine(
    { ...DEFAULT_CONFIG, attendees: 20, serviceSeconds: 5 },
    [],
  );
  const people = e.agents.filter((a) => a.role === "attendee");
  people.forEach((a) => (a.arrivalAt = 1000));
  people[0].arrivalAt = 1;
  people[1].arrivalAt = 1;
  people[1].position = { x: 8, y: 13 };
  people[1].previous = { x: 8, y: 13 };
  e.step(6);
  expect(people[1].checkedIn).toBe(true);
  expect(people[1].wait).toBe(0);
  expect(e.metrics().averageWait).toBeGreaterThanOrEqual(0);
});
