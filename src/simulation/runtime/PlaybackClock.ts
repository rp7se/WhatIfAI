// Playback acceleration only. The deterministic model still advances one simulated second per tick.
export const SIMULATION_TICKS_PER_SECOND = 24;
export class PlaybackClock {
  private remainder = 0;
  consume(elapsedSeconds: number, speed = 1): number {
    this.remainder += Math.max(0, Math.min(elapsedSeconds, 0.5)) * SIMULATION_TICKS_PER_SECOND * speed;
    const steps = Math.min(12, Math.floor(this.remainder + 1e-9));
    this.remainder -= steps;
    return steps;
  }
}
export type SimulationTimingSummary = { count: number; meanMs: number; p95Ms: number };
export class SimulationUpdateMeter {
  private costs: number[] = [];
  private sum = 0;
  record(milliseconds: number) { this.costs.push(milliseconds); this.sum += milliseconds; }
  summary(): SimulationTimingSummary {
    const sorted = [...this.costs].sort((a,b)=>a-b), count=sorted.length;
    return {count,meanMs:count?this.sum/count:0,p95Ms:count?sorted[Math.min(count-1,Math.floor(count*.95))]:0};
  }
}
