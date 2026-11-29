# 当前接入：OpenAI Next Credits / Claude Sonnet 5.5

现行协议、环境变量、独立 smoke 和限制见 [Phase 2.1 迁移说明](OPENAI_NEXT_CLAUDE_MIGRATION.md)。当前不再读取 OPENAI_API_KEY 或调用 OpenAI 官方 Responses API。以下保留原 Phase 2 文档作为历史记录，其中旧密钥、模型和命令说明已经被 Phase 2.1 取代。

---

# OpenAI 决策智能接入

增量复用 React/Phaser/Express。新版驾驶舱和决策页使用 `/api/ai/*`；旧 `/api/analyze`、可选 Tavily 及旧兼容封装保留。新版使用官方 `openai` SDK 7.65.0 的 `client.responses.create()`，不使用 Assistants API。

## 配置与启动

在本机 `.env` 配置，不将密钥发到聊天、提交版本库或放入 `VITE_*`：

```dotenv
OPENAI_API_KEY=
OPENAI_MODEL=gpt-6.2-sol
OPENAI_REASONING_EFFORT=medium
PORT=3002
```

默认模型只定义在 `src/config/ai.ts`，服务端 `aiConfig()` 读取环境，旧设置页的运行时模型修改保留。替换模型需要该账户具备权限及所需工具能力；非推理模型可用 effort=none 省略 reasoning 参数。配置存在不代表模型权限已验证。

```powershell
npm run dev
# 或
npm run build
$env:PORT='3002'
npm start
```

从 `/` 开始演练，等待暴雨，打开 AI 决策标签，主动点击“AI 分析当前事件”。无密钥时后端返回明确 LOCAL_DEMO，有密钥才真实搜索与合成。主动选择“使用本地预设分析”也不会调用外部 API。打开、刷新、tick、Phaser 帧均不调用 AI。

## API

- `GET /api/ai/status`：配置存在、模型、推理设置及模式，无密钥回显；providerReachable=null 表示未检测实际连接/权限。
- `POST /api/ai/analyze-event`：scenarioId、checkpoint、SHA-256 snapshotVersion，可附 objective/localDemo。后端通过原引擎重建及计算最小上下文，模型不接收整份 checkpoint。
- `POST /api/ai/decisions/:decisionId/validate`：最新快照及 analysisId，成功发放两分钟内有效、绑定方案和版本的一次性 validationToken。
- `POST /api/ai/decisions/:decisionId/apply`：相同快照、token、confirmed=true、operator；重新校验后调用原 requestAction/confirmAction，返回引擎 checkpoint 和前后真实指标。
- 浏览器接收前再次校验当前世界与回执版本；期间继续、重置或切换时不覆盖新世界。不启动第二个后台模拟时钟。

同源保护；分析每 IP 每分钟五次，命令三十次；body 最大 2MB。SDK 超时 45 秒、最多一次自动重试，总分析限时两分钟，前端限时 135 秒并防重复点击。相同请求合并在途调用，分析缓存两分钟，证据缓存十分钟，审批/分析记录均有容量和时限。使用量取 SDK usage，缺失为 null，缓存命中不重新计入调用；记录并非账单计算器。

## 安全与验证边界

后端读取密钥，不写入日志、提示词或前端 bundle。旧设置密码表单仅配置本机后端，不在 React 直接调用 OpenAI。`.gitignore` 忽略 `.env`、`.env.*`，只保留空密钥 `.env.example`。发给 OpenAI 的上下文移除操作人姓名和动作自定义叙述。

本机演示的世界仍在浏览器，checkpoint 不是恶意客户端的权威凭证。版本/审批绑定用于并发一致性与防误用，不能替代身份权限或多人权威服务器。网页与模型输出作为不可信数据，不提供修改世界的模型函数工具。

`npm run test:ai:smoke` 为独立真实接口测试；普通测试全用 Mock。当前 smoke 为 **BLOCKED：未配置密钥，零次真实调用**，不能宣称真实模型权限、检索或生成已验证。记录位于 `artifacts/phase2-ai/real-smoke.json`。

依据：[官方网页搜索](https://developers.openai.com/api/docs/guides/tools-web-search)、[结构化输出](https://developers.openai.com/api/docs/guides/structured-outputs)、[工具调用](https://developers.openai.com/api/docs/guides/function-calling)。
