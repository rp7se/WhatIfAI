import { it, expect } from "vitest";
import { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import { DEFAULT_CONFIG } from "../src/types/simulation";
import { causalLayout } from "../src/components/CausalityGraph";
import { compareRuns } from "../src/simulation/engine/comparison";
it("binds nodes and every edge to real engine events and removes future nodes after rewind", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(150);
  const events = e.snapshot().causalEvents,
    g = causalLayout(events);
  expect(g.nodes.map((n) => n.id)).toEqual(events.map((e) => e.eventId));
  expect(g.edges).toHaveLength(
    events.reduce((sum, e) => sum + e.causedBy.length, 0),
  );
  g.edges.forEach((edge) => {
    const parent = g.nodes.find((n) => n.id === edge.source)!,
      child = g.nodes.find((n) => n.id === edge.target)!;
    expect(child.position.x).toBeGreaterThan(parent.position.x);
    expect(child.data.event.causedBy).toContain(parent.id);
  });
  const earlier = causalLayout(e.rewind(10).snapshot().causalEvents);
  expect(earlier.nodes.every((n) => n.data.event.occurredAt <= 10)).toBe(true);
  expect(earlier.nodes.length).toBeLessThan(g.nodes.length);
});
it("captures exact event frames for either branch and uses a common full horizon", () => {
  const e = new SimulationEngine({ ...DEFAULT_CONFIG, attendees: 20 }),
    g = compareRuns({
      config: e.config,
      schedule: e.schedule,
      decisions: [],
      action: "add-lane",
      at: 70,
      horizon: 3000,
    });
  let n = g.next();
  while (!n.done) n = g.next();
  const r = n.value;
  expect(r.observationWindow.until).toBe(r.horizon);
  for (const event of [...r.before.causalEvents, ...r.after.causalEvents])
    expect(
      r.beforeFrames.some((frame) => frame.observedAt === event.occurredAt),
    ).toBe(true);
  expect(r.beforeFrames.map((f) => f.observedAt)).toEqual(
    r.afterFrames.map((f) => f.observedAt),
  );
});
