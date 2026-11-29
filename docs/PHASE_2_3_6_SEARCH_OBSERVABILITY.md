# Phase 2.3.6：搜索查询与网关响应可观测性

日期：2026-11-28。本轮仅实现诊断、Mock 测试与构建，未执行真实 API 或读取真实密钥，未修改 .env。下一次真实测试须等待人工审核授权。

## 查询提取依据与历史限制

已检查当前 SearchDiagnostics、Provider、Smoke 模块及脚本、旧测试、SEARCH_OBSERVABILITY 文档和两份真实报告：

- artifacts/phase2-3-2/real-search-smoke-2026-11-28T07-05-19-470Z.json：结果长度 1、0，来源 1，引用 0。
- artifacts/phase2-3-2/real-search-smoke-2026-11-28T07-33-33-652Z.json：结果长度 0、0，来源 0，引用 0。

两份历史报告没有 input 值、query 文本或原始外层字段名，**本轮仍无法恢复四条历史 query，也不能确定 redacted_field_1 的原始名字**。历史文件保持原样，没有用新 Mock 内容补写历史。

当前安装 SDK 的 resources/messages/messages.d.ts 中：

- ServerToolUseBlock.input 为 unknown；SDK 没有把原生 web_search 的 input.query 声明成必需字符串。另一个带 query: string 的 BrowserFindInput 属于浏览器查找工具，不能拿来证明网页搜索的输入 schema。
- WebSearchToolResultBlock 的标准外层字段为 caller、content、tool_use_id、type；caller 是标准字段，不是错误。
- Caller 的安全 type 枚举为 direct、code_execution_20250825、code_execution_20260120。
- WebSearchToolResultBlockContent 为原生错误对象或网页结果数组，空数组结构合法。
- SDK LogLevel 支持 off；显式捕获 Smoke 查询时关闭 SDK 日志，避免调试日志输出原始块。

因此采用运行时检查：仅当实际 server_tool_use.input 为对象、且拥有 query 字段时，检查该值；**只把字符串作为可记录的 query**。没有搜索用户提示词、嵌套替代字段、自动生成 query、强制字符串化或类型断言兜底。queryExtractionPath 记录实际命中的 input.query；这不宣称网关保证该字段存在。

## 查询诊断字段

每个 tools 条目继续使用现有 tool_use_id 别名和 tool_name，并新增：

| 字段 | 含义 |
| --- | --- |
| queryPresent | 实际 input 对象是否拥有 query 字段 |
| queryType | string、number、object、array、null 等；字段缺失为 missing |
| queryLength | 实际原始字符串的 JavaScript UTF-16 长度；缺失／非字符串为 null |
| queryRecordedLength | 最终保留的脱敏查询文本长度；生产模式不保留文本，值为 0 |
| queryEmpty | 字符串经 trim 后是否为空；缺失／非字符串为 null |
| queryTruncated | 在 Smoke 中原始或脱敏后文本是否超过 512 长度上限 |
| queryRedacted | Smoke 文本是否经过敏感内容或控制字符替换 |
| queryText | 仅显式 Smoke-only 模式、实际字符串 query 才出现 |
| duplicateQuery | 同一逻辑调用内，之前的其他请求是否已有规范化相同 query |
| queryParseWarning | MISSING_QUERY、INVALID_QUERY_TYPE、EMPTY_QUERY，或 null |
| queryExtractionPath | 实际命中时为 input.query，否则 null |

重复比较仅在内存中对字符串执行 NFKC、trim、连续空白折叠和转小写；第一条为 false，后续相同条目为 true。不修改原始查询，不合并或取消工具调用，不改变 searchCalls。空查询不作为重复查询。

记录长度上限固定为 512 UTF-16 单位；截断仅作用于脱敏诊断副本，不截断原请求或续接块，并避免留下半个代理字符。敏感替换可能改变文本长度，所以同时保留原始长度和最终长度；超过上限产生 QUERY_TEXT_TRUNCATED。查询缺失、类型异常、空查询与重复只产生诊断，不替代原有来源／引用验证。

## Smoke-only 隐私边界

默认 includeSmokeQueryText 关闭，queryTextMode 为 disabled。所有生产调用仍只得到查询存在性、类型、长度等元信息，不含 queryText。

只有手动 runProviderSmoke 的搜索路径显式创建带 includeSmokeQueryText: true 的 Provider，queryTextMode 才是 smoke-only。开关为实例参数，不新增环境变量或网关 API 参数。测试的注入 Provider 需要同样明确开启才会捕获文本。

保护措施：

1. 对查询副本替换已由当前客户端持有的密钥值，以及常见 Authorization、Bearer、Basic、密钥赋值、令牌、邮箱和长号码模式；不额外读取环境变量。规则是有限脱敏，不尝试保存完整敏感响应。
2. queryText 只写到本地 Smoke JSON。scripts/smoke-provider.ts 在控制台序列化前递归移除 queryText，包括顶层 tools 与嵌套 searchDiagnostics 两份数据。
3. Provider 共享状态缓存也保存移除 queryText 的副本；状态接口不暴露查询文本。启用捕获的 Smoke SDK 实例使用 logLevel: off。
4. 不保存完整请求头、认证值、正文、原生引用摘录、thinking、加密内容、签名、原始响应或完整错误消息。继续使用工具和响应 ID 别名。
5. 未知字段仅保留安全名称和类型。名称须为最长 64 的普通标识符，并通过敏感名称与值过滤；可疑名字用 redacted_field_N 代替。未知字段值从不保存，错误类型／码只允许固定安全枚举或占位符。

本轮没有用真实密钥验证脱敏；所有隐私测试只使用明确的假密钥和 Mock 数据。

## 外层结果诊断

新增顶层 toolResults。每个结果条目也关联到对应 tools[n].results，字段如下：

| 字段 | 含义 |
| --- | --- |
| resultIndex | 本次逻辑调用中原生结果块的序号 |
| matchedRequestAlias | 按 tool_use_id 精确匹配的请求别名；孤立结果为 null |
| resultOuterFieldNames / resultOuterFieldTypes | 最多 32 个安全字段名与值类型，不记录值 |
| callerPresent | 是否实际存在 caller 字段 |
| callerType | SDK 安全枚举、unknown_caller 或 null |
| callerShape | caller 的结构类型、字段数量及最多 16 个字段类型；不保存 tool_id 值 |
| outerErrorDetected | 是否实际命中支持的明确错误信号 |
| outerErrorType / outerErrorCode | 固定安全错误枚举；未知为 unknown_error_type / unknown_error_code |
| outerErrorFieldNames | 参与外层错误诊断的保留字段名 |
| outerUnknownFieldNames | 不属于四个 SDK 标准外层字段的安全字段名 |
| resultContentLength | content 为数组时的真实长度；非数组为 null |
| resultItemTypes | 数组条目类型的去重安全摘要，最多 16 种；未知为 unknown_type |
| recognizedSourceCount | 匹配结果中识别到的 web_search_result 条目数 |
| sourceUrlCount | 匹配结果中有效、去重后的 HTTP(S) 来源数量 |

未知外层字段产生 OUTER_UNKNOWN_FIELDS_PRESENT；**存在额外字段本身不改变结果状态**。caller 存在、缺失或未知枚举也不会单独产生工具错误。Mock 已证明标准 caller 会显示字段名与结构，但没有新真实响应能证明历史 redacted_field_1 就是 caller。

外层诊断最多保存 50 个结果，每个请求最多保存 50 个结果摘要；原始匹配数、识别结果数和累计 content 长度继续遍历所有结果计算，不会因摘要限长而少计。超过摘要容量记录 DIAGNOSTIC_RESULTS_TRUNCATED。通用块摘要和原有 URL 脱敏规则保持原先的容量限制。

## 明确错误与状态分类

在原生 content 内错误检测之外，新增检查实际出现的保留错误信号：非空 error 内容、非空 errors 数组、error_code、error_type、is_error: true、success: false、status 为 error / failed / failure，或 400–599 的数字 status_code。这是本地对明确失败信号的识别规则，**不宣称实际网关一定采用这些扩展结构**。未知错误类型／码只留下安全占位符，不把任意上游字符串当成安全枚举输出。

| 输入依据 | 最终分类 |
| --- | --- |
| 已匹配且合法空数组，没有明确错误 | EMPTY_RESULTS |
| 原生错误或外层明确失败信号，即使 content 为空 | TOOL_ERROR |
| 请求缺少匹配结果 | MISSING_TOOL_RESULT |
| 无法识别的 content 包装／数组结果类型 | UNSUPPORTED_RESPONSE_SHAPE |
| 有效来源存在，但原生引用不充分或尚未正常结束 | SOURCES_FOUND |
| 来源、真实结果、原生引用与既有严格门槛全部通过 | VERIFIED |

同时存在错误、未知结构和缺失结果时，保持原有优先级：工具错误 → 未知结构 → 缺失结果。孤立结果仍不按顺序猜测关联。未知字段和合法空数组不能独自触发 TOOL_ERROR；零来源不能 VERIFIED。网关若把错误完全转换为空数组、或使用尚未识别的任意字段，仍无法仅凭本地报告证明其内部执行情况。

EvidenceValidator、EvidenceResearchService、决策与人工审批流程均未改动。引用类型、URL 对应关系、cited_text、encrypted_index 和既有校验门槛保持不变。查询诊断不会把模型知识、普通 URL 或缓存变成实时证据。

## 多请求关联及指标语义

按实际请求 ID 建立原有映射，输出仍为 tool-1、tool-2 等别名；结果用 tool_use_id 精确查找，不依赖块排列顺序。tools[n] 增加 results、resultContentLength、recognizedSourceCount、sourceUrlCount。

请求级 resultContentLength 是该请求匹配数组长度之和；缺失结果或某个结果 content 不是数组时为 null。来源在请求内去重；顶层 sourceUrlCount 仍在整个调用内去重，不能直接相加当成新的顶层语义。

searchCalls / toolUseRequestCount 继续统计不同 ID 的工具请求数量，绝不表示成功搜索次数。matchedToolResultCount 仍是匹配块数；同一个请求返回多个块时可以大于请求数。pause_turn 继续原样传回完整 assistant blocks，并跨轮关联请求；没有增加强制续接或额外真实请求。

## 修改文件与验收

| 文件 | 修改 |
| --- | --- |
| server/ai/SearchToolDiagnostics.ts | 新增查询摘要、外层结构／错误摘要与文本移除工具 |
| server/ai/SearchDiagnostics.ts | 接入逐请求和逐结果诊断，保留统计语义和严格状态机 |
| server/ai/OpenAINextAnthropicProvider.ts | 默认关闭捕获；Smoke 显式开关、SDK 日志关闭、状态缓存去文本，保留续接 |
| server/ai/providerSmoke.ts | 显式启用搜索 Smoke 捕获并输出新诊断字段 |
| scripts/smoke-provider.ts | 本地产物与控制台隐私分离，新的报告目录为 artifacts/phase2-3-6 |
| tests/search-query-gateway-observability.test.ts | 新增 Mock 测试 |
| tests/search-observability.test.ts | 仅把一条旧工具对象的精确整体断言改为属性匹配，以容纳新增字段；原断言内容和全部用例保留 |
| docs/SEARCH_OBSERVABILITY.md | 增加本阶段入口及更新隐私边界说明 |
| docs/PHASE_2_3_6_SEARCH_OBSERVABILITY.md | 本文档 |

测试结果、完整日志和 Mock 示例位于 artifacts/phase2-3-6。基线为 30 文件 / 268 项；新增 Mock 覆盖查询的正常、缺失、错误类型、空值、限长、代理字符边界、重复与不同查询、多请求乱序匹配、重复结果及摘要上限、caller 正常／缺失／未知、外层错误／未知字段／错误加空结果、合法空结果、未知结构／条目、生产文本隔离、假密钥和认证文本脱敏、thinking／加密内容／签名隔离、Smoke 异常路径和 pause_turn。

原 268 项未删除；只有上述一条断言适配新增的诊断字段。未修改前端、Phaser、210 人场景、证据验证业务、人工审批或依赖与构建配置。历史真实报告的哈希保持一致，范围核对见 scope-verification.json。

| 实际检查 | 状态 | 结果与证据 |
| --- | --- | --- |
| 修改前完整基线 | PASS | 30 文件，268/268，22.40 秒；baseline-tests.log |
| 原 268 项回归 | PASS | 全部保留并包含在最终完整执行中；一条整体对象断言适配新增字段 |
| 新增纯 Mock | PASS | 新文件 40 项（包含参数化用例），包含在最终 308 项中 |
| 最终完整回归 | PASS | 31 文件，308/308，26.03 秒；final-tests.log |
| TypeScript | PASS | npm run typecheck，退出码 0；typecheck.log |
| 前后端生产构建 | PASS | 原 Vite 配置及原 esbuild 参数，退出码 0；build.log，dist-server/index.js 生成 |
| 新 Mock JSON | PASS | mock-search-diagnostics.json，MOCK / realAPI: false |
| 真实 API 兼容性 | 未执行 | 本轮禁止调用，等待授权；不能用 Mock PASS 宣称网关已修复 |

为避免读取真实密钥，测试和构建将子进程 OPENAI_NEXT_API_KEY 置空、DOTENV_CONFIG_PATH 指向不存在的隔离文件，沿用原配置的隔离 Vite envDir。执行的是 npm run typecheck 及 artifacts/phase2-3-2/build-isolated.mts，后者保持现有生产构建选项，仅关闭环境文件发现。Vite 完成 2388 模块构建，16.91 秒；仍有原有 Zod 注释和大 chunk 提示，不影响退出码。本轮未调整前端分包。

## Mock 产物与下一次真实测试

新的本地示例：artifacts/phase2-3-6/mock-search-diagnostics.json。notice 明确为 MOCK ONLY，diagnosticSource: MOCK，realAPI: false；包含两个实际 Mock query、乱序可关联的结果指标，以及合法空结果与外层错误两种独立案例。它不能证明真实网关兼容性。

本轮未运行下面的真实命令。**人工审核并明确授权之后**，在项目根目录只主动执行一次：

```powershell
npm run test:ai:smoke:search
```

新真实报告保存到 artifacts/phase2-3-6/real-search-smoke-<timestamp>.json。控制台报告不含 queryText，应在本地 JSON 中核对每条 query 的存在性、类型、原始／记录长度、文本、重复标记，以及对应结果的 caller、外层字段、错误信息和 content 长度。模型、原生搜索工具、提示版本和域名限制均保持现状。

若仍得到空数组，应保留 EMPTY_RESULTS / PARTIAL，不强行续接或自行重试。若存在明确外层错误，则应为 TOOL_ERROR。下一次结果只能说明该次响应，仍需区分查询质量、域名召回、搜索后端波动和网关转换。没有新的真实调用，无法恢复历史 query、确定历史未知字段名，或确认网关是否隐藏了错误、稳定支持原生引用。
