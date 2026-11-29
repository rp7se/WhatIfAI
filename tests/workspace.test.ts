import { approve } from "./helpers";
import { describe, expect, it } from "vitest";
import {
  initialWorkspace,
  readWorkspace,
  restoreEngine,
  type SavedReport,
} from "../src/state/storage";
import { SimulationEngine } from "../src/simulation/engine/SimulationEngine";
import { reportMarkdown } from "../src/services/reports";
import { eventView, isChineseCopy } from "../src/i18n/domain";
import { localAnalysis } from "../src/services/decision/localAnalysis";
import { decisionContext } from "../src/services/decision/context";
import { dateTime } from "../src/i18n/zh";

describe("Chinese workspace and reports", () => {
  it("recovers from corrupt storage without losing a usable default scenario", () => {
    expect(readWorkspace({ getItem: () => "{broken" }).activeId).toBe("campus");
    const data = initialWorkspace();
    expect(data.scenarios).toHaveLength(3);
    expect(data.scenarios[0].config.attendees).toBe(200);
  });
  it("restores actual changed configuration, events, staff routes and approved decisions", () => {
    const data = initialWorkspace();
    data.scenarios[0].config.attendees = 80;
    const original = new SimulationEngine(data.scenarios[0].config);
    original.step(70);
    expect(approve(original, "add-lane").ok).toBe(true);
    original.step(12);
    data.run = {
      scenarioId: data.activeId,
      time: original.time,
      schedule: original.schedule,
      decisions: original.decisionPlan(),
      halted: false,
    };
    const restored = restoreEngine(
      readWorkspace({ getItem: () => JSON.stringify(data) }),
    );
    expect(restored.snapshot()).toEqual(original.snapshot());
    expect(restored.snapshot().metrics.total).toBe(80);
  });
  it("ignores damaged saved reports while preserving valid scenarios", () => {
    const data = initialWorkspace();
    const restored = readWorkspace({
      getItem: () =>
        JSON.stringify({
          ...data,
          reports: [
            {
              id: "bad",
              scenarioName: "坏记录",
              metrics: { checkedIn: 1 },
              events: [],
              decisions: [],
            },
          ],
        }),
    });
    expect(restored.reports).toEqual([]);
    expect(restored.scenarios).toHaveLength(3);
  });
  it("restores manually triggered events at their actual tick boundary", () => {
    const data = initialWorkspace(),
      original = new SimulationEngine(data.scenarios[0].config);
    original.trigger("rain");
    original.step(12);
    original.trigger("catering");
    original.step(30);
    data.run = {
      scenarioId: data.activeId,
      time: original.time,
      schedule: original.schedule,
      decisions: original.decisionPlan(),
      halted: false,
      manualEvents: [
        { type: "rain", time: 0 },
        { type: "catering", time: 12 },
      ],
    };
    expect(
      restoreEngine(
        readWorkspace({ getItem: () => JSON.stringify(data) }),
      ).snapshot(),
    ).toEqual(original.snapshot());
  });
  it("exports measured metrics and Chinese event explanations without English engine logs", () => {
    const data = initialWorkspace(),
      engine = new SimulationEngine(data.scenarios[0].config);
    engine.step(70);
    const s = engine.snapshot();
    const report: SavedReport = {
      id: "test",
      scenarioId: "campus",
      scenarioName: "验收场景",
      createdAt: "2026-11-26T02:00:00Z",
      time: s.time,
      config: engine.config,
      metrics: s.metrics,
      events: s.events,
      decisions: s.decisions,
      complete: s.complete,
      halted: s.halted,
    };
    const output = reportMarkdown(report);
    expect(output).toContain(`${s.metrics.checkedIn}/200`);
    expect(output).toContain("暴雨：室外签到已关闭");
    expect(output).not.toContain("Heavy rain");
    expect(output).toContain(
      "| 指标详情 | 结果对照表 |\n| --- | --- |\n| 平均签到等待时间 |",
    );
    expect(output).not.toContain("Campus event initialized");
    expect(dateTime(report.createdAt)).toContain("10:00");
    s.events.forEach((e) =>
      expect(isChineseCopy(eventView(e).title)).toBe(true),
    );
  });
  it("keeps all local decision narratives Chinese and rejects mixed English copy", () => {
    const engine = restoreEngine(initialWorkspace());
    const analysis = localAnalysis(decisionContext(engine));
    analysis.decisions.forEach((p) =>
      [
        p.recommendedAction,
        p.reasoning,
        ...p.advantages,
        ...p.risks,
        ...p.assumptions,
      ].forEach((copy) => expect(isChineseCopy(copy)).toBe(true)),
    );
    expect(isChineseCopy("推荐方案 Recommended")).toBe(false);
  });
  it("indexes original research and a real official investigation", () => {
    const evidence = localAnalysis(
      decisionContext(restoreEngine(initialWorkspace())),
    ).evidence;
    expect(
      evidence.some(
        (e) =>
          e.sourceType === "Research · unverified" &&
          e.url === "https://arxiv.org/abs/cond-mat/0009448",
      ),
    ).toBe(true);
    expect(
      evidence.some(
        (e) =>
          e.sourceType === "Case material · unverified" &&
          e.url.startsWith("https://www.policeconduct.gov.uk/"),
      ),
    ).toBe(true);
  });
});
