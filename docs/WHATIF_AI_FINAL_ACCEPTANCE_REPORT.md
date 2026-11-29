# WhatIf AI 最终验收：PARTIAL

本次已达到失败停止条件，冻结新增功能；不再发起真实请求，不再开新阶段。

## 工程与改动
保留所有既有未提交成果，基线见 artifacts/final-acceptance/baseline-hashes.json。本次生产代码仅修改 server/ai/DecisionSynthesisService.ts：删除System Prompt内重复的完整Schema，只保留output_config.format中由Zod生成的唯一机器契约；保留difficulty精确拼写提示、严格Schema和全部业务验证器。README如实更新限制。没有修改引擎、PDF、知识库、.env或旧测试断言。

## 真实UI验收
用户可见内置浏览器启动210人场景，推进至模拟43秒后暂停（暴雨已触发，同时存在后续餐饮延迟事件）。进入AI分析页，本地知识库模式，仅点击一次真实分析。requireLive=true/localDemo=false。使用既有服务及路由的验收装配，文件账本限制一次模型请求，禁止执行端点。
- HTTP200，实际模型claude-sonnet-5-5。
- Messages=1，fetchAttempts=1；SDK重试0、续接0、搜索0。
- Provider耗时68914ms；服务端68943ms。
- 输入60010、输出6430、总66440Token。
- 响应ID msg_011CfWTtzA1ummY01HI1gLaq。
- 原始Messages响应和真实SDK序列化请求均已保存，未保存Authorization头。
- JSON可解析，但Zod返回23项问题：缺少情况摘要、方案、推荐、证据ID等必填字段，status/confidence非法，引用/推理包含未知字段。完整问题见schema-validation.json。没有修改返回字段，直接拒绝。
- 输入证据检索与核验完成；输出引用、方案、推荐和审批入口因Schema失败未到达。审批0，执行0。
- 浏览器明确显示invalid_output、失败标题、Schema路径、HTTP、model、usage及响应ID，没有LIVE_AI成功。不点击重试。

## 协议及Token
真实wire-request.json包含output_config.format和完整Schema，证明本地未遗漏字段，但网关返回仍不符合约束，无法确定网关过滤或模型执行的内部原因。
本次max_tokens6500、reported output_tokens6430；历史9768差异仍未解释，不能认定计量错误。原始content类型及stop_reason见provider-request-audit.json。
删除重复Schema后本次实际输入60010，比上轮70482少10472（约14.9%）；快照不同，不能全归因于代码优化。仍未达到两万目标。没有截断原文，分项字节及粗估见token-budget-report.json，粗估不是准确Tokenizer或实际usage。

## 工程回归与安全
请求前全部699项测试通过，typecheck、build、demo:build通过；请求后再次执行完整回归，日志保留。没有新增测试，因为本次只移除重复契约调用，原契约/Schema测试保持。
临时API及Vite已停止。没有推送或改写Git历史。本轮安全扫描脚本未生成完整结果，security-audit.json明确标记INCOMPLETE；此前扫描记录仍保留，不冒充本轮扫描成功。不能宣称全面历史无泄漏。

## 分项结论
- 工程回归：PASS。
- 真实Provider传输：PASS。
- 真实AI结构化结果：FAIL。
- 输入证据：PASS；模型引用：NOT_REACHED。
- 决策：NOT_REACHED。
- 人工审批入口：NOT_REACHED。
- FINAL_ACCEPTANCE：PARTIAL。

## 文件
本次修改：server/ai/DecisionSynthesisService.ts、README.md。
新增：本报告、artifacts/final-acceptance/内基线/真实请求响应/诊断/Schema错误/Token统计/安全扫描/测试构建日志及验收辅助脚本。旧失败记录不覆盖。

## 运行
本地演示：npm.cmd run demo:build；npm.cmd run demo。
普通开发：npm.cmd run dev。需持有者确保服务端模型配置正确；本次真实预算已耗尽，不再自动点击模型分析。真实输出仍不满足验收，不能将本地演示成功当作真实成功。
