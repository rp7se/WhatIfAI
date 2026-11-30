import {productionGPTClient} from './ai/OpenAICompatibleProvider';
import express from "express";
import { gptConfig } from './ai/config';
import path from "node:path";
import { ContextSchema } from "../src/types/decision";
import { localAnalysis } from "../src/services/decision/localAnalysis";
import { retrieveEvidence } from "./providers/evidence";
import { enhanceWithOpenAI } from "./providers/openai";
import { settingsRouter } from "./settings";
import { zh } from "../src/i18n/zh";
import { analysisMessages } from "../src/i18n/domain";
import { createAIRouter } from './ai/routes';
import {DecisionIntelligenceService} from './ai/DecisionIntelligenceService';
import {handanKnowledge} from './ai/handanKnowledge';
export const app = express();
app.disable("x-powered-by");
app.use('/api/ai',express.json({limit:'2mb'}),createAIRouter(new DecisionIntelligenceService(productionGPTClient,{localKnowledge:handanKnowledge()})));
app.use(express.json({ limit: "64kb" }));
app.get("/api/health", (_req, res) =>
  res.json({
    ok: true,
    aiConfigured: Boolean(gptConfig().apiKey),
    searchConfigured: Boolean(process.env.TAVILY_API_KEY),
  }),
);
app.use("/api/settings", settingsRouter);
app.post("/api/analyze", async (req, res) => {
  const input = ContextSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({
      error: zh.ui.fieldInvalid,
      issues: input.error.issues.map((i) => ({
        path: i.path,
        message: zh.ui.fieldInvalid,
      })),
    });
    return;
  }
  if (input.data.halted) {
    res.status(409).json({
      error: zh.ui.emergencyStopped,
    });
    return;
  }
  try {
    const sources = await retrieveEvidence();
    const base = localAnalysis(input.data, sources.evidence);
    base.searchMode = sources.mode;
    base.notice =
      sources.notice +
      analysisMessages.demo.slice(analysisMessages.demo.indexOf("。") + 1);
    const result = await enhanceWithOpenAI(input.data, base,productionGPTClient);
    res.json(result);
  } catch {
    res.status(503).json({
      error: zh.ui.backendError,
    });
  }
});
app.use("/api", (_req, res) => res.status(404).json({ error: zh.ui.notFound }));
// A missing asset must not be returned as the SPA HTML with a misleading 200.
app.use('/assets', express.static(path.resolve('dist/assets')), (_req,res)=>res.status(404).json({error:'素材文件不存在，请检查资源路径。'}));
app.use(express.static(path.resolve("dist")));
app.get("/{*splat}", (_req, res) =>
  res.sendFile(path.resolve("dist/index.html")),
);
app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    const status =
      typeof error === "object" && error !== null && "status" in error
        ? Number(error.status)
        : 500;
    res
      .status(status >= 400 && status < 600 ? status : 500)
      .json({ error: zh.ui.backendError });
  },
);
