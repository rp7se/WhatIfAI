import {HANDAN_REGION} from '../services/knowledge/policy';
import {ReportReviewSchema,type ReportReview} from '../services/presentation/reportReview';
import type { EngineCheckpoint } from "../types/world";
import { RegionSchema } from '../types/evidence';
import { EvidenceSchema, type Evidence } from "../types/decision";
import { z } from "zod";
import {
  ConfigSchema,
  DEFAULT_CONFIG,
  type Metrics,
  type SimEvent,
  type DecisionRecord,
  type ScenarioConfig,
  type ScheduledEvent,
} from "../types/simulation";
import { SimulationEngine } from "../simulation/engine/SimulationEngine";
export const STORAGE_KEY = "whatif.workspace.v2";
export const ScenarioSchema = z.object({
  region:RegionSchema.nullable().optional(),
  id: z.string(),
  name: z.string().min(1).max(80),
  description: z.string().max(600),
  startAt: z.string(),
  config: ConfigSchema,
  updatedAt: z.string(),
});
export type Scenario = z.infer<typeof ScenarioSchema>;
export type SavedReport = {
  decisionReview?:ReportReview;
  modelVersion?: "simulation-2.0";
  id: string;
  scenarioId: string;
  scenarioName: string;
  createdAt: string;
  time: number;
  config: ScenarioConfig;
  metrics: Metrics;
  events: SimEvent[];
  decisions: DecisionRecord[];
  complete: boolean;
  halted: boolean;
  evidence?: Evidence[];
};
const nonnegative = z.number().finite().min(0);
const ReportSchema = z.object({
  decisionReview:ReportReviewSchema.optional(),
  modelVersion: z.literal("simulation-2.0").optional(),
  id: z.string(),
  scenarioId: z.string(),
  scenarioName: z.string(),
  createdAt: z.string().refine((v) => Number.isFinite(Date.parse(v))),
  time: nonnegative,
  config: ConfigSchema,
  complete: z.boolean(),
  halted: z.boolean(),
  metrics: z.object({
    total: nonnegative,
    checkedIn: nonnegative,
    waiting: nonnegative,
    averageWait: nonnegative.nullable(),
    zonePopulation: z.record(z.string(), nonnegative).default({}),
    zoneAreaSquareMeters: z.record(z.string(), nonnegative).default({}),
    awaitingCheckIn: nonnegative.default(0),
    movingToQueue: nonnegative.default(0),
    inService: nonnegative.default(0),
    zoneDensity: z.record(z.string(), nonnegative.nullable()).default({}),
    zoneOccupancyRate: z.record(z.string(), nonnegative.nullable()).default({}),
    staffAssignments: z.record(z.string(), z.array(z.string())).default({}),
    maxQueue: nonnegative,
    peakOccupancy: nonnegative,
    zoneOccupancy: z.record(z.string(), nonnegative),
    staffAvailable: nonnegative,
    staffWorkload: nonnegative,
    scheduleDelay: nonnegative,
    completionTime: nonnegative.nullable(),
    arrived: nonnegative,
    density: nonnegative,
  }),
  events: z.array(
    z.object({
      id: z.string(),
      time: nonnegative,
      type: z.enum([
        "rain",
        "catering",
        "congestion",
        "staff",
        "bottleneck",
        "hall-pressure",
        "decision",
        "emergency",
      ]),
      title: z.string(),
      detail: z.string(),
      severity: z.enum(["info", "warning", "critical"]),
    }),
  ),
  decisions: z.array(
    z.object({
      id: z.enum(["add-lane", "stagger", "reassign", "reorder"]),
      operator: z.string().optional(),
      actionId: z.string().optional(),
      approval: z
        .enum(["human", "scenario", "legacy", "counterfactual"])
        .optional(),
      time: nonnegative,
    }),
  ),
  evidence: z.array(EvidenceSchema).optional(),
});
export type PlanId = "baseline" | "add-lane" | "stagger" | "reassign";
export type Replay = {
  checkpoint?: EngineCheckpoint;
  manualEvents?: ScheduledEvent[];
  scenarioId: string;
  time: number;
  schedule: ScheduledEvent[];
  decisions: DecisionRecord[];
  halted: boolean;
};
export type WorkspaceData = {
  scenarios: Scenario[];
  activeId: string;
  reports: SavedReport[];
  plans: PlanId[];
  settings: { speed: number; routes: boolean; reduceMotion: boolean };
  run?: Replay;
};
export function initialWorkspace(): WorkspaceData {
  const now = new Date().toISOString();
  return {
    scenarios: [
      {
        id: "campus",
        region: {...HANDAN_REGION},
        name: "校园迎新活动 · 暴雨应急演练",
        description:
          "200 人校园活动：暴雨转移签到、餐饮延迟与入口压力的连续推演。",
        startAt: "2026-11-26T09:00",
        config: { ...DEFAULT_CONFIG },
        updatedAt: now,
      },
      {
        id: "conference",
        name: "学术交流会议",
        description: "复用校园示范大厅，演练 120 人会议的签到与工作人员分配。",
        startAt: "2026-11-26T10:00",
        config: {
          ...DEFAULT_CONFIG,
          attendees: 120,
          staff: 8,
          serviceSeconds: 10,
          arrivalWindow: 180,
          seed: 271828,
        },
        updatedAt: now,
      },
      {
        id: "exhibition",
        name: "校园成果展示",
        description:
          "复用示范平面图，以收窄入口和更分散的到达窗口测试 160 人展览。",
        startAt: "2026-11-26T13:00",
        config: {
          ...DEFAULT_CONFIG,
          attendees: 160,
          staff: 12,
          layout: "narrow",
          arrivalWindow: 300,
          seed: 161803,
        },
        updatedAt: now,
      },
    ],
    activeId: "campus",
    reports: [],
    plans: ["baseline"],
    settings: { speed: 1, routes: true, reduceMotion: false },
  };
}
export function readWorkspace(
  storage?: Pick<Storage, "getItem">,
): WorkspaceData {
  const fallback = initialWorkspace();
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const data = JSON.parse(raw) as WorkspaceData;
    const scenarios = z
      .array(ScenarioSchema)
      .min(1)
      .max(100)
      .parse(data.scenarios);
    const activeId = scenarios.some((s) => s.id === data.activeId)
      ? data.activeId
      : scenarios[0].id;
    const settings = z
      .object({
        speed: z.union([z.literal(1), z.literal(2), z.literal(4)]),
        routes: z.boolean(),
        reduceMotion: z.boolean(),
      })
      .parse(data.settings);
    const plans = z
      .array(z.enum(["baseline", "add-lane", "stagger", "reassign"]))
      .max(4)
      .parse(data.plans);
    const run =
      data.run &&
      z
        .object({
          checkpoint: z.unknown().optional(),
          manualEvents: z
            .array(
              z.object({
                type: z.enum(["rain", "catering"]),
                time: z.number().int().min(0),
              }),
            )
            .max(2)
            .optional(),
          scenarioId: z.string(),
          time: z.number().int().min(0).max(14400),
          schedule: z
            .array(
              z.object({
                type: z.enum(["rain", "catering"]),
                time: z.number().int().min(0),
              }),
            )
            .max(2),
          decisions: z
            .array(
              z.object({
                id: z.enum(["add-lane", "stagger", "reassign", "reorder"]),
                operator: z.string().optional(),
                actionId: z.string().optional(),
                approval: z
                  .enum(["human", "scenario", "legacy", "counterfactual"])
                  .optional(),
                time: z.number().int().min(0),
              }),
            )
            .max(4),
          halted: z.boolean(),
        })
        .parse(data.run);
    const reports = Array.isArray(data.reports)
      ? data.reports
          .flatMap((r) => {
            const parsed = ReportSchema.safeParse(r);
            return parsed.success ? [parsed.data] : [];
          })
          .slice(0, 20)
      : [];
    return {
      scenarios,
      activeId,
      settings,
      plans,
      reports,
      run: run as Replay | undefined,
    };
  } catch {
    return fallback;
  }
}
export function restoreEngine(data: WorkspaceData) {
  const scenario =
    data.scenarios.find((s) => s.id === data.activeId) ?? data.scenarios[0];
  const run = data.run?.scenarioId === scenario.id ? data.run : undefined;
  if (run?.checkpoint) {
    try {
      return SimulationEngine.fromCheckpoint(run.checkpoint);
    } catch {
      /* Older replay fields remain usable after a damaged checkpoint. */
    }
  }
  const manual = run?.manualEvents ?? [];
  const schedule = run?.schedule?.filter(
    (event) => !manual.some((item) => item.type === event.type),
  );
  const engine = new SimulationEngine(scenario.config, schedule);
  // Older saves can include an event triggered immediately at time zero.
  if (!manual.length)
    run?.schedule
      .filter((e) => e.time === 0)
      .forEach((e) => engine.trigger(e.type));
  if (run) {
    const actions = [
      ...manual.map((event) => ({ time: event.time, event })),
      ...run.decisions.map((decision) => ({ time: decision.time, decision })),
    ].sort((a, b) => a.time - b.time);
    for (const action of actions) {
      if (action.time > run.time) {
        if ("decision" in action) engine.scheduleDecision(action.decision);
        continue;
      }
      engine.step(Math.max(0, action.time - engine.time));
      // Approvals and manual events occur after the completed tick.
      if ("event" in action) engine.trigger(action.event.type);
      else if (!engine.decisions.some((d) => d.id === action.decision.id))
        engine.confirmAction(
          engine.requestAction(action.decision.id).actionId,
          action.decision.operator ?? "旧版本已确认操作（迁移）",
          true,
        );
    }
    engine.step(Math.max(0, run.time - engine.time));
    if (run.halted) engine.emergencyStop("用户报告紧急情况");
  }
  return engine;
}

// Keep saved scenarios/reports; a full page load starts a fresh, paused rehearsal.
// Route changes do not call this function or recreate the workspace provider.
export function initialWorkspaceForPageLoad(data: WorkspaceData): WorkspaceData {
  return {
    ...data,
    activeId: data.scenarios.find(s => s.id === 'campus')?.id ?? data.activeId,
    scenarios:data.scenarios.map(s=>s.id==='campus'&&s.region==null?{...s,region:{...HANDAN_REGION}}:s),
    settings: {...data.settings, speed: 1},
    run: undefined,
  };
}

export function createInitialRehearsal(data: WorkspaceData) {
  const scenario = data.scenarios.find(s => s.id === data.activeId) ?? data.scenarios[0];
  return new SimulationEngine(scenario.config);
}
