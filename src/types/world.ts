import type { WorldCommand } from "./commands";
import type { Point } from "../game/maps/venue";
import type {
  Agent,
  AgentState,
  ScenarioConfig,
  ScheduledEvent,
  Snapshot,
  Metrics,
  DecisionRecord,
} from "./simulation";
export type WorldAgent = {
  id: string;
  role: Agent["role"];
  position: Point;
  destination: Point;
  velocity: Point;
  currentState: AgentState;
  currentRoute: Point[];
  currentZone: string;
  arrivalTime: number;
  checkInStartTime: number | null;
  checkInFinishTime: number | null;
};
export type WorldZone = {
  id: string;
  label: string;
  cells: Point[];
  areaSquareMeters: number;
  capacity: number | null;
  reserved: boolean;
};
export type ServiceStation = {
  id: "indoor" | "outdoor" | "extra";
  position: Point;
  staffPosition: Point;
  enabled: boolean;
  ready: boolean;
  equipmentAvailable: boolean;
  serviceSeconds: number;
  queue: string[];
  servingAgent: string | null;
  progress: number;
};
export type WorldState = {
  simulationTime: number;
  tick: number;
  randomSeed: number;
  agents: WorldAgent[];
  zones: WorldZone[];
  entrances: { id: string; cells: Point[]; widthMeters: number }[];
  exits: { id: string; position: Point; reserved: boolean }[];
  obstacles: Point[];
  serviceStations: ServiceStation[];
  staffAssignments: {
    agentId: string;
    station: string;
    position: Point;
    destination: Point;
    qualified: boolean;
  }[];
  eventQueue: ScheduledEvent[];
  activeEvents: Snapshot["causalEvents"];
  metrics: Metrics;
  scenarioConfig: ScenarioConfig;
};
export type EngineCheckpoint = {
  version: 2;
  modelSchema: 1;
  world: WorldState;
  frame: Snapshot;
  runtime: {
    origin?: EngineCheckpoint;
    commandLog: WorldCommand[];
    replayQueue: WorldCommand[];
    schedule: ScheduledEvent[];
    queues: Record<string, string[]>;
    service: Record<string, number>;
    seatTargets: Point[];
    spent: number;
    nextSeat: number;
    pendingDecisions: DecisionRecord[];
    congestionSeen: boolean;
    bottleneckSeen: boolean;
    pressureSeen: boolean;
    dynamicObstacles: Point[];
  };
};
