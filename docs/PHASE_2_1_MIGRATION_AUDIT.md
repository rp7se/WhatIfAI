# Phase 2.1 迁移前审查

范围：只迁移模型调用协议，不修改模拟引擎、审批、命令执行或页面布局。

- `server/ai/OpenAIGateway.ts` 直接初始化 OpenAI SDK，调用 Responses API；旧接口 `server/providers/openai.ts` 另有直接 HTTP 调用。两处都必须迁移，不能留下旧密钥运行时依赖。
- EvidenceResearchService、DecisionSynthesisService、DecisionIntelligenceService 通过 ResponseClient 业务端口调用模型。保留该端口和现有 DTO，在边界将请求转换为 Messages，并将原生响应规范化。
- DecisionValidator、动作注册、SimulationCommandAdapter、完整快照 SHA-256、一次性审批令牌、人工确认及实际引擎指标计算保持原样。
- OpenAI 的 `instructions/input`、`text.format`、`max_output_tokens`、`web_search`、引用 annotations、reasoning/store 参数不能直接发给 Claude。分别适配 system/messages、output_config.format、max_tokens、原生搜索及 citations。reasoning/store 不发送。
- 原始 Zod Schema 保留；只转换请求 Schema 的不兼容约束，返回后仍完整执行原校验。
- 搜索和结构化合成保持两个阶段；原生 citations 与严格 JSON 输出不能混在一个请求。搜索未实际发生时返回 LIVE_SEARCH_UNAVAILABLE。
- 旧设置及健康检查也读取 OPENAI_API_KEY，须改读新配置。新密钥仅由用户在服务端环境变量设置，设置接口不接收新密钥。
- 检查时 `.env` 不存在，没有创建或覆盖该文件，也未读取或输出密钥。`.gitignore` 已忽略本地环境文件、日志和产物。

迁移前基线：24 个文件，143 项测试全部通过；原始日志 `artifacts/phase2-1/baseline-tests.log`。源码副本在 `artifacts/phase2-1/original/`，不含 `.env`。当前目录没有 Git 元数据，采用副本和文件校验记录变更。

## 协议依据与尚未验证的能力

- [平台模型目录](https://credits.openai-next.com/guide/resources)：准确 ID `claude-sonnet-5-5`。
- [模型页面](https://labs.openai-next.com/models/claude-sonnet-5-5)、[接入指南](https://credits.openai-next.com/guide/quickstart)：原生 SDK base 为 `https://api.openai-next.com`，SDK 自动附加 `/v1/messages`。通用快速开始出现 x-api-key 示例；本次依用户明确要求采用 SDK authToken / Bearer，禁止双认证头；实际网关鉴权仍待用户手动 smoke 验证。
- [Claude 搜索协议](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool)：web_search_20250305、自动选择、完整 pause_turn 续接及原生引用。
- [Claude 结构化输出](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)：output_config.format；不支持的请求约束不等于删除业务校验。

模型目录列出模型，不证明网关转发了搜索或结构化输出。本轮禁止自动消耗真实额度；模型调用和搜索能力分别标为未验证，只有用户主动执行独立 smoke 后才可确认。
