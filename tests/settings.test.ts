import { afterEach, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../server/app";
afterEach(() => vi.unstubAllEnvs());
it("returns configuration status without ever returning credentials", async () => {
  vi.stubEnv("OPENAI_NEXT_API_KEY", "private-ai-secret");
  vi.stubEnv("TAVILY_API_KEY", "private-search-secret");
  const result = await request(app).get("/api/settings");
  expect(result.status).toBe(200);
  expect(result.body.aiConfigured).toBe(true);
  expect(result.body.searchConfigured).toBe(true);
  expect(result.text).not.toContain("private-");
});
it("applies runtime settings while rejecting credential mutations and preserving environment-only keys", async () => {
  vi.stubEnv("OPENAI_NEXT_API_KEY", "unit-secret");vi.stubEnv("TAVILY_API_KEY", "");vi.stubEnv("AI_MODEL", "claude-sonnet-5-5");
  const denied=await request(app).patch("/api/settings").send({model:"claude-sonnet-5-5",openaiKey:"replacement"});expect(denied.status).toBe(400);
  const result=await request(app).patch("/api/settings").send({model:"claude-sonnet-5-5",tavilyKey:"unit-search"});
  expect(result.status).toBe(200);expect(process.env.OPENAI_NEXT_API_KEY).toBe("unit-secret");expect(result.text).not.toContain("unit-secret");expect(result.body.runtimeOnly).toBe(true);
  const clearAI=await request(app).patch("/api/settings").send({model:"claude-sonnet-5-5",clearAI:true});expect(clearAI.status).toBe(400);expect(process.env.OPENAI_NEXT_API_KEY).toBe("unit-secret");
  await request(app).patch("/api/settings").send({model:"claude-sonnet-5-5",clearSearch:true});expect(process.env.TAVILY_API_KEY).toBeUndefined();
});
it("rejects foreign-origin mutations and invalid model input with Chinese messages", async () => {
  vi.stubEnv("AI_MODEL", "unchanged");
  const foreign = await request(app)
    .patch("/api/settings")
    .set("Origin", "https://foreign.example")
    .send({ model: "changed" });
  expect(foreign.status).toBe(403);
  expect(process.env.AI_MODEL).toBe("unchanged");
  const invalid = await request(app).patch("/api/settings").send({ model: "" });
  expect(invalid.status).toBe(400);
  expect(invalid.body.error).toMatch(/[一-龥]/);
});
