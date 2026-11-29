# Phase 3.1 真实 Claude 接入报告

## 结论：PARTIAL
工程最小修复与 Mock 回归通过；浏览器确实发出唯一一次真实请求，模型返回成功，但严格结构化输出失败，不能标记端到端 PASS。代码冻结，不启动后续功能阶段。

## 修改前状态
已有 Git 仓库，开始时 `.env.example` 已有修改，予以保留。基线哈希见 artifacts/phase3-1/baseline-hashes.json。基线 43 个测试文件、663 项测试全部通过，typecheck 和前后端构建通过。README 的真实调用 NOT_TESTED 文案未更改为成功。

## 配置与最小修复
复用原 Provider → EvidenceResearchService → DecisionSynthesisService → 严格 Schema/业务校验链路，没有平行决策系统。
新增 AI_REQUEST_TIMEOUT_MS：默认45000，允许45000至90000整数，非法值拒绝。构造函数签名与默认重试行为保持不变；生产 officialClient 原本 maxRetries=0，保持不变。整体服务期限120000，前端135000。
本轮进程读取到 AI_MODEL=GPT-6.1 Sol，与目标不符；仅对验收子进程覆盖为 claude-sonnet-5-5，没有覆盖用户 .env。服务端密钥存在，未展示全文。鉴权 Bearer，Messages /v1/messages，output_config.format 映射保持不变。Vite changeOrigin=false，保留 Origin 校验。

## 一次真实浏览器调用
通过127.0.0.1:5173产品界面启动演练，确认事件后暂停，进入AI决策页；使用真实浏览器捕获快照、本地知识库、requireLive=true、localDemo=false。一次点击真实分析按钮，没有点击重试、审批或执行。
验收专用服务只装配既有路由和决策服务，使用文件独占账本防止第二次请求，禁止搜索和执行。它位于忽略目录 artifacts，不改变生产启动默认值。使用内置浏览器独立于外部浏览器，未清除用户数据；未建立全新浏览器配置文件，不能宣称完整的浏览器配置隔离。
- 请求开始：2026-11-29T19:53:35.982Z
- 真实 Messages 请求：1；fetchAttempts=1；SDK重试0；续接0；搜索0。
- Provider耗时：61471ms；HTTP 200；模型 claude-sonnet-5-5。
- 响应ID：msg_011CfWT142oiwzxHIYPUtK3m；网关请求ID未提供。
- usage：输入66663，输出5728，总计72391。
- Provider接受完整响应（正常end_turn路径）；无超时。费用未查询，不能推算为零。

## 失败原因与诊断
原始文本以 ```json 开始，不是可直接解析的JSON。生产严格拒绝，浏览器收到502 invalid_output，显示“模型返回的内容不是有效决策 JSON，未应用任何操作。”
仅离线剥离围栏用于定位（不回灌生产、不接受结果），仍有20项Schema问题：缺少 situationSummary、assumptions、unknowns、causalHypotheses、decisionOptions、evidenceIds、limitations、mainRisks、monitoringIndicators、chainEvents；status/confidence值不合法；evidenceCitations及decisionReasoning存在未知字段；decisionReasoning缺少facts/rejectedAlternatives/revisitConditions/comparison。详见 schema-diagnostic.json。
现有请求已经发送JSON Schema，无法仅根据响应确定网关是否忽略约束。没有降低Schema、修补字段、补造引用或再发请求。
本地检索和输入证据验证已完成；模型输出引用逐字验证、方案/推荐校验未能到达。审批对话框没有验收成功，未自动执行。页面原有本地演示卡片仍明确标注本地演示，未伪装为LIVE_AI；标题仍显示“尚未请求AI分析”，是失败态文案不够准确的残余问题。

## 回归与安全
最终44个测试文件、676项通过（原663+新增13），typecheck、前端Vite、后端esbuild、demo:build均通过。只读decision smoke PREPARED，不计真实成功。demo启动health确认aiConfigured=false、searchConfigured=false。
未改模拟引擎、原始PDF、知识库manifest、原测试或审批标准。未新增依赖，未自动提交或上传GitHub。验收及演示服务器均停止。诊断脚本一次控制台重定向出现EPIPE，JSON文件已先完整写入；不影响真实请求或生产路径。

## 文件
生产修改：server/ai/config.ts；server/ai/OpenAINextAnthropicProvider.ts。
新增测试：tests/phase31-timeout.test.ts。
新增本报告与 artifacts/phase3-1 下验收记录、哈希、日志、临时验收脚本。modified-files.json列出哈希比较差异与交付文件。
.env.example保留既有模型配置，但最终安全扫描发现其中再次存在真实服务端密钥，已将该密钥替换为占位符；.env未改。README保持原文，不宣称成功。

## 运行方式
本地演示：npm.cmd run demo:build；npm.cmd run demo。
真实模式：确认服务端OPENAI_NEXT_API_KEY已有有效值，在启动终端设置 $env:AI_MODEL='claude-sonnet-5-5' 和 $env:AI_REQUEST_TIMEOUT_MS='90000'，然后 npm.cmd run dev。默认前端5173、后端3001。本轮预算已用尽，不再点击真实分析。
只有通过全部校验并显示LIVE_AI且实际usage/model齐全才算真实成功；本轮没有达到。后续任何新请求必须由持有者另行明确授权，不属于本轮冻结交付。
