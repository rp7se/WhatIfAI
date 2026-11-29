# Phase 3.1 最终整改记录：PARTIAL，未完成正式收口

两份任务附件SHA256相同，按同一任务处理。本轮没有发出新的真实Messages请求，没有审批、执行、提交或推送。

## 已完成
- 独立基线哈希；676项原测试全部保留并通过。
- 官方SDK 1.14.0类型定义和Claude官方结构化输出文档均确认output_config.format为正式参数，不是从OpenAI参数猜测。现有映射不需要反向修改。
- 从真实历史响应保存离线样本，不再依赖被忽略的artifacts目录执行测试。
- 新增DecisionJSON：只接受完整JSON或完整单层Markdown围栏，不从自然语言中截取，不补字段、不改枚举；后续仍执行全部原Schema和业务校验。
- Prompt附加由实际Zod Schema生成的完整契约，避免手写字段结构与业务Schema漂移。
- 修正分析面板的未请求标题：分析中、取消、失败不再固定显示未请求。
- 新增11项离线测试；最终687项/45文件全部通过。typecheck、前后端build、demo:build通过。

## 外部阻塞
网关首页仅显示登录，未取得其针对目标模型转发结构化输出的正式文档。历史HTTP200返回围栏和错误Schema，不能证明结构化输出约束生效，也不能据此断言网关确定不支持。遵守协议能力无法确认时停止真实请求的限制，本轮新调用0；模型、usage、响应ID均null。
历史原始Messages请求未保存；已有浏览器快照不是wire request，不能伪造成已记录实际请求。历史实际模型claude-sonnet-5-5、usage 66663/5728、总72391、61471ms只属于上轮。

## 尚未完成的本地工作
- 66663输入Token根因的完整分项重建和安全上下文压缩尚未实现；附加Schema会增加Prompt大小，尚不能宣称达到两万Token目标。
- 完整字段语义说明、合法示例及专门UI测试尚未完成。
- 失败响应的实际模型/usage传递至前端尚未完成。
- Demo本轮只完成构建，未重新启动验证。
- 安全历史审计遇到Windows长路径；重试后未生成完成报告，不能声称Git历史无密钥。远端历史未验证，未改写。
- 未进行新真实浏览器成功路径或人工审批入口验收。

## 修改文件
server/ai/DecisionJSON.ts（新增）；server/ai/DecisionSynthesisService.ts；src/components/AIIntelligencePanel.tsx；tests/phase31-final-json.test.ts（新增）；tests/fixtures/phase31-invalid-response.json（新增）；本报告。
既有用户及上轮未提交修改保留。原测试断言、Schema、证据标准、模拟引擎、PDF、审批机制未改。README未宣称成功。

## 交付
artifacts/phase3-1-final下保留基线、测试与构建日志，以及acceptance-report、protocol-audit、real-ai-diagnostic、schema-validation、evidence-validation、test-summary、modified-files、security-audit、browser-acceptance-report、CHECKPOINT。记录明确区分PASS、未知和未完成，不以Mock证明真实网关支持。

结论：本次只完成部分整改，不满足用户要求的最终收口，不能称全部离线工程完成或代码冻结验收PASS。

## 最新补充：本轮执行结果
- 690/690测试通过，46文件；原687保留。typecheck、build、demo:build完成。
- 新增DecisionInput，仅去除researchText重复原文，完整localEvidence保持不变。历史wire请求未保存，无法精确归因66663Token；不宣称达到两万目标。
- 增加失败请求诊断类型及Provider响应后的usage/model/httpStatus传递至服务、路由、Hook和面板；成功结果仍用既有usage显示，尚未实现统一成功诊断卡片。
- 使用git cat-file按blob哈希扫描，绕开Windows长路径。当前密钥在本地工作区、artifacts/logs、暂存区及1个本地提交400个blob无命中。仅验证当前密钥，远端及已轮换密钥不在保证范围。
- 内置浏览器页面不可见，场景保持准备、开始按钮禁用，截图工具明确返回不可见错误。没有绕过UI用脚本发起请求。本轮Messages=0，审批=0，执行=0。
- 本轮启动的验收API和Vite已停止，没有推送，.env未修改。真实端到端仍未完成，不能标记冻结验收PASS。
- 本轮修改：server/ai/DecisionInput.ts（新增）、DecisionSynthesisService.ts、AIProvider.ts、DecisionIntelligenceService.ts、routes.ts；src/types/requestDiagnostic.ts（新增）、src/hooks/useDecisionIntelligence.ts、src/components/AIIntelligencePanel.tsx；tests/phase31-input.test.ts（新增）；本报告和artifacts/phase3-1-final记录。

## 最终真实UI续验（取代此前浏览器阻塞记录）
用户显示浏览器后完成真实210人演练、暂停与本地证据分析。仅点击一次真实按钮，Provider fetchAttempts=1，重试/续接/搜索均0。HTTP200，实际模型claude-sonnet-5-5，Provider耗时83142ms，服务端83177ms，实际usage输入70482、输出9768、总80250，响应ID msg_011CfWTIDUkh0NmCSePLVbUN。没有超时。
完整文本可解析，但DecisionDraftV2Schema发现唯一错误：decisionReasoning.comparison[1]包含未允许字段difzaculty。未删除字段、未修正模型数据、未再次请求。模型引用和业务方案校验未到达，人工审批入口未到达，审批与执行0。
前端准确显示失败标题、模型、HTTP、usage、耗时、响应ID及Schema FAIL，未伪装LIVE_AI。本轮保存messages-business-request.json，属于业务端口请求，不是SDK序列化后的wire请求。stop_reason由Provider正常end_turn路径推断通过，未单独保存原始Messages字段。
Token目标未达到，实际输入较历史增加；自动Schema契约会增加输入，去重不足以抵消。分项估算见token-budget-report.json，UTF8字节/3不是准确Tokenizer。网关reported output 9768大于请求max_output_tokens 6500，尚不能推断网关计数语义。原生结构化输出约束未表现为完全有效，不将官方SDK支持等同于网关支持。
最终PARTIAL，冻结新增功能。服务已停止，唯一真实预算已耗尽。保留现有690项测试通过记录，不声称所有目标PASS。README保持限制，没有推送GitHub。

## 本轮Schema离线收口（当前最终结论）
实际原始响应comparison[1]同时包含difficulty和difzaculty，二者文本完全相同。difficulty确属正式Schema必填字段；difzaculty未定义。根据本轮明确的冲突规则，即使值相同也不能自动覆盖或删除。因此历史响应保持严格拒绝，不增加映射，不宣称历史修复通过。
已保存未经修改的真实响应文本夹具，增加9项离线回归，验证历史冲突、其他未知字段、缺失字段、非法枚举和Schema生成。测试内构造合法样本只用于Schema验证，不回灌生产、不冒充历史修复。原690测试保留，最终699通过；typecheck、build、demo:build均通过。
Prompt明确字段名不可翻译或用近似拼写替代；保留Zod自动契约。Schema错误路径与错误类型现在经已有诊断通道传至前端，无原文或密钥加入错误路径。
SDK离线Mock序列化证实max_tokens=6500及output_config.format包含完整转换Schema，comparison additionalProperties=false且difficulty必填。属于当前SDK离线重放，不是历史wire抓包。历史usage output_tokens=9768与6500差异未能归因，不能据此判定网关计量错误。响应字符数不等于Token数。
Token分项使用UTF8字节/3粗估：System4309、Context9211、EvidenceBundle11348、引用候选600、Schema额外3119。上下文含障碍几何约1816和动作能力约1998；证据localEvidence约4752、渲染证据约5643。完整分项见token-budget-report.json。实际70482仍只来自历史网关usage，不能精确对应本地估算。原文去重此前已做；本轮未为压缩而删除证据元数据、地形条件或故意重复的输出契约，未声称达到两万目标。
本轮真实AI请求0、重试0、审批0、执行0、推送0；未读取密钥或修改.env，未动引擎/PDF。本轮只运行Mock和构建，没有启动服务。历史响应修复：未获准；离线回归：PASS；真实网关：未重测；真实决策端到端：仍未完成。停止并等待人工审核。
文件变更见modified-files.json；离线原始分析见schema-fix-report.json、historical-response-test.json、provider-request-audit.json。
