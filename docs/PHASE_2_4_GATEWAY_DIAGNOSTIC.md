# Phase 2.4 网关超时诊断

审查日期：2026-11-29（北京时间）。状态：PARTIAL；外部证据为 **BLOCKED_EXTERNAL_PROVIDER_LOGS**。本轮没有调用真实 Claude、没有执行任何真实 Smoke、没有读取密钥或修改 `.env`。

## 已保存的事实

旧请求开始于 `2026-11-29T05:26:03.193Z`（北京时间 13:26:03.193）。模型 `claude-sonnet-5-5`，Provider `openai-next-anthropic`，Bearer 认证，`POST https://api.openai-next.com/v1/messages`。一次逻辑请求，重试零次、续接零次、搜索零次。本地等待 45161ms，错误分类 timeout；未返回完整模型响应、HTTP 状态、上游错误类型、请求编号或 usage。没有产生审批或模拟执行。

复核输入为 `artifacts/phase2-4-final/real-ai-attempt.json`、`real-ai-result-original.json`、`real-ai-result.json` 和 `real-smoke.log`。这些文件原样保留，不能把本轮 Mock 诊断补写成旧请求实际观测值。

## 超时边界与能确认的程度

`OpenAINextAnthropicProvider.ts` 的 SDK timeout 为 45000ms；决策服务的整体期限为 120000ms，前端期限为 135000ms。45161ms 与 SDK 时限吻合，是最有力的本地代码路径推断，但旧记录没有保存原始异常类型或计时器触发事件，因此不能排除底层连接超时被同一 SDK 包装的可能。

已检查实际安装的 `@anthropic-ai/sdk`，并非套用网上示例：

- `node_modules/@anthropic-ai/sdk/client.mjs` 的 `makeRequest` 将外部 signal 传给请求；`fetchWithTimeout` 通过内部 AbortController 将取消传入底层 fetch。
- 该文件约 793 行起的 `timedFetch` 只包围底层 fetch，收到响应头后清理计时器；请求准备、中间件及后续正文解析不在这段 45 秒计时器内。
- `node_modules/@anthropic-ai/sdk/internal/parse.mjs` 随后调用 `response.json()`，在解析完成或失败后释放 signal 监听器。因此 45 秒不是整个非流式请求的统一上限；正文阶段仍受业务总体 signal 约束。
- SDK 对网络 Abort/超时文本可能统一抛出 `APIConnectionTimeoutError`；这个名称本身不能定位 DNS、TCP/TLS、排队、推理或响应传输。
- SDK 的 `_request_id` 为非枚举字段，不能指望普通 JSON 序列化自动保留。现在在 fetch 边界只读取允许的 request-id/x-request-id，拒绝敏感值，不记录全部响应头。

旧请求是否真的触发网络取消：静态链路支持取消，Mock 已验证传播；**旧调用没有取消事件日志，无法追认**。本地 abort 也不保证网关或 Claude 中止、回滚或不计费。请求可能在网关排队、推理中，甚至已完成但客户端没有收到完整响应。现有证据不能区分这些情形，也不能将根因归咎于服务商。

## 本轮增量修复

新增 `TransportDiagnostic.ts`，使用每次请求独立的异步上下文关联编号，统计 fetch 次数、HTTP 状态、允许的上游编号、响应编号、阶段、阶段内失败、取消观测、连接超时提示、usage 是否已知。它只保留受限字段，不保存消息正文、请求头、异常原文、thinking、signature 或 encrypted_content。诊断不写共享证据缓存；失败时作为安全结构传回业务错误，Smoke 报告构造函数也能保存该结构。

HTTP 408/429/500/502/503/504 分别保留真实上游数字。408/504 的业务分类为 timeout，429 为 rate_limit，其余为 provider_error；业务 HTTP 响应码与上游 HTTP 状态不混淆。收到 200 后 JSON 损坏则记录 headers_received/INVALID_RESPONSE，不冒充成功。

SDK 45 秒未延长。生产 `officialClient()` 明确关闭自动重试；历史 Provider 构造器的可选重试参数保留兼容性。pause_turn 续接协议保持原有受控上限，并不代表失败重试。手动取消经实际 fetch 后分类 cancelled；对于发送前已取消的历史直接调用，旧 timeout 代码保留兼容，诊断明确 CALLER_ABORT、fetchAttempts=0；业务取消流程仍使用 cancelled。

即使定制传输忽略 signal，解析后的迟到响应也会被拒绝。决策服务的取消状态、请求代次、快照校验、一次性审批及执行回执继续保留。失败不会自动转 Mock、发审批或执行引擎。

## 无法确认与后续处理

上游是否收到/转发/完成、排队/限流原因、实际请求 ID、tokens 与费用全部 **UNKNOWN / NOT_AVAILABLE**。未访问服务商账户，也未擅自发送支持请求。请使用 `GATEWAY_SUPPORT_REQUEST.md` 在账户侧查询这唯一旧请求；不应为判断计费而再次请求。新一轮真实验证需要另行审核，本轮在此停止。

机器可核对结果见 `artifacts/phase2-4-remediation/gateway-diagnostic.json`。本轮 Mock 通过并不证明真实网关可用。
