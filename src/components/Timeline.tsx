import { useState } from "react";
import type { SimEvent } from "../types/simulation";
import { eventView } from "../i18n/domain";
import { zh } from "../i18n/zh";
import { clock } from "../utils/format";
import { Dialog, EmptyState, Status } from "./ui";
export function Timeline({
  events,
  limit,
}: {
  events: SimEvent[];
  limit?: number;
}) {
  const [selected, setSelected] = useState<SimEvent | null>(null);
  return (
    <>
      {events.length ? (
        <ol className="event-list">
          {[...events]
            .reverse()
            .slice(0, limit)
            .map((e) => {
              const v = eventView(e);
              return (
                <li key={e.id}>
                  <button className="event-row" onClick={() => setSelected(e)}>
                    <time>{clock(e.time)}</time>
                    <span className={`event-dot ${e.severity}`} />
                    <span>
                      <strong>{v.title}</strong>
                      <small>{v.detail}</small>
                    </span>
                  </button>
                </li>
              );
            })}
        </ol>
      ) : (
        <EmptyState>{zh.ui.noEvents}</EmptyState>
      )}
      {selected && (
        <Dialog title={zh.ui.eventDetail} onClose={() => setSelected(null)}>
          <Status
            tone={
              selected.severity === "critical"
                ? "danger"
                : selected.severity === "warning"
                  ? "warning"
                  : "neutral"
            }
          >
            {clock(selected.time)}
          </Status>
          <h3>{eventView(selected).title}</h3>
          <p>{eventView(selected).detail}</p>
        </Dialog>
      )}
    </>
  );
}
