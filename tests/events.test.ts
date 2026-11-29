import { approve } from "./helpers";
import { expect, it } from "vitest";
import { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import { DEFAULT_CONFIG } from "../src/types/simulation";
it("triggers rain, catering, and congestion from state dependencies", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(150);
  expect(e.events.some((x) => x.type === "rain")).toBe(true);
  expect(e.cateringReadyAt).toBe(2440);
  expect(e.events.some((x) => x.type === "congestion")).toBe(true);
  expect(e.reordered).toBe(true);
});
it("halts normal optimization for emergency scenarios", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(20);
  e.emergencyStop("Fire reported");
  e.step(100);
  expect(e.time).toBe(20);
  expect(approve(e, "stagger").ok).toBe(false);
  expect(e.events.at(-1)?.severity).toBe("critical");
});
it("requires installed desks and available budget to add a lane", () => {
  const e = new SimulationEngine({ ...DEFAULT_CONFIG, budget: 100 });
  e.trigger("rain");
  expect(approve(e, "add-lane").ok).toBe(false);
});
it("does not instantly teleport reassigned workers", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  const s = e.agents.find((a) => a.station === "hall")!,
    p = { ...s.position };
  approve(e, "reassign");
  expect(s.position).toEqual(p);
  expect(s.target).not.toEqual(p);
});
