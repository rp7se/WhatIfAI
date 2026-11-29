# Phase 2.3.2：原生搜索可观测性与严格验证

日期：2026-11-28。实现与 Mock 验证已完成；真实网关联调未执行，等待授权。

后续更新：Phase 2.3.6 增加查询摘要、显式 Smoke-only 查询文本和外层结果诊断，详见 [PHASE_2_3_6_SEARCH_OBSERVABILITY.md](PHASE_2_3_6_SEARCH_OBSERVABILITY.md)。后续真实 Smoke 报告写入 artifacts/phase2-3-6；本页其余验收记录属于 Phase 2.3.2。

## 本次结论

搜索请求、工具结果、网页来源与原生引用现在分别统计。`searchCalls` 为兼容保留的请求计数，等于 `toolUseRequestCount`，不代表成功搜索次数。先前 `searchCalls: 2` 只能说明出现了两个不同 ID 的 `web_search` 工具请求，无法证明工具执行或返回了网页。

零来源、缺少结果、未知结构、明确工具错误、缺少有效引用，以及续接尚未完成，都不能通过搜索 Smoke Test。模型响应成功与搜索验证结果独立展示。

Provider、模型、Messages API、原生搜索工具定义、已有 EvidenceResearchService 与业务验证流程保持原架构。没有修改前端、Phaser 或模拟逻辑，也没有安装依赖。

## 实际类型依据

检查了当前安装的 `@anthropic-ai/sdk/resources/messages/messages.d.ts`，没有根据网关行为猜测额外的包装层：

| SDK 类型 | 行号 | 当前处理 |
| --- | --- | --- |
| CitationsWebSearchResultLocation | 2426 | 校验 type、url、cited_text、encrypted_index |
| ServerToolUsage | 4121 | 读取 web_search_requests；缺失为 null |
| ServerToolUseBlock | 4131 | 使用 ID 与结果的 tool_use_id 精确关联 |
| WebSearchResultBlock | 5213 | 识别 url、title、page_age、encrypted_content |
| WebSearchToolResultBlock | 5380 | 识别结果块与所属请求 |
| WebSearchToolResultBlockContent | 5386 | 原生联合类型为错误对象或 WebSearchResultBlock 数组 |

`{results: [...]}` 等非标准包装仅生成安全结构摘要并标记未知结构，不推测解包，也不转换成空结果。数组内的错误对象会被明确报告为工具错误及非标准结构。

## 诊断字段

| 字段 | 含义 |
| --- | --- |
| modelCallSucceeded | 收到 Messages assistant 响应结构；不等于搜索成功 |
| modelResponseComplete | 最后一轮 stop_reason 为 end_turn |
| stopReason / stopReasons | 最后一轮／各轮停止原因；缺失为 null |
| contentBlockTypes | 出现的 block 类型，未知类型值使用安全占位符 |
| toolUseRequestCount | 不同原生 web_search 工具请求 ID 的数量 |
| toolResultBlockCount | 所有 web_search_tool_result 块数量，包含孤立结果 |
| matchedToolResultCount | 能用 tool_use_id 关联请求的结果块数量，不等于成功执行数 |
| recognizedResultCount | 匹配结果块中识别到的 web_search_result 条目数；包含无效 URL 条目 |
| sourceUrlCount | 上述条目中去重后的合法 HTTP(S) URL 数量 |
| rawCitationCount | text.citations 原始条目数 |
| nativeCitationCount | type 为 web_search_result_location 的条目数 |
| matchedCitationCount | URL 与来源精确对应且原生必需字段齐全的引用数 |
| citationCount | 继续通过原有引用校验的引用数；不按 URL 去重 |
| nativeSearchRequestCount | 各轮 usage.server_tool_use.web_search_requests 的总和；任一轮缺失或非法则为 null |
| parseWarnings | 固定代码形式的失败原因与解析警告 |
| tools | 每个请求的别名 ID、工具名称、匹配状态、结果类型／数量、是否包含错误及安全错误代码 |
| blockSummaries | 消息／block 序号、类型、字段名、字段数量、数组长度与有限深度结构 |
| sourceUrlSamples | 最多 10 个脱敏样本；完整来源数量看 sourceUrlCount |

原生 usage 的零值保持为 0，绝不通过工具块推算。多轮缺少 usage 时不把已知部分伪装成完整统计。

## 状态与判定

正常路径：`NOT_REQUESTED → REQUESTED → RESULT_RECEIVED → SOURCES_FOUND → VERIFIED`。同步请求完成后返回最终状态，`stateHistory` 保留已识别阶段。

| 状态 | 判定 |
| --- | --- |
| NOT_REQUESTED | 没有请求实时搜索，或 Smoke 使用了缓存响应 |
| REQUESTED | 请求了搜索，但没有返回原生工具请求；不得 PASS |
| RESULT_RECEIVED | 识别到匹配结果，作为处理阶段记录 |
| MISSING_TOOL_RESULT | 任一已发出的搜索请求缺少匹配结果 |
| EMPTY_RESULTS | 结果结构合法，但没有有效来源 URL |
| TOOL_ERROR | 结果明确包含原生工具错误，或识别到错误字段 |
| UNSUPPORTED_RESPONSE_SHAPE | 未知结构、孤立结果、不完整原生来源结构或被 Provider 拒绝的响应 |
| SOURCES_FOUND | 找到了来源，但缺少有效引用或模型尚未正常结束 |
| VERIFIED | 至少一个匹配的原生结果、有效来源、通过原有规则的对应原生引用，且所有工具请求均有结果、没有工具错误、最终正常结束 |

同时出现多个问题时，最终错误优先级为：工具错误 → 未知结构 → 缺失工具结果。其他问题仍保留在 parseWarnings 与 tools 中。

`VERIFIED` 表示搜索来源与引用的协议级验证通过，不等于所有返回网页均可作为证据，也不等于法律效力、适用范围或决策已获审核。被拒绝的引用不进入业务层，仍由原有 EvidenceValidator 和中国证据政策继续验证。至少一条合格引用可以通过，其余不合格条目保留拒绝原因。

## 来源与引用验证

1. 来源 URL 必须为有效 HTTP(S)，拒绝空值、非网页协议及带用户名密码的 URL。
2. 原生引用必须是 web_search_result_location，具有有效 URL、非空 cited_text 和 encrypted_index。
3. 引用 URL 必须精确出现在匹配搜索结果中；内部不删除查询参数来制造匹配。
4. 继续使用原有 allowedURL 与 extractCitations，保持 HTTPS、域名白名单、端口及引用位置校验。
5. 交付到 EvidenceResearchService 的引用必须通过上述门槛。仅有 URL 或模型正文中的网址不能替代原生引用。

明确输出 CITATION_MISSING、CITATION_URL_MISMATCH、INVALID_SOURCE_URL、SEARCH_RESULT_EMPTY、UNKNOWN_CITATION_TYPE；缺少原生必需字段另记 CITATION_MISSING_FIELDS。工具未使用、未知包装、孤立结果与工具执行错误也都有固定警告。

真正空数组继续进入原有“证据不足”的处理，搜索状态为 EMPTY_RESULTS；未知结构直接失败，不能冒充合法空结果。缓存仍由 EvidenceResearchService 返回 cacheStatus: cached、response: null；Smoke 的缓存防护也不允许缓存成为 VERIFIED 或实时搜索 PASS。

## 续接与隐私

pause_turn 沿用现有有界续接逻辑，下一轮完整传回原 assistant content blocks，不重建或删除 encrypted_content、encrypted_index、签名及其他 block 字段。达到续接上限输出 CONTINUATION_LIMIT_REACHED，保持未验证状态。模型标识不合格或最终文本无效时，即使块看似包含搜索结果也不能 PASS。

默认生产诊断不保存原始响应、正文、查询文本、原生引用摘录、加密数据、真实 ID、请求头或异常原始消息。Phase 2.3.6 唯一例外是显式开启的 Smoke-only 模式：脱敏且限长的 queryText 仅进入本地 Smoke 产物，控制台和共享状态缓存均移除它。工具与响应 ID 为同一报告内稳定别名，分别带 toolIdsAreAliases 与 responseIdsAreAliases 标识。通用块摘要仍使用字段白名单；新增外层摘要只保留安全字段名和类型，不保存未知值，细则见 Phase 2.3.6 文档。未知类型与错误代码保留安全占位符。通用摘要上限仍为 40 个块、每对象 30 个字段、数组前 4 项、深度 2、50 个工具、100 个警告。

URL 日志移除查询参数和 fragment，并进一步隐藏路径。已知公共来源保留白名单域名，未知域名使用占位符，最多 10 个脱敏样本。日志中的 citationURLs 已是脱敏样本，citationURLsAreRedacted 为 true；精确 URL 仅用于内存中的业务校验。

## Smoke 输出与后续授权测试

`npm run test:ai:smoke:search` 仍是原有的手动真实搜索入口。本轮没有运行它。下次获得真实调用授权后，脚本会写入 `artifacts/phase2-3-2/real-search-smoke-<timestamp>.json`，不会覆盖之前的真实 PARTIAL 报告。

输出分别展示：模型响应成功、请求数、原始／匹配工具结果数、可识别网页数、有效来源数、合格引用数、最终搜索状态。旧 searchCalls 仅作为请求计数兼容字段。

搜索 Smoke：VERIFIED 且实际输出注解通过原有校验才 PASS；明确工具错误为 FAIL；模型有响应但来源或结构不充分通常为 PARTIAL；缺少配置或未取得可用模型响应则 BLOCKED／FAIL。任何抛出的 Provider 错误都不能成为 PASS。

本轮只生成 `artifacts/phase2-3-2/mock-diagnostics.example.json`。其中 diagnosticSource 为 MOCK、realAPI 为 false。Mock PASS 不证明 OpenAI Next 网关能够完成外部搜索。

仍待真实调用确认：网关是否接受并转发 web_search_20250305、是否实际执行搜索、实际结果／引用形状、原生 usage 字段是否存在，以及是否需要 pause_turn 续接。本次没有足够的新证据把问题归因到网关或宣称已修复其搜索执行能力。
