import { afterEach, expect, it, vi } from "vitest";
import { enhanceWithOpenAI } from "../server/providers/openai";
import { localAnalysis } from "../src/services/decision/localAnalysis";
import { DEFAULT_CONFIG } from "../src/types/simulation";
import type { DecisionContext } from "../src/types/decision";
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
function aiResponse(
  change: (items: Record<string, unknown>[]) => void = () => {},
) {
  const base = localAnalysis(context),
    items = base.decisions.map(({ feasible, constraint, status, ...p }) => ({
      ...p,
    }));
  change(items);
  return {id:'native-mock',type:'message',role:'assistant',model:'claude-sonnet-5-5',stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify({decisions:items})}],usage:{input_tokens:1,output_tokens:1}};
}
it("accepts structured OpenAI narrative while retaining engine feasibility", async () => {
  vi.stubEnv("OPENAI_NEXT_API_KEY", "unit-test-key");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(JSON.stringify(aiResponse()),{headers:{"Content-Type":"application/json"}})),
  );
  const base = localAnalysis(context),
    result = await enhanceWithOpenAI(context, base);
  expect(result.aiMode).toBe("openai");
  expect(result.decisions.map((p) => p.feasible)).toEqual(
    base.decisions.map((p) => p.feasible),
  );
  expect(result.decisions.every((p) => p.requiresHumanApproval)).toBe(true);
});
it("rejects fabricated citations in AI output", async () => {
  vi.stubEnv("OPENAI_NEXT_API_KEY", "test");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify(
          aiResponse((items) => {
            items[0].evidence = ["invented-paper"];
          }),
        ),{headers:{"Content-Type":"application/json"}}
      ),
    ),
  );
  const result = await enhanceWithOpenAI(context, localAnalysis(context));
  expect(result.aiMode).toBe("demo");
  expect(result.notice).toContain("未通过校验");
});
it("rejects invented numeric simulation improvements", async () => {
  vi.stubEnv("OPENAI_NEXT_API_KEY", "test");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify(
          aiResponse((items) => {
            items[0].reasoning = "This reduces congestion by 30%.";
          }),
        ),{headers:{"Content-Type":"application/json"}}
      ),
    ),
  );
  const result = await enhanceWithOpenAI(context, localAnalysis(context));
  expect(result.aiMode).toBe("demo");
});
