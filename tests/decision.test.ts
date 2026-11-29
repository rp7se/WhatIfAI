import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../server/app";
import { localAnalysis } from "../src/services/decision/localAnalysis";
import { AIBundleSchema, type DecisionContext } from "../src/types/decision";
import { DEFAULT_CONFIG } from "../src/types/simulation";
const context: DecisionContext = {
  config: DEFAULT_CONFIG,
  time: 70,
  waiting: 80,
  occupancy: 30,
  rain: true,
  halted: false,
  appliedDecisions: ["reorder"],
  staff: [
    { id: "S6", station: "outdoor", x: 8, y: 11 },
    { id: "S8", station: "hall", x: 31, y: 8 },
  ],
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("decision analysis", () => {
  it("provides three evidence-linked actions requiring human approval", () => {
    const a = localAnalysis(context);
    expect(a.decisions).toHaveLength(3);
    expect(a.decisions[0].id).toBe("add-lane");
    a.decisions.forEach((p) => {
      expect(p.requiresHumanApproval).toBe(true);
      p.evidence.forEach((id) =>
        expect(a.evidence.some((e) => e.id === id)).toBe(true),
      );
    });
  });
  it("rejects fabricated AI metric fields and missing approval", () => {
    const a = localAnalysis(context);
    expect(
      AIBundleSchema.safeParse({
        decisions: a.decisions.map((p) => ({
          ...p,
          averageWait: 10,
          requiresHumanApproval: false,
        })),
      }).success,
    ).toBe(false);
  });
  it("validates incoming scenarios", async () => {
    const r = await request(app)
      .post("/api/analyze")
      .send({ config: { attendees: -1 } });
    expect(r.status).toBe(400);
  });
  it("serves labeled demo analysis without keys", async () => {
    vi.stubEnv("OPENAI_NEXT_API_KEY", "");
    vi.stubEnv("TAVILY_API_KEY", "");
    const r = await request(app).post("/api/analyze").send(context);
    expect(r.status).toBe(200);
    expect(r.body.aiMode).toBe("demo");
    expect(r.body.searchMode).toBe("built-in");
    expect(
      r.body.evidence.every(
        (e: { retrievedAt: null }) => e.retrievedAt === null,
      ),
    ).toBe(true);
  });
  it("refuses emergency optimization", async () => {
    const r = await request(app)
      .post("/api/analyze")
      .send({ ...context, halted: true });
    expect(r.status).toBe(409);
  });
  it("falls back honestly when external providers fail", async () => {
    vi.stubEnv("OPENAI_NEXT_API_KEY", "test");
    vi.stubEnv("TAVILY_API_KEY", "test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const r = await request(app).post("/api/analyze").send(context);
    expect(r.status).toBe(200);
    expect(r.body.aiMode).toBe("demo");
    expect(r.body.searchMode).toBe("fallback");
    expect(r.body.notice).toContain("失败");
  });
});
