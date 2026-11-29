import { writeFileSync, mkdirSync } from "node:fs";
import { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import { DEFAULT_CONFIG } from "../src/types/simulation";
const started = performance.now(),
  engine = new SimulationEngine(DEFAULT_CONFIG);
engine.step(7200);
const elapsed = performance.now() - started;
const snapshotStart = performance.now();
for (let i = 0; i < 100; i++) engine.snapshot();
const snapshotMs = (performance.now() - snapshotStart) / 100;
const result = {
  at: new Date().toISOString(),
  scope: "headless engine computation, not browser render FPS",
  agents: engine.agents.length,
  attendees: engine.metrics().total,
  checkedIn: engine.metrics().checkedIn,
  complete: engine.complete,
  actualTicks: engine.time,
  elapsedMs: elapsed,
  activeTicksPerWallSecond: (engine.time / elapsed) * 1000,
  averageDetachedSnapshotMs: snapshotMs,
  causalEvents: engine.causalEventCount(),
};
mkdirSync("artifacts/intelligence2", { recursive: true });
writeFileSync(
  "artifacts/intelligence2/engine-benchmark.json",
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result, null, 2));
