import { approve } from "./helpers";
import { it, expect } from "vitest";
import { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import { DEFAULT_CONFIG } from "../src/types/simulation";
import { EventCausalityEngine } from "../src/simulation/engine/EventCausalityEngine";
it("records rain, closure, actual redirection and threshold facts with valid causal parents", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(180);
  const events = e.snapshot().causalEvents;
  const rain = events.find((v) => v.eventType === "RAIN_START")!,
    closed = events.find((v) => v.eventType === "OUTDOOR_CHECKIN_CLOSED")!,
    redirect = events.find((v) => v.eventType === "ARRIVAL_REDIRECTED")!,
    queue = events.find((v) => v.eventType === "QUEUE_THRESHOLD_REACHED")!;
  expect(closed.causedBy).toContain(rain.eventId);
  expect(redirect.causedBy).toContain(closed.eventId);
  expect(queue.causedBy).toContain(redirect.eventId);
  expect(redirect.affectedEntities.length).toBeGreaterThan(0);
  expect(queue.triggerCondition.observed.queue).toBeGreaterThanOrEqual(25);
  events.forEach((v) =>
    v.causedBy.forEach((id) =>
      expect(
        events.some((p) => p.eventId === id && p.occurredAt <= v.occurredAt),
      ).toBe(true),
    ),
  );
});
it("does not duplicate events or mutate a snapshot when the world continues", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(120);
  const old = e.snapshot();
  e.trigger("rain");
  e.trigger("rain");
  e.step(500);
  const events = e.snapshot().causalEvents;
  expect(new Set(events.map((v) => v.eventKey)).size).toBe(events.length);
  expect(events.filter((v) => v.eventType === "RAIN_START")).toHaveLength(1);
  expect(old.time).toBe(120);
});
it("opens actual service only after a worker physically reaches the second station", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(90);
  approve(e, "add-lane");
  expect(
    e.snapshot().causalEvents.some((v) => v.eventType === "SECOND_DESK_OPENED"),
  ).toBe(false);
  for (
    let t = 0;
    t < 600 &&
    !e
      .snapshot()
      .causalEvents.some((v) => v.eventType === "SECOND_DESK_OPENED");
    t++
  )
    e.step();
  const opened = e
    .snapshot()
    .causalEvents.find((v) => v.eventType === "SECOND_DESK_OPENED")!;
  expect(opened).toBeDefined();
  expect(opened.occurredAt).toBeGreaterThan(90);
  expect(
    e.worldState().serviceStations.find((s) => s.id === "extra")!.ready,
  ).toBe(true);
});
it("does not claim redirected agents when rain happens before anyone arrives", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG, []);
  e.trigger("rain");
  expect(
    e.snapshot().causalEvents.some((v) => v.eventType === "ARRIVAL_REDIRECTED"),
  ).toBe(false);
});
it("preserves causal keys and ordering across checkpoint restoration", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(100);
  const restored = SimulationEngine.fromCheckpoint(e.exportCheckpoint());
  e.step(200);
  restored.step(200);
  expect(restored.snapshot().causalEvents).toEqual(e.snapshot().causalEvents);
});
it("rejects a dangling causal parent instead of inventing a link", () => {
  const ledger = new EventCausalityEngine();
  expect(() =>
    ledger.emit({
      eventKey: "bad",
      eventType: "RAIN_START",
      occurredAt: 1,
      triggerCondition: { rule: "测试", observed: {} },
      affectedEntities: [],
      affectedZones: [],
      stateChanges: [],
      causedBy: ["missing"],
      nextPossibleEvents: [],
    }),
  ).toThrow();
});
