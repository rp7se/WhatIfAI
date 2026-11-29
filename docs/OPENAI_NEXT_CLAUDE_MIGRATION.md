# OpenAI Next Credits / Claude Sonnet 5.5 接入

本次只迁移模型服务。模拟、路径规划、素材、首页、时间线、回放、动作注册、人工审批及快照校验保持不变。

## 配置与启动

由本人在本机服务端环境变量或自行创建的 `.env` 中设置：

```dotenv
OPENAI_NEXT_API_KEY=
AI_PROVIDER=openai-next-anthropic
AI_MODEL=claude-sonnet-5-5
AI_BASE_URL=https://api.openai-next.com
PORT=3002
```

本轮检查时工作区没有 `.env`，没有创建或覆盖该文件。不要将密钥发到聊天、放到 `VITE_` 变量、前端存储或源码。设置页只读展示模型；模型密钥只能由本人在服务端环境设置，旧 `openaiKey/clearAI` 写入请求会被明确拒绝。旧 Tavily 配置和旧业务接口保留。

```powershell
npm run dev
# 或生产运行：
npm run build
$env:PORT='3002'
npm start
```

后端只监听 `127.0.0.1`，开发前端也固定 localhost。个人活动额度仅限本人本机演示；不要发布为他人使用个人额度的服务。缺少新密钥时直接使用 LOCAL DEMO，不创建模型客户端。旧 `OPENAI_API_KEY / OPENAI_MODEL / OPENAI_REASONING_EFFORT` 不再参与运行时配置。OpenAI 包仍被历史业务端口的类型定义使用，没有重复安装 UI 库。

## 适配边界

原链路：Responses → web_search annotations → EvidenceBundle → Structured Outputs → 原始 Zod → DecisionValidator → 人工确认 → 命令适配器 → 模拟引擎。

新链路保持上述业务端口，只由 `OpenAINextAnthropicProvider` 转换：

| 原业务请求 | 原生 Messages 请求 |
| --- | --- |
| instructions / input | system / messages |
| max_output_tokens | max_tokens |
| text.format.schema | output_config.format: json_schema |
| web_search + filters | web_search_20250305 + allowed_domains + max_uses: 3 |
| required 工具选择 | auto（不允许强制 any 或指定工具） |
| store / reasoning | 不发送 |

官方 `@anthropic-ai/sdk` 使用 `authToken`；显式 `apiKey:null` 防止读取其他 Anthropic 密钥。请求为 `POST https://api.openai-next.com/v1/messages`，版本头固定 `anthropic-version: 2023-06-01`，使用 `Authorization: Bearer`，无 `x-api-key`。Base URL 不含 `/v1`。配置严格限制为本任务指定提供商、地址和模型，不自动切换供应商。

`OpenAIGateway.ts` 与 `enhanceWithOpenAI()` 的名称保留以兼容旧业务导入；没有 OpenAI 官方 API 的运行时调用。旧 `/api/analyze` 的 `aiMode: openai` 也是历史字段值，保持 API 契约，实际调用已由同一 Claude Provider 执行；界面使用通用服务标签。

## 结构化输出

`DecisionAnalysis`、`DecisionOption`、ScenarioContext 和所有必填业务字段不变。Provider 请求副本将不支持的数值、字符串和数组约束转写为描述；保留 required、additionalProperties:false、nullable/anyOf、$ref/$defs。原始 Schema 不修改，返回后继续完整 Zod 校验，继续拒绝任意动作、重复方案、错误证据 ID、非中文叙述、预测数值及未授权字段。JSON 失败、拒绝、max_tokens 或异常 stop_reason 都明确报错，不接受普通文本作为成功合成。

证据检索与严格 JSON 合成分两次调用，因为原生 citations 与严格 JSON 输出不能合用。

## 搜索与引用

请求原生服务端搜索；只将实际 `server_tool_use(name=web_search)` 关联的 `web_search_tool_result` 来源与原生 `web_search_result_location` 引用交集转换为业务 citation。不从普通文本提取网址。`cited_text` 保留作为来源摘录；旧 start/end 索引仅代表包含引用的模型文本块范围，不冒充来源原文字符位置。加密字段保留在原生续接内容中，不发送到前端。

EvidenceValidator 继续校验 HTTPS、精确域名范围、来源 URL、证据 ID 和未核实同行评审。来源出版日期没有真实元数据时保留 null，中文适用说明和局限保持。真正搜索无结果可以返回空证据包，由原有流程标记证据不足；没调用工具、缺少有效引用、工具错误或网关不支持时返回 `LIVE_SEARCH_UNAVAILABLE`，不会使用内部知识替代实时证据。

`pause_turn` 最多续接两次；每次完整传回上一轮 assistant content，包括 encrypted_content、encrypted_index、签名及未知块，不裁剪重组。客户端 tool_use 不执行。每请求工具 max_uses=3；最多三轮，理论最多九次搜索，HTTP 自动重试最多一次。SDK 单次超时 45 秒；完整分析总信号 120 秒，缓存和请求合并继续生效。

成功证据缓存 10 分钟，错误后的只读证据存档最多 24 小时，内存上限 100 条，按凭据/提供商/模型/场景检索指纹隔离。缓存重用显式显示缓存标签和原始检索时间。实时搜索失败时可返回同指纹存档供查看，不进入新方案合成或执行。进程重启后内存缓存消失。

## 状态与真实兼容性

GET `/api/ai/status` 不探测外部网络。配置了 Key 只表示 configured，仍为 not_verified / LOCAL_DEMO；只有实际响应通过适配校验后才记录 providerReachable。模型基础调用和搜索验证分别记录。模型目录存在不等于网关支持搜索；`documented_protocol_only` 只表示实现依照官方工具协议，未声称该网关已验证。

本轮没有运行真实请求。网关鉴权、准确模型可用性、output_config 和搜索转发均需要下述独立手动测试；Mock 成功不证明网关能力。若搜索不被转发，本轮不擅自接入第二个搜索服务，应另行配置合适搜索提供商；现有证据服务和旧 Tavily 能力保留。

## 由本人主动运行的独立 Smoke

```powershell
# A：仅基础调用（不会触发网页搜索）
npm run test:ai:smoke:basic
# 同义入口：npm run test:ai:smoke

# B：独立检验原生搜索、结果、引用及必要的续接
npm run test:ai:smoke:search
```

两者都只在主动执行命令时调用真实服务；缺少密钥时零请求并输出 BLOCKED。基础上限 192 输出 tokens，搜索每轮上限 1500，手动 smoke 最多一次续接，工具每轮 max_uses=3，HTTP 最多一次重试。搜索有独立总超时。实际费用以平台账单为准。

分别保存 `artifacts/phase2-1/real-basic-smoke.json` 与 `real-search-smoke.json`，记录实际返回模型、response IDs、usage、续接和原生引用 URL，不保存密钥、请求头或原始加密内容。基础成功不会把搜索标为成功；搜索没有引用时不能标 PASS。CLI 不应用决策或修改世界。本轮只测试了注入 Mock 的 runner，没有生成冒充真实结果的 smoke 报告。

## 验证与依据

原 143 项测试全部保留，协议相关 fixture 和环境变量已迁移。新增测试覆盖 SDK 真实请求组装（Mock HTTP）、无密钥、鉴权/版本/地址/模型、结构化约束、引用真伪、续接加密内容、错误、搜索失败、缓存、人工确认、过期拒绝和实际引擎回执。完整结果见 `PHASE_2_1_TEST_REPORT.md`。

- [模型目录](https://credits.openai-next.com/guide/resources)
- [准确模型接口页面](https://labs.openai-next.com/models/claude-sonnet-5-5)
- [平台接入说明](https://credits.openai-next.com/guide/quickstart)
- [Claude 原生搜索协议](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool)
- [Claude 结构化输出支持范围](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)

通用接入指南出现 x-api-key 示例；本任务依明确要求采用 Bearer，仍需用户手动验证网关实际兼容性，不据此宣称鉴权已成功。
