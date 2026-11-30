import { Router } from "express";
import { z } from "zod";
import { zh } from "../src/i18n/zh";
import { clearEvidenceCache } from "./providers/evidence";
import { gptConfig } from './ai/config';
import { gptProviderStatus, canonicalGPTModel } from './ai/OpenAICompatibleProvider';

const input = z.object({
  model: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9._:-]+$/),
  openaiKey: z.string().trim().max(512).optional(),
  tavilyKey: z.string().trim().max(512).optional(),
  clearAI: z.boolean().optional(),
  clearSearch: z.boolean().optional(),
}).strict();

const state = () => ({
  ...gptProviderStatus(),
  aiConfigured: Boolean(gptConfig().apiKey),
  searchConfigured: Boolean(process.env.TAVILY_API_KEY),
  legacySearchProvider: 'Tavily',
  nativeSearchConfigured: false,
  model: gptConfig().model,
  reasoningEffort: gptConfig().effort,
  runtimeOnly: true,
});

export const settingsRouter = Router();
settingsRouter.get("/", (_req, res) => res.json(state()));

settingsRouter.patch("/", (req, res) => {
  const origin = req.get("origin");
  let validOrigin = !origin;
  try {
    if (origin) validOrigin = new URL(origin).host === req.get("host");
  } catch {
    validOrigin = false;
  }
  if (!validOrigin || req.get("sec-fetch-site") === "cross-site") {
    res.status(403).json({ error: zh.ui.forbidden });
    return;
  }

  const result = input.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ error: zh.ui.settingsError });
    return;
  }
  const value = result.data;
  if (value.openaiKey || value.clearAI) {
    res.status(400).json({ error: '模型密钥仅允许由本人在服务端 OPENAI_NEXT_API_KEY 环境变量设置。' });
    return;
  }
  try {
    process.env.AI_MODEL = canonicalGPTModel(value.model);
  } catch {
    res.status(400).json({ error: '当前仅支持 GPT-6.1 Sol（gpt-6.1-sol）。' });
    return;
  }
  if (value.clearSearch) delete process.env.TAVILY_API_KEY;
  else if (value.tavilyKey) process.env.TAVILY_API_KEY = value.tavilyKey;
  clearEvidenceCache();
  res.json(state());
});
