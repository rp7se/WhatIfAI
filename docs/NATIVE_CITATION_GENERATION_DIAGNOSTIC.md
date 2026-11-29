# Phase 2.3.3：原生引用生成诊断

日期：2026-11-28。本轮只检查现有真实诊断文件、源码和已安装 SDK，并运行 Mock、TypeScript 与构建。未执行真实 API 请求，未修改 .env。

## 结论与证据边界

**已确认的直接原因：返回到本地 SDK 的最终文本块没有原生 citations，引用验证因此没有输入，而不是现有校验把有效引用过滤成了零。**

依据：`artifacts/phase2-3-2/real-search-smoke-2026-11-28T07-05-19-470Z.json`。该文件的安全摘要显示：

| 观察 | 实际结果 | 含义 |
| --- | --- | --- |
| 请求与结果 | 2 个工具请求，2 个匹配结果块，usage 原生请求数为 2 | 已返回原生搜索结果链路，不能再把请求次数当成成功结果数 |
| 网页结果 | 第一个结果数组长 1，第二个长 0 | 有一条可用来源；第二次空结果不是所有搜索均为空 |
| 来源形状 | web_search_result，包含 encrypted_content、page_age、title、type、url | 已获得标准来源结构，不需要重新改写 URL 提取 |
| 最终文本形状 | text block 字段只有 text、type | 原生 citations 字段在本地解析前就缺失 |
| 引用计数 | rawCitationCount = 0，citationCount = 0 | 不是 URL 不匹配或 EvidenceValidator 拒绝导致的本次零引用 |
| 结束状态 | end_turn，modelResponseComplete = true | 不是 pause_turn，也没有 max_tokens 截断信号；不应强制续接 |
| 当前判定 | SOURCES_FOUND / PARTIAL，CITATION_MISSING | 正确保留“有来源但引用不合格”的状态 |

**尚未确认的上游原因：模型没有生成原生引用，还是网关移除了引用字段。** 这份诊断只保留安全结构摘要，没有保存模型完整正文或网关前后的原始响应，不能判断模型是否实际使用了来源，也不能仅凭零引用宣称网关不支持原生引用。

旧 Smoke system 和 user prompt 都已经要求“原生引用”。因此不能把本次失败归结为“完全没要求引用”。可改进之处是进一步明确：用实际搜索资料支持具体事实、紧邻该陈述给出原生引用、网址列表不等于引用。本轮将其作为下一次真实验证的最小实验，不宣称已经证明它是最终根因。

## 请求配置核对

两条链路最终使用同一个 `OpenAINextAnthropicProvider`，参数保持：

```text
model: claude-sonnet-5-5
endpoint: /v1/messages
stream: false
tools[0]: {type: web_search_20250305, name: web_search,
           max_uses: 3, allowed_domains: <原链路域名列表>}
tool_choice: {type: auto}
```

本次真实调用已经返回原生搜索请求、结果和来源块，说明该配置至少在这次请求中被接受并返回了这些结构；不等于所有引用功能均经验证。没有理由为本次零引用改成未经确认的工具版本或强制工具参数。

检查了当前安装的 `node_modules/@anthropic-ai/sdk/resources/messages/messages.d.ts`：

| 类型 / 位置 | 核对结果 |
| --- | --- |
| MessageCreateParamsBase，5639 行起 | 没有顶层 citations 或 citation_generation 参数 |
| WebSearchTool20250305，5227 行起 | 有 allowed_domains、max_uses 等；没有 citations.enabled 开关 |
| CitationsConfig / CitationsConfigParam，2381 行起 | 定义存在，但不能据此推断它适用于网页搜索工具 |
| DocumentBlockParam，3623 行起 | citations 配置用于输入文档 |
| SearchResultBlockParam，4099 行起 | citations 配置用于调用方提供的 search_result 内容，不是原生 web_search 工具定义 |
| TextBlock，4180 行起 | 原生引用位于返回的 text.citations |
| CitationsWebSearchResultLocation，2426 行起 | 字段为 cited_text、encrypted_index、title、type、url |

**没有发现被遗漏的、当前 SDK 类型确认的原生网页搜索引用开关。** 本轮不添加未知参数，也不把原生搜索结果转成自造文档或引用来绕过验证。原生 encrypted_content 保持原处理方式，不解密、不重建。

## 两条业务链路对比

| 项目 | A：Smoke 直接调用 Provider | B：EvidenceResearchService |
| --- | --- | --- |
| 调用路径 | runProviderSmoke → client.create → research | research → responseCall → client.create → research |
| 原 system prompt | 简短查找 HSE 指南，明确原生引用 | 中国证据优先级、适用范围、禁止编造，要求实际 URL 与相邻引用，未明确限定为原生引用 |
| 本轮 system 修改 | 保留原文，附加共享原生引用规则 | 保留完整中国证据政策，附加同一规则 |
| user prompt | 改为一项由本次资料直接支持的事实，2–3 句中文并紧邻原生引用 | 保留 queries 与场景 JSON，依赖 system 的共享规则 |
| tools | HSE / gov.uk 来源域名过滤 | researchDomains(scope) 的中国优先来源集合 |
| token 上限 | 1500 | 6000 |
| tool_choice / 工具版本 | auto / web_search_20250305 | 完全相同 |
| 搜索 output_config | 无 | 无；决策合成的 JSON Schema 是另一请求阶段 |
| 初始响应解析 | 相同 SDK Messages.create 和 Provider normalizeMessages | 相同 |
| 原生引用提取 | 相同 inspectSearchMessages，随后 readResponse / extractCitations | 相同；再构造证据候选 |
| 业务证据验证 | 验证搜索来源与实际输出注解 | 继续 EvidenceValidator、来源政策、缺失类别及法律适用性验证 |
| 缓存 | 不得以缓存响应作为实时搜索 PASS | cacheStatus: cached，response: null；保留历史 retrievedAt |

不能因为两条链路都用同一 Provider，就推断 Smoke 的一次真实结果代表业务研究链路已经完成真实验证。业务 prompt 的来源广度与目标更复杂，本轮只用 Mock 检查了该链路。

## 是否存在本地中间层丢弃引用

源码和新增端到端 Mock 没有发现该问题：

1. SDK `resources/messages/messages.js:268` 的普通 create 返回 `/v1/messages` 请求结果；调用的不是另一个 parse 接口。
2. SDK `internal/parse.js:33` 使用 response.json()，随后仅添加不可枚举的响应 ID 元数据，没有按 TextBlock 字段白名单裁剪 JSON，也没有删除 citations。
3. Provider 将 SDK 返回的完整 message 交给 inspectSearchMessages。安全块摘要在引用过滤前生成。
4. `SearchDiagnostics.ts:97` 检查 text.citations 的数组形状，随后统计 rawCitationCount，再验证类型、URL、摘录、encrypted_index 与真实来源对应关系。
5. 正常原生引用通过注入的 HTTP JSON → 实际 SDK → Provider → Smoke / EvidenceResearchService 的测试，原生 cited_text 能进入业务引用，说明本地完整路径能够保留并提取该字段。

这能排查当前本地代码路径，不能证明网关在响应进入 SDK 之前没有做转换，也不能还原本次实际模型输出。网关限制仍为“未确认”，没有实际证据支持下定论。

## 最小修改与不变的门槛

新增共享 `NATIVE_SEARCH_CITATION_POLICY`，两条链路同时要求：事实由本次来源直接支持、使用相邻原生引用、不用普通网址或手写 JSON 替代、不伪造引用或 encrypted_index、搜索不足时如实说明。Smoke 增加 `searchPromptVersion: native-citation-v1`，便于下一次报告与旧报告区分。

未改动 Provider、原生引用解析、EvidenceValidator、搜索状态机、续接上限或模拟逻辑。第二个请求为空而第一个结果有效且原生引用合格时仍可 VERIFIED；有来源无引用保持 SOURCES_FOUND；全部结果为空保持 EMPTY_RESULTS。普通 URL、模型知识和缓存都不能补成实时验证通过。

| 文件 | 实际改动 |
| --- | --- |
| server/ai/nativeSearchInstructions.ts | 新增共享引用提示规则及版本 |
| server/ai/providerSmoke.ts | 强化搜索 system / user prompt，报告提示版本；基础 API Smoke 不变 |
| server/ai/EvidenceResearchService.ts | 仅导入并附加共享提示规则，业务流程未重写 |
| tests/native-citation-generation.test.ts | 新增 20 项纯 Mock 测试 |
| docs/NATIVE_CITATION_GENERATION_DIAGNOSTIC.md | 本诊断、验收与下次验证方案 |

## 实际测试结果

| 检查 | 状态 | 结果与证据 |
| --- | --- | --- |
| 修改前原 248 项 | PASS | 29 文件，248/248，22.92 秒；artifacts/phase2-3-3/baseline-tests.log |
| 新增 Mock | PASS | 20/20；artifacts/phase2-3-3/new-tests.log |
| 完整回归 | PASS | 30 文件，268/268，24.72 秒；artifacts/phase2-3-3/final-tests.log |
| TypeScript | PASS | npm run typecheck，退出码 0；typecheck.log |
| 生产构建 | PASS | 原 Vite 构建配置与原 esbuild 参数，退出码 0；build.log |
| 范围与原用例保留 | PASS | before-hashes.json / scope-verification.json：原 248 项测试文件、src、Provider / 解析器、EvidenceValidator、依赖与构建配置、真实诊断文件均未改变 |
| 真实原生引用生成修复效果 | 未测试 | 本轮禁止真实调用；不能用 Mock PASS 宣称真实问题解决 |

Mock 对两条链路分别覆盖七种情况：有来源有引用、有来源无 citations 字段、引用 URL 不匹配、引用字段结构异常、第二次搜索为空、两次搜索均返回结果、最终回答仅为模型知识／普通网址。每条链路另测全部空结果与实际请求提示／参数，共 18 项；另有业务缓存与 Smoke 缓存防护 2 项。所有 end_turn 场景断言仅发生一次 Mock HTTP 请求，无隐藏重试或强行续接。

所有新增网络响应均为注入 Mock；全局真实 fetch 被拒绝。测试／构建子进程清空 OPENAI_NEXT_API_KEY，将 DOTENV_CONFIG_PATH 指向不存在的隔离文件；沿用上一阶段隔离 Vite envDir 的验证配置，不编辑真实环境文件。构建命令执行 typecheck 后运行 artifacts/phase2-3-2/build-isolated.mts；后者保持生产构建选项，仅禁用环境文件发现。前端 2388 模块构建成功，19.74 秒，后端 dist-server/index.js 也生成成功。原有第三方注释及大 chunk 警告仍存在，本轮未扩大范围修改前端。

## 下一次真实 API 验证方案（须先人工审核授权）

1. 人工审核本轮提示修改、Mock 结果与本报告。获得真实调用授权后，仅主动运行一次 `npm run test:ai:smoke:search`，不同时运行基础 Smoke、应用业务研究或其他 AI 请求。
2. 保持相同模型、Provider、工具版本、域名限制、max_uses 与 token 上限；主要实验变量是增强的提示词。确认新报告出现 searchPromptVersion: native-citation-v1。CLI 仍写入 artifacts/phase2-3-2/real-search-smoke-<timestamp>.json，不覆盖旧报告。
3. 一次逻辑调用仍遵循现有 SDK 重试与有界 pause_turn 策略，不承诺等于一次物理 HTTP 请求。仅当真实 stop_reason 为 pause_turn 时使用已有续接；end_turn 且零引用时立即保留 PARTIAL，不追加“强制引用”请求。
4. 对比 sourceUrlCount、rawCitationCount、citationCount、stopReason、tools 匹配和 text block 的安全字段摘要。至少一个匹配真实结果、有效对应原生引用且既有验证通过才 PASS；只出现 Markdown 链接仍为 PARTIAL。
5. 如果来源仍存在但 citations 缺失，保留 PARTIAL 并停止。下一步应向网关方索取脱敏的上游／下游字段摘要和对应请求关联证据，核对 citations 是否在转换时丢失；不发送密钥、完整请求头、查询、正文、加密内容或原始敏感日志。
6. 只有实际对照显示上游存在 citations 而网关下游缺失，或取得网关明确的不支持证据，才能归因为网关引用兼容性。若能证明上游也没有引用，则继续调查生成与来源使用行为；不改用其他服务，也不降低验证标准。
7. 业务 EvidenceResearchService 的真实验证需要另行明确授权；不能把本次 Smoke 通过当作完整中国证据研究与决策流程的真实验收。

本轮到此停止，等待人工审核。当前交付证明本地请求要求和引用验证路径可控，不证明真实网关已经生成原生引用。
