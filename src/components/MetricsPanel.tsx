import { useState } from "react";
import type { Metrics } from "../types/simulation";
import { zh, minutesZh } from "../i18n/zh";
import { AnimatedNumber, Dialog, DataList } from "./ui";
export function MetricsPanel({
  metrics: m,
  compact = false,
}: {
  metrics: Metrics;
  compact?: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const items = [
    { label: zh.ui.total, value: m.total, unit: zh.ui.person },
    { label: zh.ui.checkedIn, value: m.checkedIn, unit: zh.ui.person },
    { label: zh.ui.waiting, value: m.waiting, unit: zh.ui.person },
    {
      label: zh.ui.averageWait,
      value: m.averageWait === null ? null : m.averageWait / 60,
      unit: zh.ui.minute,
      digits: 1,
    },
    { label: zh.ui.maxQueue, value: m.maxQueue, unit: zh.ui.person },
    {
      label: zh.ui.occupancy,
      value: m.zoneOccupancy["Check-in"],
      unit: zh.ui.person,
    },
    {
      label: zh.ui.staffAvailable,
      value: m.staffAvailable,
      unit: zh.ui.person,
    },
    {
      label: zh.ui.delay,
      value: m.scheduleDelay / 60,
      unit: zh.ui.minute,
      digits: 1,
    },
  ];
  return (
    <>
      <div className={`metrics-grid ${compact ? "compact" : ""}`}>
        {(compact ? items.slice(0, 4) : items).map((i) => (
          <button
            key={i.label}
            className="metric"
            onClick={() => setSelected(i.label)}
            aria-label={`${zh.ui.details}：${i.label}`}
          >
            <span>{i.label}</span>
            <strong>
              {i.value === null ? (
                zh.ui.unknown
              ) : (
                <AnimatedNumber value={i.value} digits={i.digits} />
              )}
              {i.value !== null && <small>{i.unit}</small>}
            </strong>
            <span className="metric-link">{zh.ui.details}</span>
          </button>
        ))}
      </div>
      {selected && (
        <Dialog
          title={`${zh.ui.metricDetail} · ${selected}`}
          onClose={() => setSelected(null)}
        >
          <p className="muted">{zh.ui.metricSource}</p>
          <DataList
            values={[
              ...items.map(
                (i) =>
                  [
                    i.label,
                    i.value === null
                      ? zh.ui.unknown
                      : `${i.value.toFixed(i.digits ?? 0)} ${i.unit}`,
                  ] as [string, string],
              ),
              [
                zh.ui.completion,
                m.completionTime === null
                  ? zh.ui.notCompleted
                  : minutesZh(m.completionTime),
              ],
              [zh.ui.staffWorkload, `${m.staffWorkload.toFixed(1)}%`],
            ]}
          />
          <h3>{zh.ui.zoneDistribution}</h3>
          <DataList
            values={Object.entries(m.zoneOccupancy).map(([zone, count]) => [
              zh.canvas.zones[zone as keyof typeof zh.canvas.zones] ??
                zh.ui.zone,
              `${count} ${zh.ui.person}`,
            ])}
          />
          <p className="notice">{zh.ui.metricDefinitions}</p>
        </Dialog>
      )}
    </>
  );
}
