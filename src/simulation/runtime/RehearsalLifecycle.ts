import { SimulationEngine } from '../engine/SimulationEngine';

export function isInitialRehearsal(engine: SimulationEngine) {
  return engine.time === 0 && !engine.rain && !engine.cateringReadyAt &&
    !engine.halted && !engine.complete && engine.commands().length === 0 &&
    engine.decisions.length === 0;
}

export function restoreInitialRehearsal(engine: SimulationEngine) {
  return SimulationEngine.fromCheckpoint(engine.initialCheckpoint());
}
