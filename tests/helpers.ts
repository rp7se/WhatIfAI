import type { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import type { DecisionId } from "../src/types/simulation";
export function approve(engine: SimulationEngine, id: DecisionId) {
  const action = engine.requestAction(id);
  return engine.confirmAction(action.actionId, "测试活动负责人", true);
}
