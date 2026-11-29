import { simText } from "../i18n/simulation";
import { useEffect, useState } from "react";
import { ConfigSchema, type ScenarioConfig } from "../types/simulation";
import type { Scenario } from "../state/storage";
import { zh } from "../i18n/zh";
import { Panel } from "./ui";
export function ScenarioPanel({
  scenario,
  onApply,
}: {
  scenario: Scenario;
  onApply: (
    config: ScenarioConfig,
    metadata: Pick<Scenario, "name" | "description" | "startAt">,
  ) => void;
}) {
  const [draft, setDraft] = useState({ ...scenario.config }),
    [name, setName] = useState(scenario.name),
    [description, setDescription] = useState(scenario.description),
    [startAt, setStart] = useState(scenario.startAt),
    [error, setError] = useState("");
  useEffect(() => {
    setDraft({ ...scenario.config });
    setName(scenario.name);
    setDescription(scenario.description);
    setStart(scenario.startAt);
  }, [scenario.id, scenario.updatedAt]);
  const change = (key: keyof ScenarioConfig, value: unknown) =>
    setDraft((c) => ({ ...c, [key]: value }));
  const numeric = (
    key: Exclude<
      keyof ScenarioConfig,
      "layout" | "reserveSpaceAvailable" | "reserveEquipmentAvailable"
    >,
    label: string,
    min: number,
    max: number,
  ) => (
    <label className="form-field" key={key}>
      <span>{label}</span>
      <input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        value={draft[key]}
        onChange={(e) => change(key, Number(e.target.value))}
      />
    </label>
  );
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const result = ConfigSchema.safeParse(draft);
        if (!name.trim()) {
          setError(zh.ui.fieldRequired);
          return;
        }
        if (!result.success || !Number.isFinite(Date.parse(startAt))) {
          setError(zh.ui.fieldInvalid);
          return;
        }
        setError("");
        onApply(result.data, { name: name.trim(), description, startAt });
      }}
    >
      <Panel title={zh.ui.overview}>
        <div className="form-grid">
          <label className="form-field">
            <span>{zh.ui.scenarioName}</span>
            <input
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="form-field">
            <span>{zh.ui.date}</span>
            <input
              type="datetime-local"
              value={startAt}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label className="form-field span-two">
            <span>{zh.ui.description}</span>
            <textarea
              rows={2}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
        </div>
        <p className="muted small">{zh.ui.timeHelp}</p>
      </Panel>
      <Panel title={zh.ui.roster}>
        <div className="form-grid">
          {numeric("attendees", zh.ui.attendees, 20, 200)}
          {numeric("staff", zh.ui.staff, 6, 20)}
          <label className="form-field">
            <span>{zh.ui.venue}</span>
            <select
              value={draft.layout}
              onChange={(e) => change("layout", e.target.value)}
            >
              <option value="standard">{zh.ui.normalVenue}</option>
              <option value="narrow">{zh.ui.narrowVenue}</option>
            </select>
          </label>
          <label className="form-field">
            <span>{zh.ui.entrance}</span>
            <select
              aria-label={zh.ui.entrance}
              value={draft.layout}
              onChange={(e) => change("layout", e.target.value)}
            >
              <option value="standard">6 米</option>
              <option value="narrow">3 米</option>
            </select>
          </label>
          <label className="form-field">
            <span>{zh.ui.desks}</span>
            <select
              value={draft.desks}
              onChange={(e) => change("desks", Number(e.target.value))}
            >
              <option value="1">1</option>
              <option value="2">2</option>
            </select>
          </label>
          {numeric("budget", zh.ui.budget, 0, 1000000)}
          {numeric("arrivalWindow", zh.ui.arrival, 30, 600)}
          {numeric("serviceSeconds", zh.ui.service, 5, 60)}
          {numeric("durationMinutes", zh.ui.duration, 120, 1440)}
          {numeric("seed", zh.ui.seed, 1, 2147483647)}
        </div>
        {(["reserveSpaceAvailable", "reserveEquipmentAvailable"] as const).map(
          (key) => (
            <label className="checkbox-line" key={key}>
              <input
                type="checkbox"
                checked={draft[key]}
                onChange={(e) => change(key, e.target.checked)}
              />
              {key === "reserveSpaceAvailable"
                ? simText.space
                : simText.equipment}
            </label>
          ),
        )}
        <div className="notice">{zh.ui.configurationHelp}</div>
        <p className="muted small">{zh.ui.venueInfo}</p>
        <p className="muted small">{zh.ui.configurationLimits}</p>
      </Panel>
      <div className="form-actions">
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button primary">
          {zh.ui.applyConfig}
        </button>
      </div>
    </form>
  );
}
