import { Router } from "express";
import { z } from "zod";
import { zh } from "../src/i18n/zh";
import { clearEvidenceCache } from "./providers/evidence";
import { aiConfig } from './ai/config';
import { providerStatus } from './ai/OpenAINextAnthropicProvider';
const input = z
  .object({
    model: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9._:-]+$/),
    openaiKey: z.string().trim().max(512).optional(),
    tavilyKey: z.string().trim().max(512).optional(),
    clearAI: z.boolean().optional(),
    clearSearch: z.boolean().optional(),
  })
  .strict();
const state = () => ({
  ...providerStatus(),
  aiConfigured: Boolean(aiConfig().apiKey),
  searchConfigured: Boolean(process.env.TAVILY_API_KEY),
  legacySearchProvider:'Tavily',nativeSearchConfigured:Boolean(aiConfig().apiKey),
  model: aiConfig().model,
  reasoningEffort: aiConfig().effort,
  runtimeOnly: true,
});
export const settingsRouter = Router();
settingsRouter.get("/", (_req, res) => res.json(state()));
settingsRouter.patch("/", (req, res) => {
  const origin = req.get("origin");
  let validOrigin = !origin;
  // Vite must preserve Host. Keep the same-origin guard for all mutations.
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
  if(value.openaiKey||value.clearAI){res.status(400).json({error:'模型密钥仅允许由本人在服务端 OPENAI_NEXT_API_KEY 环境变量设置。'});return;}
  if(value.model!=='claude-sonnet-5-5'){res.status(400).json({error:'当前仅支持 claude-sonnet-5-5。'});return;}
  process.env.AI_MODEL = value.model;
  if (value.clearSearch) delete process.env.TAVILY_API_KEY;
  else if (value.tavilyKey) process.env.TAVILY_API_KEY = value.tavilyKey;
  clearEvidenceCache();
  res.json(state());
});
