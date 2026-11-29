import type { SimulationTimingSummary } from '../../simulation/runtime/PlaybackClock';
import type {FrameAudit} from '../display/FrameAudit';
export type RendererStats = {
  fps: number;
  recentFps: number;
  meanFrameMs: number;
  p95FrameMs: number;
  p95UpdateMs: number;
  visibleAgents: number;
  totalAgents: number;
  movingAgents: number;
  activeAnimations: number;
  sampleSeconds: number;
  minVisibleAgents: number;
  sampleFrames: number;
  simulationTps: number;
  simulationUpdateMs: number;
  meanSimulationUpdateMs: number|null;
  p95SimulationUpdateMs: number|null;
  simulationUpdateSamples: number;
  minimumSecondFps: number;
  qualified: boolean;
  frameAudit?:ReturnType<FrameAudit['snapshot']>;
};
const percentile = (values: number[], p: number) => values.length ? [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] : 0;
/** Actual POST_RENDER wall-clock intervals. Never reads smoothed/theoretical FPS. */
export class RendererMeter {
  private began = 0;
  private last = 0;
  private reportAt = 0;
  private visibleCount = -1;
  private frames: number[] = [];
  private costs: number[] = [];
  private tickStart = 0;
  private binStart = 0;
  private binFrames = 0;
  private minimum = Infinity;
  sample(now: number, cost: number, visible: number, moving: number, _regime: string, tick = 0, total = visible, animations = moving, simulationMs = 0, timing?:SimulationTimingSummary): RendererStats | null {
    if (this.visibleCount !== visible || now < this.last) {
      this.visibleCount = visible;
      this.began = this.last = this.reportAt = this.binStart = now;
      this.tickStart = tick;
      this.frames = [];
      this.costs = [];
      this.binFrames = 0;
      this.minimum = Infinity;
      return null;
    }
    const interval = now - this.last;
    this.last = now;
    if (interval <= 0) return null;
    this.frames.push(interval);
    this.costs.push(cost);
    this.binFrames++;
    if (now - this.reportAt < 1000) return null;
    const recent = 1000 * this.binFrames / (now - this.binStart);
    this.minimum = Math.min(this.minimum, recent);
    this.binStart = now;
    this.binFrames = 0;
    this.reportAt = now;
    const duration = now - this.began;
    const fps = 1000 * this.frames.length / duration;
    return {
      fps,
      recentFps: recent,
      meanFrameMs: duration / this.frames.length,
      p95FrameMs: percentile(this.frames, .95),
      p95UpdateMs: percentile(this.costs, .95),
      visibleAgents: visible,
      totalAgents: total,
      movingAgents: moving,
      activeAnimations: animations,
      sampleSeconds: duration / 1000,
      minVisibleAgents: visible,
      sampleFrames: this.frames.length,
      simulationTps: Math.max(0, tick - this.tickStart) * 1000 / duration,
      simulationUpdateMs: simulationMs,
      meanSimulationUpdateMs:timing?.count?timing.meanMs:null,
      p95SimulationUpdateMs:timing?.count?timing.p95Ms:null,
      simulationUpdateSamples:timing?.count??0,
      minimumSecondFps: this.minimum,
      qualified: duration >= 60000 && visible >= 210 && this.minimum >= 30
    };
  }
}
