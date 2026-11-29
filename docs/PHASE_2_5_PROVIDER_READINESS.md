# Phase 2.5 Provider 就绪检查

本地实现与Mock验证结果见test-summary.json；真实服务仍为BLOCKED/NOT_TESTED。本轮没有真实Claude调用，没有运行真实Smoke，没有登录服务商账户或发送支持请求。

保持 `openai-next-anthropic`、`claude-sonnet-5-5`、`https://api.openai-next.com/v1/messages` 及现有Bearer认证。沿用服务端OPENAI_NEXT_API_KEY，不需要新增检索密钥，不读取或修改.env。

45000ms SDK fetch时限保持不变。生产officialClient明确retryLimit=0。受控pause_turn续接保留原协议和上限，不等同于失败重试。JSON、模型标识、原生搜索结果及引用解析未绕过既有校验。

TransportDiagnostic原有的请求关联、HTTP状态及安全摘要保留。本阶段修正总期限signal被误分类为用户取消的风险：AbortError为用户取消，TimeoutError为DEADLINE并分类timeout；SDK自身timeout独立记录。发送前取消保留历史直接调用的兼容错误代码，诊断仍能识别零次fetch与取消。

网络abort监听延续到响应正文解析结束，随后清理，避免收到响应头后再取消却没有记录。定制传输忽略signal产生的迟到结果仍拒绝。并发请求诊断通过独立异步上下文隔离；HTTP出口只允许既定字段，不传任意异常对象。

HTTP 408/429/500/502/503/504继续区分；缺少HTTP、request ID、usage时不伪造。输入/输出tokens缺失保持未知，计费保持UNKNOWN。原生搜索合法空结果为EMPTY_RESULTS，业务证据不足，不包装成VERIFIED。

历史唯一真实请求：2026-11-29 13:26:03北京时间，45161ms本地timeout，无自动重试/搜索/审批/执行。网关是否收到、转发、完成及是否产生tokens/费用均未获得证据；状态BLOCKED_EXTERNAL_PROVIDER_LOGS。Mock通过不能反向补齐旧日志。

服务商查询材料在 `docs/GATEWAY_SUPPORT_REQUEST.md`，只准备、不发送。下一次真实联调须由人工另行授权：先核对旧账单/请求ID，再用一个冻结快照、零自动重试、一条逻辑请求，保留脱敏关联编号、HTTP状态、阶段、usage和验证结果。不得为确认旧计费而重发模型请求。
