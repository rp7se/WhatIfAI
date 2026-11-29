import { SimulationEngine } from "./SimulationEngine";
import type {
  DecisionId,
  DecisionRecord,
  ScenarioConfig,
  ScheduledEvent,
  Snapshot,
} from "../../types/simulation";
import type { EngineCheckpoint } from "../../types/world";
import type { WorldCommand } from "../../types/commands";
import { explainBranches, type BranchAnalysis } from "./comparisonAnalysis";
export type ComparisonRequest = {
  config: ScenarioConfig;
  schedule: ScheduledEvent[];
  decisions: DecisionRecord[];
  action: DecisionId;
  at: number;
  initialState?: EngineCheckpoint;
  commands?: WorldCommand[];
  horizon?: number;
};
export type ComparisonResult = {
  before: Snapshot;
  after: Snapshot;
  beforeFrames: Snapshot[];
  afterFrames: Snapshot[];
  seed: number;
  at: number;
  action: DecisionId;
  applied: boolean;
  reason: string;
  horizon: number;
  initialSnapshot: EngineCheckpoint;
  initialSnapshotId: string;
  arrivalSchedule: { id: string; arrivalAt: number }[];
  observationWindow: { from: number; until: number; limit: number };
  analysis: BranchAnalysis;
};
export function checkpointId(snapshot: EngineCheckpoint) {
  let h = 2166136261;
  const text = JSON.stringify(snapshot);
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return `world-${(h >>> 0).toString(16)}`;
}
function capture(engine: SimulationEngine, observedAt: number): Snapshot {
  const s = engine.snapshot(observedAt);
  return {
    ...s,
    observedAt,
    agents: s.agents.map((a) => ({
      ...a,
      route:
        a.role !== "attendee" || Number(a.id.slice(1)) % 35 === 0
          ? a.route
          : [],
    })),
    history: [],
  };
}
export function* compareRuns(
  req: ComparisonRequest,
): Generator<number, ComparisonResult> {
  const initial = structuredClone(
    req.initialState ??
      new SimulationEngine(req.config, req.schedule).exportCheckpoint(),
  );
  const commands = structuredClone(
      req.commands ?? [
        ...initial.runtime.commandLog,
        ...initial.runtime.replayQueue,
      ],
    ),
    from = initial.world.simulationTime;
  const before = SimulationEngine.replay(initial, commands, from),
    after = SimulationEngine.replay(initial, commands, from);
  if (!req.commands)
    for (const d of req.decisions) {
      before.scheduleDecision(d);
      after.scheduleDecision(d);
    }
  const at = Math.max(from, Math.floor(req.at));
  const horizon = Math.min(
    86400,
    Math.max(
      at + 1,
      Math.floor(
        req.horizon ?? Math.min(req.config.durationMinutes * 60, 7200),
      ),
    ),
  );
  const beforeFrames: Snapshot[] = [],
    afterFrames: Snapshot[] = [];
  let applied = false,
    reason = "尚未到达干预时刻。",
    until = from;
  const intervene = () => {
    const action = after.requestAction(req.action);
    const result = after.confirmAction(
      action.actionId,
      "对比方案假设确认",
      true,
      "counterfactual",
    );
    applied = result.ok;
    reason = result.reason;
  };
  if (at === from) intervene();
  beforeFrames.push(capture(before, from));
  afterFrames.push(capture(after, from));
  for (let t = from + 1; t <= horizon; t++) {
    const previousEvents = before.causalEventCount() + after.causalEventCount();
    before.step();
    after.step();
    if (t === at) intervene();
    until = t;
    const hasEvent =
      before.causalEventCount() + after.causalEventCount() !== previousEvents;
    if (hasEvent || t % 30 === 0 || t === at || t === horizon) {
      beforeFrames.push(capture(before, t));
      afterFrames.push(capture(after, t));
    }
    if (t % 120 === 0) yield (t - from) / (horizon - from);
    // Completed branches hold their terminal state through the same observation limit.
  }
  const beforeResult = before.snapshot(until),
    afterResult = after.snapshot(until);
  return {
    before: beforeResult,
    after: afterResult,
    beforeFrames,
    afterFrames,
    seed: initial.world.randomSeed,
    at,
    action: req.action,
    applied,
    reason,
    horizon,
    initialSnapshot: initial,
    initialSnapshotId: checkpointId(initial),
    arrivalSchedule: initial.frame.agents
      .filter((a) => a.role === "attendee")
      .map((a) => ({ id: a.id, arrivalAt: a.arrivalAt })),
    observationWindow: { from, until, limit: horizon },
    analysis: explainBranches(beforeResult, afterResult),
  };
}
