import type { Snapshot, Metrics } from "../../types/simulation";
import type { CausalEvent } from "../../types/causality";
import { zh } from "../../i18n/zh";
export type MetricDifference = {
  key: string;
  label: string;
  before: number | null;
  after: number | null;
  delta: number | null;
  assessment: "improved" | "unchanged" | "worsened" | "unknown" | "changed";
};
export type TraceExplanation = {
  text: string;
  branch: "before" | "after" | "both";
  eventIds: string[];
};
export type BranchAnalysis = {
  metrics: MetricDifference[];
  trace: TraceExplanation[];
  newEvents: CausalEvent[];
};
export function explainBranches(
  before: Snapshot,
  after: Snapshot,
): BranchAnalysis {
  const keys: [keyof Metrics, string][] = [
    ["averageWait", zh.ui.averageWait],
    ["maxQueue", zh.ui.maxQueue],
    ["peakOccupancy", zh.ui.peakOccupancy],
    ["completionTime", zh.ui.completion],
    ["staffWorkload", zh.ui.staffWorkload],
    ["scheduleDelay", zh.ui.delay],
  ];
  const metrics = keys.map(([key, label]): MetricDifference => {
    const a = before.metrics[key] as number | null,
      b = after.metrics[key] as number | null,
      delta = a === null || b === null ? null : b - a;
    return {
      key,
      label,
      before: a,
      after: b,
      delta,
      assessment:
        delta === null
          ? "unknown"
          : Math.abs(delta) < 1e-9
            ? "unchanged"
            : key === "staffWorkload"
              ? "changed"
              : delta < 0
                ? "improved"
                : "worsened",
    };
  });
  const b = before.causalEvents,
    a = after.causalEvents,
    trace: TraceExplanation[] = [];
  const opened = a.find((e) => e.eventType === "SECOND_DESK_OPENED");
  if (opened)
    trace.push({
      text: `备用台于第 ${opened.occurredAt} 秒具备实际服务条件：日志记录工作人员到岗，单人服务耗时仍为 ${opened.triggerCondition.observed.serviceSeconds} 秒。`,
      branch: "after",
      eventIds: [opened.eventId],
    });
  const redirect = a.find((e) => e.eventKey === "desk-redirect");
  if (redirect)
    trace.push({
      text: `备用台启用时，${redirect.affectedEntities.length} 名未完成服务的参与者被重新分配至备用队列；这是日志中的实际受影响人数。`,
      branch: "after",
      eventIds: [redirect.eventId],
    });
  const bottleneckBefore = b.find((e) => e.eventType === "ENTRANCE_BOTTLENECK"),
    bottleneckAfter = a.find((e) => e.eventType === "ENTRANCE_BOTTLENECK");
  if (bottleneckBefore && bottleneckAfter)
    trace.push({
      text: `两组均触发入口瓶颈：原始组第 ${bottleneckBefore.occurredAt} 秒，干预组第 ${bottleneckAfter.occurredAt} 秒。签到台变化没有消除该次入口事件；这不代表对整个时间窗的入口压力作出安全判定。`,
      branch: "both",
      eventIds: [bottleneckBefore.eventId, bottleneckAfter.eventId],
    });
  for (const e of a.filter(
    (e) =>
      e.eventType === "STAFF_REASSIGNED" ||
      e.eventType === "ARRIVALS_STAGGERED" ||
      e.eventType === "HALL_COVERAGE_REDUCED",
  ))
    trace.push({
      text:
        e.eventType === "STAFF_REASSIGNED"
          ? `第 ${e.occurredAt} 秒记录岗位调整：${e.stateChanges.map((c) => `${c.entity} 从 ${stationName(String(c.before))} 转至 ${stationName(String(c.after))}`).join("；")}。`
          : e.eventType === "ARRIVALS_STAGGERED"
            ? `分批规则只调整了 ${e.affectedEntities.length} 名尚未到场人员；已有人员继续沿原队列处理。`
            : `第 ${e.occurredAt} 秒主会场人数超过模型阈值 ${e.triggerCondition.observed.threshold}，调岗后的覆盖需要复核。`,
      branch: "after",
      eventIds: [e.eventId],
    });
  if (!trace.length)
    trace.push({
      text: "当前日志没有足够的干预状态变化记录，不能据数字差异编造原因。",
      branch: "both",
      eventIds: [],
    });
  return {
    metrics,
    trace,
    newEvents: a.filter((e) => !b.some((old) => old.eventKey === e.eventKey)),
  };
}
function stationName(id: string) {
  return (
    (
      {
        indoor: "室内签到岗位",
        outdoor: "室外签到岗位",
        extra: "备用签到岗位",
        hall: "主会场岗位",
        guide: "入口引导岗位",
        spare: "备用岗位",
      } as Record<string, string>
    )[id] ?? "相关岗位"
  );
}
