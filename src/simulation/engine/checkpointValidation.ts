import { simText } from "../../i18n/simulation";
import { z } from "zod";
import { ConfigSchema, type Agent } from "../../types/simulation";
import type { EngineCheckpoint } from "../../types/world";
const n = z.number().finite().min(0),
  time = n.int().max(86400),
  point = z
    .object({
      x: z.number().int().min(0).max(47),
      y: z.number().int().min(0).max(31),
    })
    .strict();
const record = z.object({
  id: z.enum(["add-lane", "stagger", "reassign", "reorder"]),
  time,
  operator: z.string().optional(),
  actionId: z.string().optional(),
  approval: z
    .enum(["human", "scenario", "legacy", "counterfactual"])
    .optional(),
});
const narrative = z.object({
  reasoning: z.string().optional(),
  assumptions: z.array(z.string()).optional(),
  risks: z.array(z.string()).optional(),
  evidenceReferences: z.array(z.string()).optional(),
});
const commandBase = { sequence: n.int(), at: time };
const command = z.discriminatedUnion("kind", [
  z.object({
    ...commandBase,
    kind: z.literal("event"),
    event: z.enum(["rain", "catering"]),
  }),
  z.object({
    ...commandBase,
    kind: z.literal("request"),
    decision: record.shape.id,
    actionId: z.string(),
    narrative,
  }),
  z.object({
    ...commandBase,
    kind: z.literal("confirm"),
    actionId: z.string(),
    operator: z.string(),
    approved: z.boolean(),
    context: z.enum(["human", "counterfactual"]),
  }),
  z.object({ ...commandBase, kind: z.literal("cancel"), actionId: z.string() }),
  z.object({
    ...commandBase,
    kind: z.literal("obstacles"),
    points: z.array(point).max(1400),
  }),
  z.object({
    ...commandBase,
    kind: z.literal("emergency"),
    detail: z.string(),
  }),
]);
const agent = z.object({
  id: z.string(),
  role: z.enum(["attendee", "staff", "security", "manager"]),
  position: point,
  previous: point,
  target: point,
  velocity: z.object({
    x: z.number().min(-1).max(1),
    y: z.number().min(-1).max(1),
  }),
  speed: n,
  state: z.enum([
    "pending",
    "walking",
    "queue",
    "service",
    "toHall",
    "seated",
    "station",
    "rerouting",
  ]),
  route: z.array(point).max(1536),
  zone: z.string(),
  direction: z.enum(["down", "left", "right", "up"]),
  arrivalAt: n,
  arrivedAt: n.nullable(),
  queueEnteredAt: n.nullable(),
  checkInStartTime: n.nullable(),
  checkInFinishTime: n.nullable(),
  serviceTicks: n.int(),
  qualifiedForCheckIn: z.boolean(),
  queueAt: n.nullable(),
  checkedIn: z.boolean(),
  wait: n,
  station: z.string(),
  travel: n,
  blocked: n,
  busySeconds: n,
});
const event = z.object({
  eventId: z.string(),
  eventKey: z.string(),
  eventType: z.enum(
    Object.keys(simText.eventTypes) as [
      keyof typeof simText.eventTypes,
      ...(keyof typeof simText.eventTypes)[],
    ],
  ),
  occurredAt: time,
  triggerCondition: z.object({
    rule: z.string(),
    observed: z.record(
      z.string(),
      z.union([
        z.string(),
        z.number(),
        z.boolean(),
        z.null(),
        z.array(z.string()),
      ]),
    ),
  }),
  affectedEntities: z.array(z.string()),
  affectedZones: z.array(z.string()),
  stateChanges: z.array(
    z.object({
      entity: z.string(),
      field: z.string(),
      before: z.unknown(),
      after: z.unknown(),
    }),
  ),
  causedBy: z.array(z.string()),
  nextPossibleEvents: z.array(z.string()),
});
const envelope = z
  .object({
    version: z.literal(2),
    modelSchema: z.literal(1),
    world: z
      .object({
        scenarioConfig: ConfigSchema,
        simulationTime: time,
        tick: time,
        randomSeed: n,
        agents: z.array(z.unknown()),
        zones: z.array(z.unknown()),
        entrances: z.array(z.unknown()),
        exits: z.array(z.unknown()),
        obstacles: z.array(point),
        serviceStations: z.array(z.unknown()),
        staffAssignments: z.array(z.unknown()),
        eventQueue: z.array(z.unknown()),
        activeEvents: z.array(event),
        metrics: z.unknown(),
      })
      .passthrough(),
    frame: z
      .object({
        time,
        agents: z.array(agent).min(26).max(220),
        causalEvents: z.array(event),
        decisionActions: z.array(
          z
            .object({
              actionId: z.string(),
              actionType: record.shape.id,
              description: z.string(),
              requiresApproval: z.literal(true),
              status: z.enum([
                "awaiting-approval",
                "applied",
                "rejected",
                "cancelled",
              ]),
            })
            .passthrough(),
        ),
        events: z.array(
          z.object({
            id: z.string(),
            time,
            type: z.string(),
            title: z.string(),
            detail: z.string(),
            severity: z.enum(["info", "warning", "critical"]),
          }),
        ),
        history: z.array(
          z.object({ time, queue: n, checkedIn: n, occupancy: n }),
        ),
        decisions: z.array(record),
        metrics: z
          .object({
            maxQueue: n,
            peakOccupancy: n,
            completionTime: n.nullable(),
          })
          .passthrough(),
        rain: z.boolean(),
        cateringReadyAt: n,
        reordered: z.boolean(),
        extraLane: z.boolean(),
        staggered: z.boolean(),
        reassigned: z.boolean(),
        halted: z.boolean(),
        complete: z.boolean(),
      })
      .passthrough(),
    runtime: z
      .object({
        origin: z.unknown().optional(),
        commandLog: z.array(command).max(10000),
        replayQueue: z.array(command).max(10000),
        schedule: z
          .array(z.object({ type: z.enum(["rain", "catering"]), time }))
          .max(2),
        queues: z
          .object({
            indoor: z.array(z.string()),
            outdoor: z.array(z.string()),
            extra: z.array(z.string()),
          })
          .strict(),
        service: z.record(z.string(), n),
        seatTargets: z.array(point),
        spent: n,
        nextSeat: n.int(),
        pendingDecisions: z.array(record),
        congestionSeen: z.boolean(),
        bottleneckSeen: z.boolean(),
        pressureSeen: z.boolean(),
        dynamicObstacles: z.array(point).max(1400),
      })
      .strict(),
  })
  .strict();
export function validateCheckpoint(
  value: unknown,
  depth = 0,
): asserts value is EngineCheckpoint {
  const parsed = envelope.safeParse(value);
  if (!parsed.success)
    throw new Error(
      "世界快照结构不完整或版本不兼容，请使用保留的旧演练记录恢复。",
    );
  const c = parsed.data;
  if (c.frame.time > 0 && c.runtime.origin === undefined)
    throw new Error("缺少原始世界快照，请从保留的操作记录恢复。");
  const agents = c.frame.agents as Agent[],
    ids = new Set(agents.map((a) => a.id));
  if (
    ids.size !== agents.length ||
    agents.length !==
      c.world.scenarioConfig.attendees + c.world.scenarioConfig.staff ||
    c.world.simulationTime !== c.frame.time ||
    c.world.tick !== c.frame.time ||
    c.world.randomSeed !== c.world.scenarioConfig.seed
  )
    throw new Error("世界快照的人员、时钟或种子不一致。");
  const queue = Object.values(c.runtime.queues).flat();
  if (
    agents.some((a) =>
      [
        a.arrivedAt,
        a.queueEnteredAt,
        a.checkInStartTime,
        a.checkInFinishTime,
      ].some((t) => t !== null && t > c.frame.time),
    ) ||
    c.frame.decisions.some((d) => d.time > c.frame.time) ||
    c.frame.events.some((e) => e.time > c.frame.time) ||
    c.frame.history.some((sample) => sample.time > c.frame.time)
  )
    throw new Error("世界快照包含晚于自身时刻的人员或操作记录。");
  if (
    new Set(queue).size !== queue.length ||
    queue.some(
      (id) =>
        !agents.some(
          (a) => a.id === id && a.role === "attendee" && !a.checkedIn,
        ),
    )
  )
    throw new Error("世界快照队列不一致。");
  const eventIds = new Set(c.frame.causalEvents.map((e) => e.eventId));
  if (
    eventIds.size !== c.frame.causalEvents.length ||
    new Set(c.frame.causalEvents.map((e) => e.eventKey)).size !==
      c.frame.causalEvents.length ||
    c.frame.causalEvents.some((e, index) =>
      e.causedBy.some((id) => {
        const parentIndex = c.frame.causalEvents.findIndex(
          (p) => p.eventId === id,
        );
        return (
          parentIndex < 0 ||
          parentIndex >= index ||
          c.frame.causalEvents[parentIndex].occurredAt > e.occurredAt
        );
      }),
    )
  )
    throw new Error("世界快照的事件关系不完整。");
  if (c.runtime.origin !== undefined) {
    if (depth >= 1) throw new Error("世界快照嵌套过深。");
    validateCheckpoint(c.runtime.origin, depth + 1);
  }
}
