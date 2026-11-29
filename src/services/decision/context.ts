import type { SimulationEngine } from "../../simulation/engine/SimulationEngine";
import type { DecisionContext } from "../../types/decision";
export function decisionContext(engine: SimulationEngine): DecisionContext {
  const s = engine.snapshot();
  return {
    config: engine.config,
    time: s.time,
    waiting: s.metrics.waiting,
    occupancy: s.metrics.zoneOccupancy["Check-in"],
    rain: s.rain,
    halted: s.halted,
    appliedDecisions: s.decisions.map((d) => d.id),
    staff: s.agents
      .filter((a) => a.role !== "attendee")
      .map((a) => ({
        id: a.id,
        station: a.station,
        x: a.position.x,
        y: a.position.y,
      })),
  };
}
