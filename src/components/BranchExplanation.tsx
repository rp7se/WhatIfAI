import type { ComparisonResult } from "../simulation/engine/comparison";
import { simText } from "../i18n/simulation";
import { clock } from "../utils/format";
export function BranchExplanation({ result: r }: { result: ComparisonResult }) {
  const labels = {
    improved: "数值改善",
    unchanged: "没有变化",
    worsened: "数值恶化",
    unknown: "数据不足",
    changed: "发生变化（不直接评判优劣）",
  };
  return (
    <section className="branch-explanation">
      <h3>差异来源与实际日志</h3>
      <p className="muted small">
        共同初始快照：{r.initialSnapshotId}；观测区间{" "}
        {clock(r.observationWindow.from)}—{clock(r.observationWindow.until)}
        。已完成的分支保持终态，两个画面使用相同观测时刻。数值改善不代表现实安全结论。
      </p>
      <div className="difference-summary">
        {Object.entries(labels).map(([key, label]) => {
          const items = r.analysis.metrics.filter((m) => m.assessment === key);
          return items.length ? (
            <div key={key}>
              <strong>{label}</strong>
              <span>{items.map((m) => m.label).join("、")}</span>
            </div>
          ) : null;
        })}
      </div>
      <ol className="trace-explanations">
        {r.analysis.trace.map((item, index) => (
          <li key={index}>
            <p>{item.text}</p>
            {item.eventIds.length > 0 && (
              <details>
                <summary>查看对应模拟日志</summary>
                <ul>
                  {(["before", "after"] as const)
                    .filter(
                      (branch) =>
                        item.branch === "both" || item.branch === branch,
                    )
                    .flatMap((branch) =>
                      (branch === "before" ? r.before : r.after).causalEvents
                        .filter((e) => item.eventIds.includes(e.eventId))
                        .map((e) => (
                          <li key={`${branch}-${e.eventId}`}>
                            {branch === "before" ? "原始方案" : "干预方案"} ·{" "}
                            {clock(e.occurredAt)} ·{" "}
                            {simText.eventTypes[e.eventType]}：
                            {e.triggerCondition.rule}
                          </li>
                        )),
                    )}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ol>
      <h4>干预组新增事件</h4>
      {r.analysis.newEvents.length ? (
        <ul>
          {r.analysis.newEvents.map((e) => (
            <li key={e.eventId}>
              {clock(e.occurredAt)} · {simText.eventTypes[e.eventType]} ·{" "}
              {e.affectedEntities.length} 个受影响对象
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">同一观测窗口内没有新增事件。</p>
      )}
    </section>
  );
}
