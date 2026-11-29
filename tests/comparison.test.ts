import { expect, it } from "vitest";
import { compareRuns } from "../src/simulation/engine/comparison";
import { DEFAULT_CONFIG } from "../src/types/simulation";
import { DEFAULT_EVENTS } from "../src/simulation/engine/SimulationEngine";
it("compares two runs with identical seed, scenario and intervention timing", () => {
  const generator = compareRuns({
    config: { ...DEFAULT_CONFIG, attendees: 20, arrivalWindow: 30 },
    schedule: DEFAULT_EVENTS,
    decisions: [],
    action: "add-lane",
    at: 60,
  });
  let next = generator.next();
  while (!next.done) next = generator.next();
  const r = next.value;
  expect(r.seed).toBe(DEFAULT_CONFIG.seed);
  expect(r.applied).toBe(true);
  expect(r.before.metrics.total).toBe(r.after.metrics.total);
  expect(r.before.metrics.checkedIn).toBe(20);
  expect(r.after.metrics.checkedIn).toBe(20);
  expect(r.before.metrics.completionTime).not.toBe(
    r.after.metrics.completionTime,
  );
  expect(r.beforeFrames[0].agents).toEqual(r.afterFrames[0].agents);
}, 30000);
