import { validateCheckpoint } from "./checkpointValidation";
import type { WorldCommand } from "../../types/commands";
import { buildAction } from "./DecisionActions";
import { simText } from "../../i18n/simulation";
import type {
  DecisionAction,
  ActionPrerequisite,
  ActionNarrative,
} from "../../types/actions";
import { isEmergency } from "../../game/maps/venue";
import { EventCausalityEngine } from "./EventCausalityEngine";
import type { CausalEvent, CausalEventType } from "../../types/causality";
import type {
  WorldState,
  EngineCheckpoint,
  ServiceStation,
} from "../../types/world";
import { worldZones, STATION_POINTS, traversable } from "./topology";
import { OccupancyIndex, yieldLocalSpace } from "./localAvoidance";
import {
  type Point,
  indoorDesk,
  outdoorDesk,
  extraDesk,
  walkable,
  zoneAt,
} from "../../game/maps/venue";
import { findPath, cellKey } from "../../game/pathfinding/astar";
import { seededRandom } from "./random";
import {
  ConfigSchema,
  type ScenarioConfig,
  type Agent,
  type Snapshot,
  type SimEvent,
  type DecisionId,
  type ScheduledEvent,
  type Metrics,
  type DecisionRecord,
  type MetricsSample,
} from "../../types/simulation";
const equal = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const dist = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const DEFAULT_EVENTS: ScheduledEvent[] = [
  { type: "rain", time: 25 },
  { type: "catering", time: 40 },
];
export class SimulationEngine {
  readonly config: ScenarioConfig;
  private causality = new EventCausalityEngine();
  private zoneModels: ReturnType<typeof worldZones>;
  time = 0;
  agents: Agent[] = [];
  events: SimEvent[] = [];
  history: MetricsSample[] = [];
  decisions: DecisionRecord[] = [];
  private decisionActions: DecisionAction[] = [];
  private origin?: EngineCheckpoint;
  private commandLog: WorldCommand[] = [];
  private replayQueue: WorldCommand[] = [];
  private replaying = false;
  rain = false;
  cateringReadyAt = 0;
  reordered = false;
  extraLane = false;
  staggered = false;
  reassigned = false;
  halted = false;
  complete = false;
  schedule: ScheduledEvent[];
  maxQueue = 0;
  peakOccupancy = 0;
  completionTime: number | null = null;
  private dynamicObstacles: Point[] = [];
  private queues: Record<string, string[]> = {
    indoor: [],
    outdoor: [],
    extra: [],
  };
  private service: Record<string, number> = {};
  private seatTargets: Point[] = [];
  private spent = 0;
  private nextSeat = 0;
  private pendingDecisions: DecisionRecord[] = [];
  private congestionSeen = false;
  private bottleneckSeen = false;
  private pressureSeen = false;
  constructor(
    config: ScenarioConfig,
    schedule: ScheduledEvent[] = DEFAULT_EVENTS,
  ) {
    this.config = ConfigSchema.parse(config);
    this.zoneModels = worldZones(config.layout);
    this.schedule = schedule.map((e) => ({ ...e }));
    const rng = seededRandom(config.seed);
    const spawn: Point[] = [];
    for (let y = 2; y <= 29; y++)
      for (let x = 2; x <= 13; x++)
        if (walkable({ x, y })) spawn.push({ x, y });
    for (let i = spawn.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [spawn[i], spawn[j]] = [spawn[j], spawn[i]];
    }
    for (let y = 1; y <= 26; y++)
      for (const x of [30, 31, 33, 35, 37, 39, 41, 43, 45, 46])
        if (![2, 7, 22].includes(y) && walkable({ x, y }))
          this.seatTargets.push({ x, y });
    for (const y of [2, 7, 22]) this.seatTargets.push({ x: 46, y });
    this.seatTargets.sort(
      (a, b) =>
        Number(b.x === 46) - Number(a.x === 46) ||
        dist(b, { x: 30, y: 18 }) - dist(a, { x: 30, y: 18 }) ||
        b.x - a.x ||
        a.y - b.y,
    );
    for (let i = 0; i < config.attendees; i++) {
      const p = spawn[i];
      this.agents.push(
        this.agent(
          `P${String(i + 1).padStart(3, "0")}`,
          p,
          "attendee",
          "",
          rng() * config.arrivalWindow,
          0.9 + rng() * 0.35,
        ),
      );
    }
    const staffStations = [
      "indoor",
      "indoor",
      "outdoor",
      "outdoor",
      "hall",
      "hall",
      "spare",
    ];
    for (let i = 0; i < config.staff; i++) {
      const role = i === 0 ? "manager" : i < 3 ? "security" : "staff";
      const station =
        i < 3
          ? i === 0
            ? "control"
            : "security"
          : staffStations[(i - 3) % staffStations.length];
      let p = this.stationPosition(station, i);
      while (
        this.agents.some(
          (a) => a.role !== "attendee" && equal(a.position, p),
        ) ||
        !walkable(p)
      ) {
        p = { x: p.x + 1, y: p.y };
      }
      this.agents.push(this.agent(`S${i + 1}`, p, role, station, 0, 1.2));
    }
    this.cause(
      "WORLD_INITIALIZED",
      "world-initialized",
      "使用场景配置与固定种子创建独立人员",
      { attendees: config.attendees, staff: config.staff, seed: config.seed },
      [],
      ["Outdoor", "Check-in", "Main hall"],
      [],
      [],
      ["RAIN_START", "CATERING_DELAY", "ENTRANCE_BOTTLENECK"],
    );
    for (const e of this.schedule) if (e.time === 0) this.fire(e.type);
    this.seatTargets = this.seatTargets.filter(
      (p) =>
        !this.agents.some((a) => a.role !== "attendee" && equal(a.position, p)),
    );
    this.log(
      "decision",
      "Campus event initialized",
      "Fixed-seed rehearsal. Program starts at 09:00; check-in target is 10 minutes.",
      "info",
    );
    this.record();
    this.origin = this.exportCheckpoint(false);
  }
  private agent(
    id: string,
    p: Point,
    role: Agent["role"],
    station: string,
    arrivalAt: number,
    speed: number,
  ): Agent {
    return {
      id,
      position: { ...p },
      velocity: { x: 0, y: 0 },
      arrivedAt: role === "attendee" ? null : 0,
      queueEnteredAt: null,
      checkInStartTime: null,
      checkInFinishTime: null,
      serviceTicks: 0,
      qualifiedForCheckIn: role === "staff",
      previous: { ...p },
      target: { ...p },
      speed,
      state: role === "attendee" ? "pending" : "station",
      role,
      route: [],
      zone: zoneAt(p),
      direction: "down",
      arrivalAt,
      queueAt: null,
      checkedIn: false,
      wait: 0,
      station,
      travel: 0,
      blocked: 0,
      busySeconds: 0,
    };
  }
  private stationPosition(s: string, index = 0): Point {
    if (s === "indoor") return { x: 21 + (index % 2), y: 12 };
    if (s === "outdoor") return { x: 7 + (index % 2), y: 11 };
    if (s === "extra") return { x: 26 + (index % 2), y: 12 };
    if (s === "guide") return { x: 16 + (index % 2), y: 19 };
    if (s === "hall") return { x: 31, y: 7 + (index % 6) };
    if (s === "security") return { x: 16, y: 16 + index };
    return { x: 30, y: 3 + (index % 4) };
  }
  private log(
    type: SimEvent["type"],
    title: string,
    detail: string,
    severity: SimEvent["severity"] = "warning",
  ) {
    this.events.push({
      id: `e${this.events.length}`,
      time: this.time,
      type,
      title,
      detail,
      severity,
    });
  }
  private assignTarget(a: Agent, p: Point) {
    if (!equal(a.target, p)) {
      a.target = { ...p };
      a.route = this.planPath(a.position, p);
      a.blocked = 0;
    }
  }
  private waitingCells(station: string): Point[] {
    const desk =
      station === "outdoor"
        ? outdoorDesk
        : station === "extra"
          ? extraDesk
          : indoorDesk;
    const slots: Point[] = [desk];
    if (station !== "outdoor") {
      for (let y = 15; y <= 25; y += 2)
        for (let x = 17; x <= 29; x += 2) slots.push({ x, y });
      slots.sort(
        (a, b) => dist(a, desk) - dist(b, desk) || a.y - b.y || a.x - b.x,
      );
    }
    const outdoor: Point[] = [];
    for (let y = 2; y <= 29; y++)
      for (let x = 2; x <= 14; x += 2)
        if (
          walkable({ x, y }) &&
          !equal({ x, y }, outdoorDesk) &&
          !(y >= 17 && y <= 21)
        )
          outdoor.push({ x, y });
    outdoor.sort(
      (a, b) =>
        dist(a, station === "outdoor" ? outdoorDesk : { x: 14, y: 19 }) -
          dist(b, station === "outdoor" ? outdoorDesk : { x: 14, y: 19 }) ||
        a.y - b.y ||
        a.x - b.x,
    );
    return [...slots, ...outdoor];
  }
  private refreshQueues() {
    const claimed = new Set<number>();
    for (const station of ["indoor", "extra", "outdoor"]) {
      const cells = this.waitingCells(station);
      this.queues[station].forEach((id, index) => {
        const a = this.agents.find((a) => a.id === id)!;
        let target = cells[Math.min(index, cells.length - 1)];
        if (index > 0) {
          target =
            cells.find((p, j) => j > 0 && !claimed.has(cellKey(p))) ?? target;
        }
        claimed.add(cellKey(target));
        this.assignTarget(a, target);
        if (a.state !== "service")
          a.state = equal(a.position, a.target)
            ? "queue"
            : a.blocked > 3
              ? "rerouting"
              : "walking";
      });
    }
  }
  private enqueue(a: Agent) {
    const occupied = new Set(
      this.agents
        .filter((p) => p.id !== a.id && p.state !== "pending")
        .map((p) => cellKey(p.position)),
    );
    if (occupied.has(cellKey(a.position))) {
      let free: Point | undefined;
      for (let y = 2; y <= 29 && !free; y++)
        for (let x = 2; x <= 13; x++)
          if (walkable({ x, y }) && !occupied.has(cellKey({ x, y }))) {
            free = { x, y };
            break;
          }
      if (free) {
        a.position = { ...free };
        a.previous = { ...free };
      }
    }
    a.arrivedAt = this.time;
    const choices = this.rain
      ? this.extraLane
        ? ["indoor", "extra"]
        : ["indoor"]
      : ["indoor", "outdoor"];
    const station = choices.reduce((s, n) =>
      this.queues[s].length <= this.queues[n].length ? s : n,
    );
    this.queues[station].push(a.id);
    a.station = station;
    a.queueAt = this.time;
    a.state = "walking";
  }
  trigger(type: "rain" | "catering") {
    if (
      this.halted ||
      this.complete ||
      (type === "rain" ? this.rain : this.cateringReadyAt > 0)
    )
      return;
    this.recordCommand({ kind: "event", event: type });
    this.schedule = this.schedule.filter((e) => e.type !== type);
    this.schedule.push({ type, time: this.time });
    this.fire(type);
    this.refreshQueues();
    this.record();
  }
  private fire(type: "rain" | "catering") {
    if (type === "rain" && !this.rain) {
      const rain = this.cause(
        "RAIN_START",
        "rain-start",
        "到达预设或人工触发的暴雨时刻",
        { time: this.time },
        [],
        ["Outdoor"],
        [{ entity: "weather", field: "rain", before: false, after: true }],
        [],
        ["OUTDOOR_CHECKIN_CLOSED"],
      );
      this.rain = true;
      const closure = this.cause(
        "OUTDOOR_CHECKIN_CLOSED",
        "outdoor-closed",
        "暴雨状态使室外签到不可用",
        { rain: this.rain },
        ["outdoor"],
        ["Outdoor"],
        [{ entity: "outdoor", field: "enabled", before: true, after: false }],
        [rain.eventId],
        ["ARRIVAL_REDIRECTED"],
      );
      const moved = this.queues.outdoor.splice(0);
      delete this.service.outdoor;
      for (const id of moved) {
        const a = this.agents.find((a) => a.id === id)!;
        a.station = "indoor";
        a.state = "rerouting";
        a.route = [];
        this.queues.indoor.push(id);
      }
      if (moved.length)
        this.cause(
          "ARRIVAL_REDIRECTED",
          "rain-redirect",
          "室外签到关闭且仍有未完成签到的预约人员",
          { redirected: moved.length },
          moved,
          ["Outdoor", "Check-in"],
          moved.map((id) => ({
            entity: id,
            field: "station",
            before: "outdoor",
            after: "indoor",
          })),
          [closure.eventId],
          ["QUEUE_THRESHOLD_REACHED"],
        );
      this.log(
        "rain",
        "Heavy rain · outdoor check-in closed",
        `${moved.length} attendees rerouted. Outdoor processing stops; emergency corridor remains reserved.`,
      );
    }
    if (type === "catering" && this.cateringReadyAt === 0) {
      this.cateringReadyAt = this.time + 40 * 60;
      this.cause(
        "CATERING_DELAY",
        "catering-delay",
        "到达供餐延迟触发时刻",
        { delaySeconds: 2400, readyAt: this.cateringReadyAt },
        ["catering"],
        ["Catering"],
        [
          {
            entity: "catering",
            field: "readyAt",
            before: 0,
            after: this.cateringReadyAt,
          },
        ],
        [],
        ["PROGRAM_REORDERED"],
      );
      this.log(
        "catering",
        "Catering delayed by 40 minutes",
        "Program resequencing can reduce schedule pressure but does not add check-in capacity.",
      );
    }
  }
  prerequisites(id: DecisionId): ActionPrerequisite[] {
    const check = (
      id: string,
      description: string,
      satisfied: boolean,
      missingReason: string,
    ): ActionPrerequisite => ({ id, description, satisfied, missingReason });
    const checks = [
      check(
        "normal",
        simText.normal,
        !this.halted && !this.complete,
        simText.stopped,
      ),
      check(
        "unique",
        simText.notApplied,
        !this.decisions.some((d) => d.id === id),
        simText.duplicate,
      ),
    ];
    if (id === "add-lane") {
      const available = this.agents.filter(
        (a) =>
          a.role === "staff" &&
          a.qualifiedForCheckIn &&
          ["outdoor", "spare"].includes(a.station),
      );
      const target = this.stationPosition("extra"),
        safe = !isEmergency(extraDesk) && !isEmergency(target);
      const connected =
        this.isTraversable(extraDesk) &&
        this.isTraversable(target) &&
        this.planPath({ x: 16, y: 19 }, extraDesk).length > 0 &&
        (available.length === 0 ||
          available.some(
            (a) =>
              equal(a.position, target) ||
              this.planPath(a.position, target).length > 0,
          ));
      checks.push(
        check("rain", simText.rain, this.rain, simText.missingRain),
        check(
          "space",
          simText.space,
          this.config.reserveSpaceAvailable,
          simText.missingSpace,
        ),
        check(
          "equipment",
          simText.equipment,
          this.config.reserveEquipmentAvailable,
          simText.missingEquipment,
        ),
        check(
          "desk",
          simText.deskInstalled,
          this.config.desks >= 2,
          simText.missingDesk,
        ),
        check(
          "qualified",
          simText.qualified,
          available.length > 0,
          simText.missingQualified,
        ),
        check("exit", simText.exit, safe, simText.missingExit),
        check("route", simText.route, connected, simText.missingRoute),
        check(
          "budget",
          simText.budget,
          this.config.budget - this.spent >= 350,
          simText.missingBudget,
        ),
      );
    }
    if (id === "stagger")
      checks.push(
        check(
          "future",
          simText.future,
          this.agents.some(
            (a) => a.role === "attendee" && a.state === "pending",
          ),
          simText.noFuture,
        ),
      );
    if (id === "reassign")
      checks.push(
        check(
          "hall",
          simText.hall,
          this.agents.some(
            (a) =>
              a.role === "staff" &&
              a.station === "hall" &&
              (equal(a.position, this.stationPosition("guide")) ||
                this.planPath(a.position, this.stationPosition("guide"))
                  .length > 0),
          ),
          simText.noHall,
        ),
      );
    return checks;
  }
  canApply(id: DecisionId) {
    if (this.halted || this.complete)
      return { ok: false, reason: simText.stopped };
    if (this.decisions.some((d) => d.id === id))
      return { ok: false, reason: simText.duplicate };
    const missing = this.prerequisites(id).filter((p) => !p.satisfied);
    return {
      ok: !missing.length,
      reason:
        missing.map((p) => p.missingReason).join(" ") ||
        "模型执行条件已满足，仍需人工确认。",
    };
  }
  requestAction(id: DecisionId, narrative: ActionNarrative = {}) {
    const action = buildAction(
      id,
      this.decisionActions.length + 1,
      this.time,
      this.prerequisites(id),
      this.rain,
      narrative,
    );
    this.recordCommand({
      kind: "request",
      decision: id,
      actionId: action.actionId,
      narrative,
    });
    this.decisionActions.push(action);
    return structuredClone(action);
  }
  confirmAction(
    actionId: string,
    operator: string,
    approved: boolean,
    context: "human" | "counterfactual" = "human",
  ) {
    const action = this.decisionActions.find(
      (a) => a.actionId === actionId && a.status === "awaiting-approval",
    );
    if (!action) return { ok: false, reason: simText.unknownAction };
    if (!approved || !operator.trim())
      return { ok: false, reason: simText.approvalRequired };
    this.recordCommand({
      kind: "confirm",
      actionId,
      operator: operator.trim().slice(0, 80),
      approved,
      context,
    });
    action.prerequisites = this.prerequisites(action.actionType);
    const missing = action.prerequisites.filter((p) => !p.satisfied);
    if (missing.length) {
      action.status = "rejected";
      action.rejectionReason = missing.map((p) => p.missingReason).join(" ");
      return { ok: false, reason: action.rejectionReason };
    }
    this.cause(
      "DECISION_APPROVED",
      `approval-${action.actionId}`,
      context === "human"
        ? "操作人明确确认且当前执行条件全部满足"
        : "用户选择对比方案并确认假设执行，不作用于现场或当前演练",
      {
        operator,
        action: action.description,
        context: context === "human" ? "本机人工确认" : "分支假设确认",
      },
      [action.actionId],
      ["Check-in"],
      [],
      [],
      [],
    );
    const result = this.executeDecision(action.actionType, {
      operator: operator.trim().slice(0, 80),
      actionId: action.actionId,
      approval: context,
    });
    action.status = result.ok ? "applied" : "rejected";
    action.operator = operator.trim().slice(0, 80);
    action.appliedAt = result.ok ? this.time : null;
    action.rejectionReason = result.ok ? null : result.reason;
    return result;
  }
  cancelAction(actionId: string) {
    const action = this.decisionActions.find(
      (a) => a.actionId === actionId && a.status === "awaiting-approval",
    );
    if (action) {
      this.recordCommand({ kind: "cancel", actionId });
      action.status = "cancelled";
    }
  }
  /** Legacy direct execution is deliberately rejected; callers must confirm an action. */
  applyDecision(_id: DecisionId) {
    return { ok: false, reason: simText.approvalRequired };
  }
  private executeDecision(
    id: DecisionId,
    approval: Pick<DecisionRecord, "operator" | "actionId" | "approval">,
  ): { ok: boolean; reason: string } {
    const check = this.canApply(id);
    if (!check.ok) return check;
    this.decisions.push({ id, time: this.time, ...approval });
    if (id === "reorder") {
      this.reordered = true;
      this.cause(
        "PROGRAM_REORDERED",
        "program-reordered",
        "场景预置或已确认的流程调整",
        { serviceSeconds: this.config.serviceSeconds },
        ["program"],
        ["Main hall"],
        [{ entity: "program", field: "reordered", before: false, after: true }],
        this.parents("CATERING_DELAY"),
        ["QUEUE_THRESHOLD_REACHED"],
      );
      this.log(
        "decision",
        "Program resequenced",
        "Non-catering sessions run first. Check-in capacity and queues are unchanged.",
        "info",
      );
    }
    if (id === "add-lane") {
      this.extraLane = true;
      this.spent += 350;
      const staff = this.agents.find(
        (a) =>
          a.role === "staff" &&
          a.qualifiedForCheckIn &&
          ["outdoor", "spare"].includes(a.station) &&
          (equal(a.position, this.stationPosition("extra")) ||
            this.planPath(a.position, this.stationPosition("extra")).length >
              0),
      )!;
      const previousStation = staff.station;
      staff.station = "extra";
      staff.state = "rerouting";
      this.assignTarget(staff, this.stationPosition("extra"));
      const request = this.cause(
        "SECOND_DESK_REQUESTED",
        "second-desk-requested",
        "备用台前置条件满足并提交决策",
        { budgetSpent: 350, staffId: staff.id },
        ["extra"],
        ["Check-in"],
        [{ entity: "extra", field: "enabled", before: false, after: true }],
        this.parents("OUTDOOR_CHECKIN_CLOSED", "DECISION_APPROVED"),
        ["STAFF_REASSIGNED", "SECOND_DESK_OPENED"],
      );
      this.cause(
        "STAFF_REASSIGNED",
        "extra-staff-assigned",
        "将可调配工作人员移交备用台岗位",
        { staffId: staff.id },
        [staff.id],
        ["Outdoor", "Check-in"],
        [
          {
            entity: staff.id,
            field: "station",
            before: previousStation,
            after: "extra",
          },
        ],
        [request.eventId],
        ["SECOND_DESK_OPENED"],
      );
      const q = this.queues.indoor;
      const move = q.filter((_, i) => i > 0 && i % 2 === 1);
      this.queues.indoor = q.filter((id) => !move.includes(id));
      this.queues.extra.push(...move);
      move.forEach((id) => {
        this.agents.find((a) => a.id === id)!.station = "extra";
      });
      if (move.length)
        this.cause(
          "ARRIVAL_REDIRECTED",
          "desk-redirect",
          "备用台启用后重分配未服务的预约队列",
          { redirected: move.length },
          move,
          ["Check-in", "Outdoor"],
          move.map((id) => ({
            entity: id,
            field: "station",
            before: "indoor",
            after: "extra",
          })),
          [request.eventId],
          [],
        );
      this.log(
        "staff",
        "Reserve check-in lane requested",
        `${staff.id} is moving to desk B. Service begins only after arrival; cost 350.`,
        "info",
      );
    }
    if (id === "stagger") {
      this.staggered = true;
      let slot = 0;
      this.agents
        .filter((a) => a.state === "pending")
        .sort((a, b) => a.arrivalAt - b.arrivalAt || a.id.localeCompare(b.id))
        .forEach((a) => {
          a.arrivalAt = Math.max(
            a.arrivalAt,
            this.time + Math.floor(slot++ / 15) * 90,
          );
        });
      this.cause(
        "ARRIVALS_STAGGERED",
        "arrivals-staggered",
        "存在未到场人员且已提交分批方案",
        { futureAgents: slot, batchSize: 15, intervalSeconds: 90 },
        this.agents.filter((a) => a.state === "pending").map((a) => a.id),
        ["Outdoor"],
        [
          {
            entity: "arrival-plan",
            field: "staggered",
            before: false,
            after: true,
          },
        ],
        [],
        [],
      );
      this.log(
        "decision",
        "Phased arrivals activated",
        "Future arrivals released in groups of 15 every 90 seconds. Existing queues remain; verified weather-protected holding space is assumed.",
        "info",
      );
    }
    if (id === "reassign") {
      this.reassigned = true;
      const staff = this.agents.find(
        (a) => a.role === "staff" && a.station === "hall",
      )!;
      staff.station = "guide";
      staff.state = "rerouting";
      this.assignTarget(staff, this.stationPosition("guide"));
      this.cause(
        "STAFF_REASSIGNED",
        "entrance-staff-assigned",
        "存在可调配的主会场岗位且已提交入口引导方案",
        { staffId: staff.id },
        [staff.id],
        ["Main hall", "Check-in"],
        [
          {
            entity: staff.id,
            field: "station",
            before: "hall",
            after: "guide",
          },
        ],
        this.parents("DECISION_APPROVED"),
        ["HALL_COVERAGE_REDUCED"],
      );
      this.log(
        "staff",
        "Hall steward reassigned to entrance",
        `${staff.id} is travelling to the entrance. Hall coverage is reduced; check-in service speed is unchanged.`,
      );
    }
    this.refreshQueues();
    this.record();
    return check;
  }
  decisionPlan(): DecisionRecord[] {
    return [...this.decisions, ...this.pendingDecisions]
      .map((d) => ({ ...d }))
      .sort((a, b) => a.time - b.time);
  }
  scheduleDecision(record: DecisionRecord) {
    if (!record.approval) return;
    if (record.time <= this.time) this.executeDecision(record.id, record);
    else this.pendingDecisions.push({ ...record });
  }
  emergencyStop(detail = "Emergency reported") {
    if (this.halted) return;
    this.recordCommand({ kind: "emergency", detail });
    this.halted = true;
    this.cause(
      "EMERGENCY_STOP",
      "emergency-stop",
      "用户报告高风险情况，停止普通优化",
      { detail },
      [],
      ["Outdoor", "Check-in", "Main hall"],
      [{ entity: "world", field: "halted", before: false, after: true }],
      [],
      [],
    );
    this.log(
      "emergency",
      "Emergency · normal optimization stopped",
      `${detail}. Follow the onsite emergency plan and contact the qualified safety lead and emergency services.`,
      "critical",
    );
    this.record();
  }
  step(seconds = 1) {
    for (let tick = 0; tick < seconds; tick++) this.tick();
  }
  private tick() {
    if (this.halted || this.complete) return;
    this.time++;
    for (const event of this.schedule)
      if (event.time === this.time) this.fire(event.type);
    for (const decision of this.pendingDecisions.filter(
      (d) => d.time <= this.time,
    )) {
      this.executeDecision(decision.id, decision);
    }
    this.pendingDecisions = this.pendingDecisions.filter(
      (d) => d.time > this.time,
    );
    if (this.time === 45 && !this.reordered)
      this.executeDecision("reorder", {
        operator: "场景预置流程规则",
        approval: "scenario",
      });
    let changed = false;
    for (const a of this.agents)
      if (
        a.role === "attendee" &&
        a.state === "pending" &&
        a.arrivalAt <= this.time
      ) {
        this.enqueue(a);
        changed = true;
      }
    if (changed || this.time % 3 === 0) this.refreshQueues();
    this.moveAgents();
    for (const station of ["indoor", "outdoor", "extra"]) {
      if (
        (station === "outdoor" && this.rain) ||
        (station === "extra" && !this.extraLane)
      )
        continue;
      if (
        station === "extra" &&
        this.agents.some(
          (a) =>
            a.role === "staff" &&
            a.qualifiedForCheckIn &&
            a.station === "extra" &&
            equal(a.position, a.target),
        ) &&
        !this.causality.has("second-desk-opened")
      )
        this.cause(
          "SECOND_DESK_OPENED",
          "second-desk-opened",
          "备用台已启用且合格工作人员实际到岗",
          { serviceSeconds: this.config.serviceSeconds },
          [
            "extra",
            ...this.agents
              .filter((a) => a.station === "extra" && a.role === "staff")
              .map((a) => a.id),
          ],
          ["Check-in"],
          [
            {
              entity: "extra",
              field: "serviceReady",
              before: false,
              after: true,
            },
          ],
          ["second-desk-requested", "extra-staff-assigned"].map((key) =>
            this.causality.id(key)!,
          ),
          [],
        );
      const front = this.agents.find((a) => a.id === this.queues[station][0]);
      const staffed = this.agents.some(
        (a) =>
          a.role === "staff" &&
          a.qualifiedForCheckIn &&
          a.station === station &&
          equal(a.position, a.target),
      );
      if (
        front &&
        equal(
          front.position,
          station === "indoor"
            ? indoorDesk
            : station === "extra"
              ? extraDesk
              : outdoorDesk,
        ) &&
        staffed
      ) {
        front.queueEnteredAt ??= this.time;
        front.checkInStartTime ??= this.time;
        front.serviceTicks++;
        front.state = "service";
        this.service[station] = (this.service[station] ?? 0) + 1;
        if (this.service[station] >= this.config.serviceSeconds) {
          this.service[station] = 0;
          this.queues[station].shift();
          front.checkInFinishTime = this.time;
          front.wait = Math.max(
            0,
            this.time -
              (front.queueEnteredAt ?? this.time) +
              1 -
              front.serviceTicks,
          );
          front.checkedIn = true;
          front.state = "toHall";
          this.assignTarget(front, this.seatTargets[this.nextSeat++]);
          this.refreshQueues();
        }
      }
    }
    if (this.time % 10 === 0) this.resolveSeatCycles();
    for (const a of this.agents) {
      a.velocity = {
        x: a.position.x - a.previous.x,
        y: a.position.y - a.previous.y,
      };
      if (a.state === "queue") a.queueEnteredAt ??= this.time;
    }
    const m = this.metrics();
    this.maxQueue = Math.max(this.maxQueue, m.waiting);
    this.peakOccupancy = Math.max(
      this.peakOccupancy,
      m.zoneOccupancy["Check-in"] ?? 0,
    );
    if (
      !this.congestionSeen &&
      this.rain &&
      this.time >= 60 &&
      m.waiting >= 25 &&
      (m.zoneOccupancy["Check-in"] ?? 0) >= 12
    ) {
      this.congestionSeen = true;
      this.cause(
        "QUEUE_THRESHOLD_REACHED",
        "queue-threshold",
        "暴雨已发生，模拟时间不少于 60 秒，排队人数不少于 25 且签到区不少于 12 人",
        {
          queue: m.waiting,
          threshold: 25,
          occupancy: m.zoneOccupancy["Check-in"],
          time: this.time,
        },
        this.agents.filter((a) => a.state === "queue").map((a) => a.id),
        ["Check-in", "Outdoor"],
        [
          {
            entity: "check-in",
            field: "queueThresholdReached",
            before: false,
            after: true,
          },
        ],
        this.parents("ARRIVAL_REDIRECTED", "OUTDOOR_CHECKIN_CLOSED"),
        ["SECOND_DESK_REQUESTED"],
      );
      this.log(
        "congestion",
        "Indoor check-in congestion detected",
        `${m.waiting} waiting; ${m.zoneOccupancy["Check-in"]} attendees in the check-in zone. Program resequencing has not resolved this queue.`,
      );
    }
    const gate = this.agents.filter(
      (a) =>
        a.role === "attendee" &&
        a.state !== "pending" &&
        a.position.x >= 12 &&
        a.position.x <= 17 &&
        a.position.y >= 16 &&
        a.position.y <= 22,
    ).length;
    if (
      !this.bottleneckSeen &&
      gate >= (this.config.layout === "narrow" ? 5 : 10)
    ) {
      this.bottleneckSeen = true;
      this.cause(
        "ENTRANCE_BOTTLENECK",
        "entrance-bottleneck",
        "入口接近格的人数达到当前布局的模拟阈值",
        {
          people: gate,
          threshold: this.config.layout === "narrow" ? 5 : 10,
          widthMeters: this.config.layout === "narrow" ? 3 : 6,
        },
        this.agents
          .filter(
            (a) =>
              a.role === "attendee" &&
              a.state !== "pending" &&
              a.position.x >= 12 &&
              a.position.x <= 17 &&
              a.position.y >= 16 &&
              a.position.y <= 22,
          )
          .map((a) => a.id),
        ["Outdoor", "Check-in"],
        [
          {
            entity: "main-entry",
            field: "bottleneck",
            before: false,
            after: true,
          },
        ],
        [],
        [],
      );
      this.log(
        "bottleneck",
        "Entrance bottleneck detected",
        `${gate} attendees in entrance approach cells. Doorway width and lane occupancy constrain movement.`,
      );
    }
    if (
      this.reassigned &&
      !this.pressureSeen &&
      (m.zoneOccupancy["Main hall"] ?? 0) > 50
    ) {
      this.pressureSeen = true;
      this.cause(
        "HALL_COVERAGE_REDUCED",
        "hall-coverage-reduced",
        "已有入口调岗且主会场参与者人数超过 50 的模型阈值",
        { occupancy: m.zoneOccupancy["Main hall"], threshold: 50 },
        this.agents.filter((a) => a.station === "hall").map((a) => a.id),
        ["Main hall"],
        [
          {
            entity: "main-hall",
            field: "coverageReviewRequired",
            before: false,
            after: true,
          },
        ],
        [this.causality.id("entrance-staff-assigned")!],
        [],
      );
      this.log(
        "hall-pressure",
        "Reduced hall steward coverage",
        "Hall occupancy exceeds 50 with a reassigned steward. Coverage requires review; this is a model rule, not a certified capacity limit.",
      );
    }
    if (m.checkedIn === this.config.attendees && this.completionTime === null)
      this.completionTime = this.time;
    if (this.time % 10 === 0) this.record();
    if (
      this.agents
        .filter((a) => a.role === "attendee")
        .every((a) => a.state === "seated") &&
      this.time >= this.cateringReadyAt
    ) {
      this.complete = true;
      this.cause(
        "REHEARSAL_COMPLETED",
        "rehearsal-completed",
        "所有参与者已到达主会场且供餐可用",
        { checkedIn: m.checkedIn, attendees: this.config.attendees },
        [],
        ["Main hall"],
        [{ entity: "world", field: "complete", before: false, after: true }],
        [],
        [],
      );
      this.log(
        "decision",
        "Rehearsal complete",
        "All attendees have checked in and reached the main hall; catering availability reached.",
        "info",
      );
      this.record();
    }
    this.applyReplayDue();
  }
  private moveAgents() {
    const active = this.agents.filter((a) => a.state !== "pending");
    const occupied = new OccupancyIndex(active).occupied;
    const moved = new Set<string>();
    const ordered = [...active].sort(
      (a, b) =>
        (a.state === "toHall" ? -2 : a.state === "service" ? -1 : 0) -
          (b.state === "toHall" ? -2 : b.state === "service" ? -1 : 0) ||
        b.blocked - a.blocked ||
        a.id.localeCompare(b.id),
    );
    for (const a of ordered) {
      if (moved.has(a.id)) continue;
      a.previous = { ...a.position };
      if (a.state === "seated" || a.state === "service") continue;
      if (equal(a.position, a.target)) {
        if (a.state === "toHall") a.state = "seated";
        else if (a.role !== "attendee") a.state = "station";
        continue;
      }
      a.travel = Math.min(a.travel + a.speed, 2);
      if (a.travel < 1) continue;
      if (!a.route.length || a.blocked > 2) {
        const avoid = a.blocked > 2 ? new Set(occupied) : new Set<number>();
        avoid.delete(cellKey(a.position));
        a.route = this.planPath(a.position, a.target, avoid);
      }
      if (!a.route.length && a.blocked > 3)
        a.route = this.planPath(a.position, a.target);
      const next = a.route[0];
      if (next && occupied.has(cellKey(next)) && a.blocked > 3)
        yieldLocalSpace(this.agents, a, next, occupied, moved, (p) =>
          this.isTraversable(p),
        );
      if (
        !next ||
        !this.isTraversable(next) ||
        dist(a.position, next) !== 1 ||
        occupied.has(cellKey(next))
      ) {
        a.blocked++;
        a.state = a.state === "toHall" ? "toHall" : "rerouting";
        continue;
      }
      occupied.delete(cellKey(a.position));
      occupied.add(cellKey(next));
      a.direction =
        next.x > a.position.x
          ? "right"
          : next.x < a.position.x
            ? "left"
            : next.y > a.position.y
              ? "down"
              : "up";
      a.position = { ...next };
      moved.add(a.id);
      a.route.shift();
      a.travel -= 1;
      a.blocked = 0;
      a.zone = zoneAt(a.position);
      if (equal(a.position, a.target))
        a.state = a.checkedIn
          ? "seated"
          : a.role !== "attendee"
            ? "station"
            : "queue";
      else
        a.state = a.checkedIn
          ? "toHall"
          : a.role !== "attendee"
            ? "rerouting"
            : "walking";
    }
    for (const a of active)
      if (
        a.role !== "attendee" &&
        ((["indoor", "extra", "outdoor"].includes(a.station) &&
          this.queues[a.station]?.length > 0 &&
          !(a.station === "outdoor" && this.rain)) ||
          (["hall", "guide", "security", "control"].includes(a.station) &&
            active.some((p) => p.role === "attendee" && p.state !== "seated")))
      )
        a.busySeconds++;
  }
  /** Equivalent hall destinations may be exchanged when a cycle is already standing on valid seats. No coordinates change. */
  private resolveSeatCycles() {
    const walking = this.agents.filter(
      (a) => a.checkedIn && a.state === "toHall",
    );
    const current = new Map(walking.map((a) => [cellKey(a.position), a]));
    for (const start of walking) {
      const chain: Agent[] = [],
        seen = new Set<string>();
      let a: Agent | undefined = start;
      while (a && !seen.has(a.id) && a.state === "toHall") {
        seen.add(a.id);
        chain.push(a);
        a = current.get(cellKey(a.target));
      }
      if (a?.id === start.id && chain.length > 1)
        for (const person of chain) {
          person.target = { ...person.position };
          person.route = [];
          person.state = "seated";
          person.blocked = 0;
        }
    }
  }
  metrics(observationTime = this.time): Metrics {
    const people = this.agents.filter((a) => a.role === "attendee"),
      arrived = people.filter((a) => a.state !== "pending"),
      checked = people.filter((a) => a.checkedIn),
      waiting = arrived.filter((a) => !a.checkedIn),
      staff = this.agents.filter((a) => a.role !== "attendee");
    const zoneOccupancy: Record<string, number> = {
      Outdoor: 0,
      "Check-in": 0,
      "Main hall": 0,
      Catering: 0,
    };
    arrived.forEach((a) => zoneOccupancy[zoneAt(a.position)]++);
    const queued = people.filter((a) => a.state === "queue");
    const zoneModels = this.zoneModels;
    const active = this.agents.filter((a) => a.state !== "pending");
    const zonePopulation = Object.fromEntries(
      zoneModels.map((z) => [
        z.id,
        active.filter((a) => zoneAt(a.position) === z.id).length,
      ]),
    );
    const zoneAreaSquareMeters = Object.fromEntries(
      zoneModels.map((z) => [z.id, z.areaSquareMeters]),
    );
    const zoneDensity = Object.fromEntries(
      zoneModels.map((z) => [
        z.id,
        z.areaSquareMeters
          ? (zonePopulation[z.id] ?? 0) / z.areaSquareMeters
          : null,
      ]),
    );
    const zoneOccupancyRate = Object.fromEntries(
      zoneModels.map((z) => [
        z.id,
        z.cells.length
          ? (new Set(
              active
                .filter((a) => zoneAt(a.position) === z.id)
                .map((a) => cellKey(a.position)),
            ).size /
              z.cells.length) *
            100
          : null,
      ]),
    );
    const staffAssignments = Object.fromEntries(
      [...new Set(staff.map((a) => a.station))].map((station) => [
        station,
        staff.filter((a) => a.station === station).map((a) => a.id),
      ]),
    );
    const actualCompletion = this.completionTime ?? this.time;
    const checkinDelay =
      waiting.length || checked.length === people.length
        ? Math.max(0, actualCompletion - 600)
        : 0;
    const cateringDelay = Math.max(
      0,
      this.cateringReadyAt - 600 - (this.reordered ? 1800 : 0),
    );
    return {
      total: people.length,
      checkedIn: checked.length,
      waiting: queued.length,
      awaitingCheckIn: waiting.length,
      movingToQueue: waiting.filter(
        (a) => a.state === "walking" || a.state === "rerouting",
      ).length,
      inService: waiting.filter((a) => a.state === "service").length,
      zonePopulation,
      zoneAreaSquareMeters,
      zoneDensity,
      zoneOccupancyRate,
      staffAssignments,
      averageWait: checked.length
        ? checked.reduce((sum, a) => sum + a.wait, 0) / checked.length
        : null,
      maxQueue: Math.max(this.maxQueue, queued.length),
      peakOccupancy: Math.max(this.peakOccupancy, zoneOccupancy["Check-in"]),
      zoneOccupancy,
      staffAvailable: staff.filter(
        (a) => a.station === "spare" || (a.station === "outdoor" && this.rain),
      ).length,
      staffWorkload: observationTime
        ? (staff.reduce((n, a) => n + a.busySeconds, 0) /
            (staff.length * Math.max(this.time, observationTime))) *
          100
        : 0,
      scheduleDelay: Math.max(checkinDelay, cateringDelay),
      completionTime: this.completionTime,
      arrived: arrived.length,
      density: zoneDensity["Check-in"] ?? 0,
    };
  }
  private record() {
    const m = this.metrics();
    const sample = {
      time: this.time,
      queue: m.waiting,
      checkedIn: m.checkedIn,
      occupancy: m.zoneOccupancy["Check-in"],
    };
    if (this.history.at(-1)?.time === this.time)
      this.history[this.history.length - 1] = sample;
    else this.history.push(sample);
  }
  isTraversable(p: Point) {
    return traversable(
      p,
      this.config.layout,
      new Set(this.dynamicObstacles.map(cellKey)),
    );
  }
  private planPath(
    start: Point,
    goal: Point,
    avoid: ReadonlySet<number> = new Set(),
  ) {
    return findPath(
      start,
      goal,
      avoid,
      this.config.layout,
      new Set(this.dynamicObstacles.map(cellKey)),
    );
  }
  setDynamicObstacles(points: Point[]) {
    if (
      points.some(
        (p) =>
          !Number.isInteger(p.x) ||
          !Number.isInteger(p.y) ||
          !walkable(p) ||
          this.agents.some(
            (a) => a.state !== "pending" && equal(a.position, p),
          ),
      )
    )
      throw new Error("动态障碍必须位于空闲可通行格。");
    this.recordCommand({ kind: "obstacles", points });
    this.dynamicObstacles = structuredClone(points);
    this.updateZones();
    for (const a of this.agents)
      if (a.route.some((p) => !this.isTraversable(p))) {
        a.route = this.planPath(a.position, a.target);
        if (
          a.state !== "pending" &&
          a.state !== "service" &&
          a.state !== "seated"
        )
          a.state = "rerouting";
      }
  }
  private updateZones() {
    const keys = new Set(this.dynamicObstacles.map(cellKey));
    this.zoneModels = worldZones(this.config.layout).map((z) => {
      const cells = z.cells.filter((p) => !keys.has(cellKey(p)));
      return { ...z, cells, areaSquareMeters: cells.length };
    });
  }
  stationStates(): ServiceStation[] {
    return (Object.keys(STATION_POINTS) as ServiceStation["id"][]).map((id) => {
      const workers = this.agents.filter(
        (a) => a.role === "staff" && a.station === id,
      );
      return {
        id,
        position: { ...STATION_POINTS[id] },
        staffPosition: this.stationPosition(id),
        enabled:
          id === "indoor" || (id === "outdoor" ? !this.rain : this.extraLane),
        ready: workers.some(
          (a) => a.qualifiedForCheckIn && equal(a.position, a.target),
        ),
        equipmentAvailable:
          id !== "extra" ||
          (this.config.desks >= 2 && this.config.reserveEquipmentAvailable),
        serviceSeconds: this.config.serviceSeconds,
        queue: [...this.queues[id]],
        servingAgent:
          this.agents.find((a) => a.station === id && a.state === "service")
            ?.id ?? null,
        progress: this.service[id] ?? 0,
      };
    });
  }
  worldState(): WorldState {
    const stations = this.stationStates();
    const obstacles: Point[] = [];
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 48; x++)
        if (!this.isTraversable({ x, y })) obstacles.push({ x, y });
    return structuredClone({
      simulationTime: this.time,
      tick: this.time,
      randomSeed: this.config.seed,
      agents: this.agents.map((a) => ({
        id: a.id,
        role: a.role,
        position: a.position,
        destination: a.target,
        velocity: a.velocity,
        currentState: a.state,
        currentRoute: a.route,
        currentZone: a.zone,
        arrivalTime: a.arrivalAt,
        checkInStartTime: a.checkInStartTime,
        checkInFinishTime: a.checkInFinishTime,
      })),
      zones: this.zoneModels,
      entrances: [
        {
          id: "main-entry",
          cells: Array.from(
            { length: this.config.layout === "narrow" ? 3 : 6 },
            (_, i) => ({
              x: 15,
              y: (this.config.layout === "narrow" ? 18 : 16) + i,
            }),
          ),
          widthMeters: this.config.layout === "narrow" ? 3 : 6,
        },
      ],
      exits: [
        { id: "emergency-exit", position: { x: 46, y: 28 }, reserved: true },
      ],
      obstacles,
      serviceStations: stations,
      staffAssignments: this.agents
        .filter((a) => a.role !== "attendee")
        .map((a) => ({
          agentId: a.id,
          station: a.station,
          position: a.position,
          destination: a.target,
          qualified: a.qualifiedForCheckIn,
        })),
      eventQueue: this.schedule.filter((e) => e.time > this.time),
      activeEvents: this.causality.snapshot(),
      metrics: this.metrics(),
      scenarioConfig: this.config,
    });
  }
  exportCheckpoint(includeOrigin = true): EngineCheckpoint {
    return structuredClone({
      version: 2,
      modelSchema: 1,
      world: this.worldState(),
      frame: this.snapshot(),
      runtime: {
        origin: includeOrigin ? this.origin : undefined,
        commandLog: this.commandLog,
        replayQueue: this.replayQueue,
        schedule: this.schedule,
        queues: this.queues,
        service: this.service,
        seatTargets: this.seatTargets,
        spent: this.spent,
        nextSeat: this.nextSeat,
        pendingDecisions: this.pendingDecisions,
        congestionSeen: this.congestionSeen,
        bottleneckSeen: this.bottleneckSeen,
        pressureSeen: this.pressureSeen,
        dynamicObstacles: this.dynamicObstacles,
      },
    });
  }
  static fromCheckpoint(input: EngineCheckpoint) {
    validateCheckpoint(input);
    const c = structuredClone(input),
      e = new SimulationEngine(c.world.scenarioConfig, []),
      s = c.frame;
    e.causality = new EventCausalityEngine(s.causalEvents);
    e.decisionActions = s.decisionActions;
    e.time = s.time;
    e.agents = s.agents;
    e.events = s.events;
    e.history = s.history;
    e.decisions = s.decisions;
    e.rain = s.rain;
    e.cateringReadyAt = s.cateringReadyAt;
    e.reordered = s.reordered;
    e.extraLane = s.extraLane;
    e.staggered = s.staggered;
    e.reassigned = s.reassigned;
    e.halted = s.halted;
    e.complete = s.complete;
    e.schedule = c.runtime.schedule;
    e.maxQueue = s.metrics.maxQueue;
    e.peakOccupancy = s.metrics.peakOccupancy;
    e.completionTime = s.metrics.completionTime;
    const r = c.runtime;
    e.queues = r.queues;
    e.service = r.service;
    e.seatTargets = r.seatTargets;
    e.spent = r.spent;
    e.nextSeat = r.nextSeat;
    e.pendingDecisions = r.pendingDecisions;
    e.congestionSeen = r.congestionSeen;
    e.bottleneckSeen = r.bottleneckSeen;
    e.pressureSeen = r.pressureSeen;
    e.dynamicObstacles = r.dynamicObstacles;
    // The origin must never share agents, queues, service counters or commands
    // with the mutable restored engine, including when the input IS the origin.
    e.origin = structuredClone(r.origin ?? c);
    e.commandLog = r.commandLog;
    e.replayQueue = r.replayQueue;
    e.updateZones();
    return e;
  }
  causalEventCount() {
    return this.causality.count();
  }
  initialCheckpoint() {
    return structuredClone(this.origin ?? this.exportCheckpoint(false));
  }
  commands() {
    return structuredClone(
      [...this.commandLog, ...this.replayQueue].sort(
        (a, b) => a.at - b.at || a.sequence - b.sequence,
      ),
    );
  }
  private recordCommand(
    command:
      | Omit<Extract<WorldCommand, { kind: "event" }>, "sequence" | "at">
      | Omit<Extract<WorldCommand, { kind: "request" }>, "sequence" | "at">
      | Omit<Extract<WorldCommand, { kind: "confirm" }>, "sequence" | "at">
      | Omit<Extract<WorldCommand, { kind: "cancel" }>, "sequence" | "at">
      | Omit<Extract<WorldCommand, { kind: "obstacles" }>, "sequence" | "at">
      | Omit<Extract<WorldCommand, { kind: "emergency" }>, "sequence" | "at">,
  ) {
    if (this.replaying) return;
    this.commandLog.push({
      ...structuredClone(command),
      at: this.time,
      sequence:
        Math.max(
          0,
          ...[...this.commandLog, ...this.replayQueue].map((c) => c.sequence),
        ) + 1,
    } as WorldCommand);
  }
  private replayCommand(command: WorldCommand) {
    this.replaying = true;
    try {
      switch (command.kind) {
        case "event":
          this.trigger(command.event);
          break;
        case "request":
          this.requestAction(command.decision, command.narrative);
          this.decisionActions[this.decisionActions.length - 1].actionId =
            command.actionId;
          break;
        case "confirm":
          this.confirmAction(
            command.actionId,
            command.operator,
            command.approved,
            command.context,
          );
          break;
        case "cancel":
          this.cancelAction(command.actionId);
          break;
        case "obstacles":
          this.setDynamicObstacles(command.points);
          break;
        case "emergency":
          this.emergencyStop(command.detail);
          break;
      }
    } finally {
      this.replaying = false;
      this.commandLog.push(structuredClone(command));
    }
  }
  private applyReplayDue() {
    const due = this.replayQueue.filter((c) => c.at <= this.time);
    this.replayQueue = this.replayQueue.filter((c) => c.at > this.time);
    due.forEach((c) => this.replayCommand(c));
  }
  static replay(
    initial: EngineCheckpoint,
    commands: WorldCommand[],
    time: number,
  ) {
    const engine = SimulationEngine.fromCheckpoint(initial);
    engine.replayQueue = structuredClone(commands)
      .filter(
        (c) => !engine.commandLog.some((old) => old.sequence === c.sequence),
      )
      .sort((a, b) => a.at - b.at || a.sequence - b.sequence);
    engine.applyReplayDue();
    engine.step(Math.max(0, Math.floor(time) - engine.time));
    return engine;
  }
  rewind(time: number) {
    return SimulationEngine.replay(
      this.initialCheckpoint(),
      this.commands(),
      time,
    );
  }
  private parents(...types: CausalEventType[]) {
    return [
      ...new Set(
        types
          .map((t) => this.causality.latest(t))
          .filter((id): id is string => !!id),
      ),
    ];
  }
  private cause(
    eventType: CausalEventType,
    eventKey: string,
    rule: string,
    observed: CausalEvent["triggerCondition"]["observed"],
    affectedEntities: string[],
    affectedZones: string[],
    stateChanges: CausalEvent["stateChanges"],
    causedBy: string[],
    nextPossibleEvents: CausalEventType[],
  ) {
    return this.causality.emit({
      eventType,
      eventKey,
      occurredAt: this.time,
      triggerCondition: { rule, observed },
      affectedEntities,
      affectedZones,
      stateChanges,
      causedBy,
      nextPossibleEvents,
    });
  }
  snapshot(observedAt?: number): Snapshot {
    return {
      time: this.time,
      observedAt,
      dynamicObstacles: structuredClone(this.dynamicObstacles),
      serviceStations: this.stationStates(),
      causalEvents: this.causality.snapshot(),
      decisionActions: structuredClone(this.decisionActions),
      agents: structuredClone(this.agents),
      events: structuredClone(this.events),
      metrics: this.metrics(observedAt),
      history: structuredClone(this.history),
      rain: this.rain,
      cateringReadyAt: this.cateringReadyAt,
      reordered: this.reordered,
      extraLane: this.extraLane,
      staggered: this.staggered,
      reassigned: this.reassigned,
      halted: this.halted,
      complete: this.complete,
      decisions: structuredClone(this.decisions),
    };
  }
}
