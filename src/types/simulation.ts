import type { ServiceStation } from "./world";
import type { DecisionAction } from "./actions";
import type { CausalEvent } from "./causality";
import { z } from "zod";
import type { Point } from "../game/maps/venue";
import type { Direction, Role } from "../game/sprites/SpriteAdapter";
export const ConfigSchema = z
  .object({
    attendees: z.number().int().min(20).max(200),
    staff: z.number().int().min(6).max(20),
    budget: z.number().min(0).max(1000000),
    seed: z.number().int().min(1).max(2147483647),
    layout: z.enum(["standard", "narrow"]),
    serviceSeconds: z.number().min(5).max(60),
    arrivalWindow: z.number().min(30).max(600),
    desks: z.number().int().min(1).max(2),
    reserveSpaceAvailable: z.boolean().default(true),
    reserveEquipmentAvailable: z.boolean().default(true),
    durationMinutes: z.number().int().min(120).max(1440),
  })
  .strict();
export type ScenarioConfig = z.infer<typeof ConfigSchema>;
export const DEFAULT_CONFIG: ScenarioConfig = {
  attendees: 200,
  staff: 10,
  budget: 10000,
  seed: 314159,
  layout: "standard",
  serviceSeconds: 12,
  arrivalWindow: 90,
  desks: 2,
  reserveSpaceAvailable: true,
  reserveEquipmentAvailable: true,
  durationMinutes: 480,
};
export type AgentState =
  | "pending"
  | "walking"
  | "queue"
  | "service"
  | "toHall"
  | "seated"
  | "station"
  | "rerouting";
export type Agent = {
  id: string;
  position: Point;
  velocity: Point;
  arrivedAt: number | null;
  queueEnteredAt: number | null;
  checkInStartTime: number | null;
  checkInFinishTime: number | null;
  serviceTicks: number;
  qualifiedForCheckIn: boolean;
  previous: Point;
  target: Point;
  speed: number;
  state: AgentState;
  role: Role;
  route: Point[];
  zone: string;
  direction: Direction;
  arrivalAt: number;
  queueAt: number | null;
  checkedIn: boolean;
  wait: number;
  station: string;
  travel: number;
  blocked: number;
  busySeconds: number;
};
export type EventType =
  | "rain"
  | "catering"
  | "congestion"
  | "staff"
  | "bottleneck"
  | "hall-pressure"
  | "decision"
  | "emergency";
export type SimEvent = {
  id: string;
  time: number;
  type: EventType;
  title: string;
  detail: string;
  severity: "info" | "warning" | "critical";
};
export type DecisionId = "add-lane" | "stagger" | "reassign" | "reorder";
export type DecisionRecord = {
  id: DecisionId;
  time: number;
  operator?: string;
  actionId?: string;
  approval?: "human" | "scenario" | "legacy" | "counterfactual";
};
export type ScheduledEvent = { type: "rain" | "catering"; time: number };
export type Metrics = {
  total: number;
  checkedIn: number;
  waiting: number;
  averageWait: number | null;
  awaitingCheckIn: number;
  movingToQueue: number;
  inService: number;
  zoneDensity: Record<string, number | null>;
  zonePopulation: Record<string, number>;
  zoneAreaSquareMeters: Record<string, number>;
  zoneOccupancyRate: Record<string, number | null>;
  staffAssignments: Record<string, string[]>;
  maxQueue: number;
  peakOccupancy: number;
  zoneOccupancy: Record<string, number>;
  staffAvailable: number;
  staffWorkload: number;
  scheduleDelay: number;
  completionTime: number | null;
  arrived: number;
  density: number;
};
export type MetricsSample = {
  time: number;
  queue: number;
  checkedIn: number;
  occupancy: number;
};
export type Snapshot = {
  observedAt?: number;
  dynamicObstacles: Point[];
  serviceStations: ServiceStation[];
  causalEvents: CausalEvent[];
  decisionActions: DecisionAction[];
  time: number;
  agents: Agent[];
  events: SimEvent[];
  metrics: Metrics;
  history: MetricsSample[];
  rain: boolean;
  cateringReadyAt: number;
  reordered: boolean;
  extraLane: boolean;
  staggered: boolean;
  reassigned: boolean;
  halted: boolean;
  complete: boolean;
  decisions: DecisionRecord[];
};
