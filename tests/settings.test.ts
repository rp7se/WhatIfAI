import { afterEach, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../server/app";

afterEach(() => vi.unstubAllEnvs());

it("returns GPT configuration status without ever returning credentials", async () => {
  vi.stubEnv("OPENAI_NEXT_API_KEY", "private-ai-secret");
  vi.stubEnv("AI_PROVIDER", "openai-compatible");
  vi.stubEnv("AI_MODEL", "gpt-6.1-sol");
  vi.stubEnv("AI_API_BASE_URL", "https://api.openai-next.com/v1");
  vi.stubEnv("TAVILY_API_KEY", "private-search-secret");
  const result = await request(app).get("/api/settings");
  expect(result.status).toBe(200);
  expect(result.body.aiConfigured).toBe(true);
  expect(result.body.provider).toBe("openai-compatible");
  expect(result.body.model).toBe("gpt-6.1-sol");
  expect(result.body.configurationValid).toBe(true);
  expect(result.body.availability).toBe("not_verified");
  expect(result.body.searchConfigured).toBe(true);
  expect(result.text).not.toContain("private-");
});

it("applies GPT runtime settings while rejecting credential mutations and preserving environment-only keys", async () => {
  vi.stubEnv("OPENAI_NEXT_API_KEY", "unit-secret");
  vi.stubEnv("AI_PROVIDER", "openai-compatible");
  vi.stubEnv("AI_MODEL", "gpt-6.1-sol");
  vi.stubEnv("TAVILY_API_KEY", "");
  const denied = await request(app).patch("/api/settings").send({ model: "gpt-6.1-sol", openaiKey: "replacement" });
  expect(denied.status).toBe(400);
  const result = await request(app).patch("/api/settings").send({ model: "gpt-6.1-sol", tavilyKey: "unit-search" });
  expect(result.status).toBe(200);
  expect(process.env.OPENAI_NEXT_API_KEY).toBe("unit-secret");
  expect(result.text).not.toContain("unit-secret");
  expect(result.body.runtimeOnly).toBe(true);
  expect(result.body.provider).toBe("openai-compatible");
  const clearAI = await request(app).patch("/api/settings").send({ model: "gpt-6.1-sol", clearAI: true });
  expect(clearAI.status).toBe(400);
  expect(process.env.OPENAI_NEXT_API_KEY).toBe("unit-secret");
  await request(app).patch("/api/settings").send({ model: "gpt-6.1-sol", clearSearch: true });
  expect(process.env.TAVILY_API_KEY).toBeUndefined();
});

it("rejects foreign-origin mutations and invalid model input with Chinese messages", async () => {
  vi.stubEnv("AI_MODEL", "unchanged");
  const foreign = await request(app).patch("/api/settings").set("Origin", "https://foreign.example").send({ model: "gpt-6.1-sol" });
  expect(foreign.status).toBe(403);
  expect(process.env.AI_MODEL).toBe("unchanged");
  const invalid = await request(app).patch("/api/settings").send({ model: "" });
  expect(invalid.status).toBe(400);
  expect(invalid.body.error).toMatch(/[一-龥]/);
  const wrongModel = await request(app).patch("/api/settings").send({ model: "claude-sonnet-5-5" });
  expect(wrongModel.status).toBe(400);
});
