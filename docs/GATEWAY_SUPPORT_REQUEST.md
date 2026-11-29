# OpenAI Next 旧请求查询材料（尚未发送）

目的：查询已经发生的一次请求的处理和计费情况，不重发请求，不生成新的模型任务。

| 已知字段 | 值 |
|---|---|
| 北京时间 | 2026-11-29 13:26:03.193 UTC+8 |
| UTC | 2026-11-29 05:26:03.193 |
| 模型 | claude-sonnet-5-5 |
| 接口 | POST https://api.openai-next.com/v1/messages |
| 本地等待 | 45161ms |
| 逻辑请求数 | 1 |
| 自动重试 / 续接 / 搜索 | 0 / 0 / 0 |
| 本地错误 | timeout |
| provider request ID | NOT_AVAILABLE |
| HTTP 状态 / 返回模型 | NOT_AVAILABLE / NOT_AVAILABLE |
| 输入 / 输出 tokens / 费用 | UNKNOWN / UNKNOWN / UNKNOWN |

请服务商按上述时间窗口和账户内调用记录确认：

1. 网关是否收到请求；对应 gateway/provider request ID 是什么？
2. 是否转发给 Claude？何时开始、何时结束？
3. 上游是否完成推理，是否存在排队、限流或转发失败？
4. 网关和上游各自 HTTP 状态、错误类别是什么？
5. 是否产生 input/output/cache tokens？是否计费，实际金额及账单条目是什么？
6. 本地连接在约 45 秒取消后，上游是否继续执行？是否支持可靠的取消传播？
7. 是否存在响应已完成但传输失败？能否提供脱敏生命周期记录？

不要在此文档或普通消息中粘贴 API Key、Authorization、请求头、thinking、signature、encrypted_content 或个人信息。如需身份确认，请由账户持有人在服务商正式控制台完成。

当前处理状态：**BLOCKED_EXTERNAL_PROVIDER_LOGS**。本地没有可证明收费或不收费的记录。本文件仅准备查询内容，未代用户提交，也未调用真实 API。


## Phase 2.5 后续查询约束

本阶段真实Claude请求为零；请仅查询上述旧请求，不重发。请服务商分别提供网关接收/转发/上游完成时间、HTTP状态、网关与上游Request ID、Input Tokens、Output Tokens、缓存tokens（如有）、账单条目/币种/实际金额，以及客户端取消后是否继续处理的脱敏证据。未知字段保持UNKNOWN或NOT_AVAILABLE。由账户持有人在官方控制台发起查询；本文件未发送，不含密钥，不要求额外搜索服务密钥。任何新一次真实联调需要人工另行授权。
