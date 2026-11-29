# Claude结构化输出最终诊断：BLOCKED

## 结论
客户端已将当前业务Schema正确转换并发送，但约束在真实响应上未生效。无法由现有材料证明网关是否支持、转发或执行了该Schema，也无法证明实际模型收到有效约束。根因尚不能唯一定位，本轮不修改生产逻辑，避免无依据修复。真实API/搜索/审批/执行/推送均0，等待人工审核。

## 原始证据
直接解析 artifacts/final-acceptance/wire-request.json 和 raw-messages-response.json，而非依赖报告摘要。原始响应SHA256、全文解析结果、请求完整Schema/System Prompt均保存于本轮audit文件。SDK1.14.0类型定义messages.d.ts确认JSONOutputFormat及output_config参数。
请求POST /v1/messages，model claude-sonnet-5-5，max_tokens6500，output_config.format.type=json_schema；实际捕获Schema与当前providerSchema(z.toJSONSchema(DecisionDraftV2Schema))逐字JSON比较一致。未捕获历史headers，不能把现行Bearer实现当作历史头抓包证明。
响应end_turn，只有text块，没有thinking块；input60010/output6430，cache creation/read均0。文本8072字符/12316 UTF8字节。当前6430未超过6500，历史9768的统计原因无法从本次响应推断。

## 重要更正：不是23个独立问题，更不是两个错误枚举值
23项是Zod issue条目，包含多个问题的聚合。根级status和confidence实际均缺失（undefined），并非返回了某个非法枚举字符串。confidence叙述被错误放在decisionReasoning下。推荐字段位于comparison对象内，不在权威Schema要求的根级位置。facts返回字典而非{field,value}数组。模型实际上创建了另一种输出结构。

|序号|路径|实际/原因|期望与必填|
|--|--|--|--|
|1|status|缺失，Zod报invalid_value|必填枚举ready/insufficient_context/insufficient_evidence/human_review_required/failed|
|2|situationSummary|缺失|string，必填|
|3|assumptions|缺失|array，必填|
|4|unknowns|缺失|array，必填|
|5|causalHypotheses|缺失|array，必填|
|6|decisionOptions|缺失，内容另放comparison.options/executableActions|array，必填|
|7|recommendedOptionId|根级缺失，comparison内为null|string或null，必填|
|8|recommendationRationale|根级缺失，comparison内存在|string，必填|
|9|evidenceIds|缺失|array，必填|
|10|limitations|缺失|array，必填|
|11|mainRisks|根级缺失，误放decisionReasoning|array，必填|
|12|monitoringIndicators|根级缺失，误放decisionReasoning|array，必填|
|13|chainEvents|根级缺失，误放decisionReasoning|array，必填|
|14|confidence|根级缺失；推理对象内为中文叙述|low/medium/high，必填|
|15|evidenceCitations.0|含未知claim对象|严格引用对象，禁止claim|
|16|evidenceCitations.1|含未知claim对象|同上|
|17|evidenceCitations.2|含未知claim对象|同上|
|18|decisionReasoning.facts|object：simulationTime等现场键|必填array，每项field/value|
|19|decisionReasoning.rejectedAlternatives|缺失|必填array|
|20|decisionReasoning.revisitConditions|缺失|必填array|
|21|decisionReasoning.comparison|缺失；根级comparison为另一结构|必填array|
|22|decisionReasoning|未知mainRisks/monitoringIndicators/chainEvents/confidence|严格对象|
|23|$|未知schemaVersion/simulationId/snapshotVersion/contextHash/evidenceVersion/comparison/executableActions/offlineManagementSuggestions/unavailableFields|严格根对象|

schema-errors-23.json对每一项保存完整实际值、实际类型、期望Schema、required、原因与可能修复位置。缺失值显式[ABSENT]，不补造。位置错误仅作诊断，不搬移字段、不修复模型结果。

## A–E归因
A 客户端遗漏或映射错误：捕获body与当前转换Schema一致，排除这类遗漏；不排除捕获点之后的网络/网关行为。
B 网关不支持：未知。公开首页仅登录，未取得目标模型兼容性文档。不能把缺少公开文档等同不支持。
C 不兼容Schema：11对象全部additionalProperties=false，0可选参数、2联合类型、最大遍历深度7，无$ref/循环。低于官方24可选、16联合显式限制；内部编译复杂度和网关自己的支持范围未知。
D 模型收到约束仍违背：未知，缺少网关内部转发与grammar执行记录，不能证明前提。
E Prompt冲突：机器Schema唯一，没有第二套字段定义。自然语言中facts没有全限定路径，有歧义但不足以认定因果；输入DecisionContext携带绑定字段，输出误复制到根级，但这是相关性，不证明Prompt诱导为根因。没有证据支持改Prompt就必然解决。

## 官方协议核对
https://platform.claude.com/docs/en/build-with-claude/structured-outputs
页面说明output_config.format、对象键必须列举、additionalProperties=false、SDK将不支持数值/长度约束移入description并在本地验证。拒绝与max_tokens会造成异常输出；本次end_turn排除这两种标记。官方文档还说明enum大小写可能不保证，但本次是缺失/移位，不能归于大小写。自定义evidenceCitations是普通JSON字段，不是Anthropic原生citations功能，本请求未启用后者。
官方结构化输出会额外注入格式说明并计入输入Token；本地字节估计无法据此精确重建网关计量。官方保证不能自动外推至第三方网关。

## 上下文与Token
token-analysis.json分项记录System、Schema、用户输入、Context每字段、Evidence每字段的UTF8字节及字节/3粗估。实际usage独立保存，不把估算冒充真实。无单独原始SimulationSnapshot重复附带；context为引擎导出派生数据。researchText已去重。EvidenceBundle的本地原文与渲染证据存在信息重叠，但法律效力、范围、来源元数据不能简单删除。没有根据未经验证的根因继续删上下文。必要原文全部保留。

## 最小修复决定及验证
生产代码不改：根因未确认。只增加历史失败夹具和4项离线测试，验证23问题重现、移位与缺失区别、嵌套严格Schema、实际SDK Mock序列化。既有引用/动作/快照/重复执行测试全部保留。原699+新4=703通过；typecheck、前后端build、demo:build通过，无跳过。

新增文件：tests/structured-output-diagnostic.test.ts；tests/fixtures/final-acceptance-invalid-response.json；本报告；artifacts/phase3-1-structured-output/audit.ts及request-audit/response-audit/schema-errors-23/protocol-compatibility/token-analysis/root-cause/test-results/security-review/modified-files/final-status和日志。

## 安全与停止
不读取或修改.env，不使用真实密钥，不执行旧安全扫描脚本。Mock Provider使用明确测试字符串和注入fetch，无真实模型网络。仅读取官方文档及网关首页，不调用搜索或Messages。未启动服务，未审批执行或推送。新增文件只保存请求业务体与已存在响应，不添加headers。
等待人工审核；在缺少网关转发/约束执行证据时标记BLOCKED，不承诺修复成功、不请求新的API预算。
