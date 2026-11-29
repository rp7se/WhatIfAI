import { it, expect } from "vitest";
import { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import { DEFAULT_CONFIG } from "../src/types/simulation";
import { approve } from "./helpers";
it("blocks direct execution and records explicit confirmation with operator and simulated time", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.step(70);
  expect(e.applyDecision("add-lane").ok).toBe(false);
  expect(e.extraLane).toBe(false);
  const a = e.requestAction("add-lane");
  expect(e.confirmAction(a.actionId, "", true).ok).toBe(false);
  expect(e.confirmAction(a.actionId, "负责人", false).ok).toBe(false);
  expect(e.extraLane).toBe(false);
  expect(e.confirmAction(a.actionId, "负责人", true).ok).toBe(true);
  expect(e.decisions.find((d) => d.id === "add-lane")).toMatchObject({
    operator: "负责人",
    time: 70,
    actionId: a.actionId,
    approval: "human",
  });
  expect(
    e.snapshot().decisionActions.find((d) => d.actionId === a.actionId)?.status,
  ).toBe("applied");
});
it("reports unavailable space, equipment and insufficient budget independently", () => {
  const e = new SimulationEngine({
    ...DEFAULT_CONFIG,
    reserveSpaceAvailable: false,
    reserveEquipmentAvailable: false,
    budget: 100,
  });
  e.trigger("rain");
  const missing = e
    .prerequisites("add-lane")
    .filter((p) => !p.satisfied)
    .map((p) => p.id);
  expect(missing).toEqual(
    expect.arrayContaining(["space", "equipment", "budget"]),
  );
  expect(approve(e, "add-lane").ok).toBe(false);
  expect(e.extraLane).toBe(false);
});
it("checks staff qualifications and actual route connectivity", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.trigger("rain");
  e.agents
    .filter((a) => a.role === "staff")
    .forEach((a) => (a.qualifiedForCheckIn = false));
  expect(
    e.prerequisites("add-lane").find((p) => p.id === "qualified")?.satisfied,
  ).toBe(false);
  const blocked = new SimulationEngine(DEFAULT_CONFIG);
  blocked.trigger("rain");
  blocked.setDynamicObstacles([{ x: 27, y: 14 }]);
  expect(
    blocked.prerequisites("add-lane").find((p) => p.id === "route")?.satisfied,
  ).toBe(false);
  expect(approve(blocked, "add-lane").ok).toBe(false);
});
it("rechecks prerequisites at confirmation and never reuses an old applied approval", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.trigger("rain");
  const a = e.requestAction("add-lane");
  e.setDynamicObstacles([{ x: 27, y: 14 }]);
  expect(e.confirmAction(a.actionId, "负责人", true).ok).toBe(false);
  expect(e.extraLane).toBe(false);
  const next = new SimulationEngine(DEFAULT_CONFIG);
  next.trigger("rain");
  const b = next.requestAction("add-lane");
  expect(next.confirmAction(b.actionId, "负责人", true).ok).toBe(true);
  expect(next.confirmAction(b.actionId, "负责人", true).ok).toBe(false);
});
it("preserves affected worker position and only enables service on actual arrival", () => {
  const e = new SimulationEngine(DEFAULT_CONFIG);
  e.trigger("rain");
  const worker = e.agents.find(
      (a) => a.role === "staff" && a.station === "outdoor",
    )!,
    before = { ...worker.position };
  expect(approve(e, "add-lane").ok).toBe(true);
  expect(worker.position).toEqual(before);
  expect(worker.station).toBe("extra");
  expect(
    e.worldState().serviceStations.find((s) => s.id === "extra")?.ready,
  ).toBe(false);
  expect(
    e.prerequisites("add-lane").find((p) => p.id === "exit")?.satisfied,
  ).toBe(true);
});
