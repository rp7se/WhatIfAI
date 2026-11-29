# Phase 2.4：本地知识库与 Claude 决策闭环

日期：2026-11-28。工程现状见 [修改前审查](PHASE_2_4_INITIAL_AUDIT.md)。本轮未调用真实 AI、未读取真实密钥、未修改 .env、模型或 Provider，也未申请其他搜索服务。

## 交付状态

| 类别 | 状态 |
| --- | --- |
| 本地正文加载、确定性检索、出处校验 | 已实现 |
| 本地检索 → Claude → 校验 → 人工审批 → 引擎回执 | Mock 验证通过，真实 API 尚未验证 |
| 中国资料索引 | 保留 12 条，全国 7、地方 5；逐条盘点，包含机构、类型、链接和短摘要 |
| 实际可用原文 | **资料缺失：0 份，知识库尚未完成原文导入** |
| 正文真实性、元数据及法规适用性审核 | 需要人工处理，不由模型或域名自动证明 |
| Phase 2.3 原生搜索与诊断 | 完整保留，改为显式可选证据模式；默认本地链路不依赖它 |

## 中国资料实际盘点

这些名称、机构和日期来自现有 chinaCatalog.ts，**本轮没有重新联网核实，也没有将摘要当作原文**。逐条机器清单见 artifacts/phase2-4/knowledge-inventory.json，含原链接与实际索引摘要。

| 索引 | 来源机构 | 原文文件 |
| --- | --- | --- |
| 突发事件应对法（2024年修订） | 全国人大常委会，链接为官方法规转载平台 | 缺失 |
| 大型群众性活动安全管理条例 | 国务院 | 缺失 |
| 公共场所人员聚集安全管理通知的官方说明 | 国务院安委办 | 缺失；索引本身不是通知原件 |
| 气象灾害预警信号发布与传播管理办法 | 中国气象局 | 缺失 |
| 暴雨预警信号及防御指南 | 中国气象局办法附件 | 缺失 |
| 高等学校消防安全管理规定 | 教育部、公安部 | 缺失 |
| 群众性体育赛事活动安全评估工作指南 | 市场监管总局、国家标准委 | 缺失；不能直接当迎新的强制标准 |
| 上海市公共场所人群聚集安全管理办法 | 上海市政府 | 缺失 |
| 上海市应急预案管理实施办法（2025修订） | 上海市政府办公厅 | 缺失 |
| 上海市人员转移安置和避难场所启用预案 | 上海市政府 | 缺失；索引发布日期未核实 |
| 广东省气象灾害防御条例 | 广东省人大常委会 | 缺失 |
| 江门市气象灾害防御条例 | 江门市人大常委会 | 缺失 |

全部条目都有类型、机构、链接及人工短摘要；11 条记录了日期，1 条日期为空。原索引仅 2 条标记 in_force，其余未知，不把此历史标记当成本轮效力核验。中国索引没有研究论文或事故案例原文。既有国际索引保留并标明适用地区，HSE 不转成中国官方材料。

## 本地检索实现

新增 knowledge/manifest.json，初始 documents 为空；导入说明见 knowledge/README.md。没有把 Mock 或索引摘要导入生产资料库。

LocalKnowledgeService 读取实际 UTF-8 TXT/Markdown 原文／经人工逐字核对的转录文件。每条清单包含 sourceId、标题、来源机构、资料类型、司法辖区、文件路径、SHA-256、审核状态及来源元数据；无依据的日期、链接保留 null。审核人、审核日期、原文种类和内容哈希必须通过才能进入可信检索。缺文件、摘要、未审核、重复 ID、错误清单、越界路径、无效 UTF-8、文件过大和哈希不符均明确排除。

检索不使用 Embedding 或任何外部服务：英文词与中文相邻双字匹配实际正文，再按标题命中加权，稳定排序并返回最多 8 条（内部上限 12）。仅标题命中而正文无词项不算命中。同一资料／查询确定性复现，不调用模型生成检索结果。

排序先中国官方文件，再中国指南，再研究论文和真实案例；预印本不与正式研究同级。国际资料只作补充。地方资料必须匹配场景地区，失效、废止、草案不进入候选。类型与地区来自已审核清单，不从模型回答猜测。

结果包含全部要求的 sourceId、title、issuingOrganization、sourceType、jurisdiction、publishedAt、originalUrl、filePath、excerpt、pageOrSection、retrievalScore，另有原文哈希和片段字符区间。章节名只从实际 Markdown 标题读取；无依据不补造页码。无 URL 的原文仍可检索和核对摘录，不伪造网页地址，也不会绕过原有可执行证据充分性门槛。

GET /api/ai/knowledge?query=关键词&region=地区代码 提供本地检索和导入状态；不会构造模型客户端。资料库页面复用原索引与筛选，新增独立原文区域并说明筛选范围。当前明确显示可用正文 0、索引 12。

## Claude 决策路径

默认路径：用户事件描述 + 当前 EngineCheckpoint → 版本校验并重建现有引擎 → 本地正文检索 → EvidenceValidator 校验真实片段 → 既有 Claude Messages 合成 → 原文引用校验 → 原有决策条件 → 一次性人工审批 → 原有 SimulationCommandAdapter → 真实引擎回执。

新增 eventDescription、evidenceMode 为可选请求字段，既有 API 地址、验证和执行字段保留。默认 evidenceMode=local；显式 native_search 继续调用原研究链路。localDemo 继续是独立预设演示，不冒充已核验的本地资料 AI 分析。

本地路径只向 Claude 发起合成请求，不传 tools / tool_choice，不先执行网页搜索。不改动 OpenAINextAnthropicProvider、OpenAIGateway、原生解析器或 Smoke。继续使用 claude-sonnet-5-5、现有网关和 OPENAI_NEXT_API_KEY；资料检索不需要单独搜索密钥。

模型上下文来自真实重建引擎：用户描述单独标为待核实信息，模拟时间、参与人数、分区人数、排队、工作人员数量／位置／岗位／资格、签到设施状态、配置资源、当前事件、未知容量及本地原文片段均有独立字段。用户描述不能覆盖引擎事实；返回 observedFacts 由服务端真实上下文覆盖，不采纳模型伪造的人数和测算。

DecisionAnalysis 原字段保留。仅对本地路径使用扩展 JSON Schema，新增风险、监测指标、连锁假设、可信度及 sourceId + 逐字 quote；旧原生搜索仍使用原 schema。模型输出两至三个不同方案，说明理由、预期作用、风险、前提、失效和副作用。已就绪证据下若没有推荐方案与可行备选，返回上下文不足并阻止执行；不伪造备选可行性。

证据为空时仍能让 Claude 解释缺口，但最终强制 insufficient_evidence、低可信度、recommendedOptionId=null、所有 AI 方案不可执行。模型请求失败仍报错，不自动伪装成实时成功或用模型知识补来源。

## 证据校验与执行保护

EvidenceValidator 原网页 validate / references 的校验正文未改动，验证对比结果存于 knowledge-inventory.json。本阶段新增独立本地方法：

1. 校验命中 sourceId 属于本次真实加载资料，审核状态和哈希有效。
2. 校验机构、类型、日期、链接、文件路径、审核元数据等全部与源清单一致，摘录字符区间与实际正文逐字相符，章节名称有原文依据。
3. 模型每个被引用的 sourceId 必须来自本次命中，且提供该片段中可找到的逐字 quote。不存在的来源、错引文字或额外模型 URL 字段均拒绝。
4. 本地引用放在 localEvidence / localReasoning，原生网页 citations 保持空数组，绝不制造原生搜索注解。
5. 有真实原链接且通过原有 URL 白名单的本地证据才转换为兼容 EvidenceItem；继续复用中国法律框架及官方指导的充分性判断。新来源、无 URL、跨地区或缺少必要类别不会自动变成 ready；外国指南不能单独支持中国可执行方案。
6. metadata 的“已人工审核”和文件哈希仅证明导入版本和摘录一致性，不等于独立证明官方身份、现行效力或主张必然成立，仍需人工核对原件及引用语境。

缓存键额外包含用户事件、证据模式及正文清单版本。分析期间、审批前或执行前正文变化均拒绝旧分析。真实快照、地区、操作白名单、预算设备及岗位条件、一致性校验、审批有效期、令牌一次性消费、并发重放保护和回执验证继续保留。未修改 Phaser 或 210 人模拟计算。

## 页面与操作

- AI 决策分析页：用户事件输入、默认本地／可选原生搜索、引擎事实、原文出处、AI 风险和理由、未验证连锁假设、监测指标与逐字引用分区展示。
- 资料库页：原文与索引明确分开；原始机构、文件路径、章节、真实链接和摘录可检查，空库不显示假来源。
- 设置页：本地检索不需要搜索 Key；旧 Tavily 配置明确为旧版可选，不参与本阶段链路，保留原配置功能。
- 页面读取、刷新和模拟推进均不主动请求模型；只有用户点击分析才可能调用 Claude。

浏览器在隔离无模型密钥的预览服务上实际打开 /evidence、/decisions、/settings，验证空库提示、输入、模式切换和设置说明，未发现横向溢出或控制台错误。没有在浏览器调用真实 AI。记录见 artifacts/phase2-4/browser-verification.json；完整带正文审批闭环由 Mock 自动化验证。

## 文件清单

新增：

- src/types/localKnowledge.ts、server/ai/LocalKnowledgeService.ts。
- src/components/LocalKnowledgePanel.tsx。
- knowledge/manifest.json、knowledge/README.md。
- tests/local-knowledge-loop.test.ts、tests/local-knowledge-ui.test.tsx、tests/native-search-service.ts。
- docs/PHASE_2_4_INITIAL_AUDIT.md、docs/PHASE_2_4_LOCAL_DECISION_LOOP.md；artifacts/phase2-4 中的盘点、范围和测试记录。

修改：

- server/ai/EvidenceResearchService.ts、EvidenceValidator.ts、DecisionIntelligenceService.ts、DecisionSynthesisService.ts、routes.ts。
- src/types/intelligence.ts、src/services/decision/scenarioContext.ts、src/hooks/useDecisionIntelligence.ts。
- src/components/AIIntelligencePanel.tsx、src/pages/EvidencePage.tsx、src/pages/SettingsPage.tsx、src/i18n/intelligence.ts、src/i18n/knowledge.ts。
- tests/ai-intelligence.test.ts、tests/anthropic-provider.test.ts、tests/china-knowledge.test.ts：仅将旧研究链路用例显式选择 native_search 的测试适配器，全部原断言和测试保留；新增套件验证生产默认 local。

未安装依赖，未修改 package 文件、模型、密钥、Provider、Phase 2.3 诊断、DecisionValidator、SimulationCommandAdapter、ApprovalDialog 或模拟引擎。详细范围见 artifacts/phase2-4/scope.json。

## 验证与限制

全部 AI 测试使用注入 Mock，新增套件全局拒绝真实 fetch；SDK 闭环测试使用 Mock HTTP 响应。假资料只在受路径保护的临时测试目录创建并清理，没有进入 knowledge/。测试覆盖本地检索、来源优先级、空库、标识／引用伪造、JSON、操作条件、人工确认、重复与并发审批、旧快照、过期令牌、正文变更、真实引擎执行回执和页面真实状态。

测试和构建使用空的子进程 OPENAI_NEXT_API_KEY、指向不存在文件的 DOTENV_CONFIG_PATH、隔离 Vite envDir。生产构建沿用原 Vite 与 esbuild 配置，仅关闭环境文件加载；不修改真实环境文件。不把本轮 Mock PASS 当成网关真实验收。

| 验收 | 实际结果 | 证据 |
| --- | --- | --- |
| 原有基线 | PASS：31 文件，308/308，16.61 秒 | artifacts/phase2-4/baseline-tests.log |
| 原测试保留 | PASS：全部原用例仍执行，三个旧链路测试文件仅适配显式证据模式，无删除或跳过 | legacy-tests.log、final-tests.log |
| 新增测试 | PASS：40 项，正文／闭环 38 项，页面真实性 2 项 | 两个新增测试文件，全部纳入最终完整执行 |
| 最终回归 | PASS：33 文件，348/348，16.28 秒 | final-tests.log |
| TypeScript | PASS：npm run typecheck，退出码 0 | typecheck.log |
| 前端生产构建 | PASS：2389 模块，10.92 秒 | build.log，dist/index.html |
| 后端生产构建 | PASS：esbuild 退出码 0 | dist-server/index.js，271263 字节 |
| 浏览器检查 | PASS：资料、决策、设置三页；输入／切换可用，空库真实，无横向溢出及观察到的控制台错误 | browser-verification.json |
| 真实 Claude 联调 | 未执行，等待单独授权 | 本轮所有 AI 响应为 Mock |
| 可用中国原文导入 | 资料缺失：0 份，需要人工处理 | knowledge-inventory.json、空 manifest |

构建仍有既有第三方注释及大 chunk 提示，不影响退出码。本轮没有为这些警告扩大修改范围。new-tests.log 保留首批 34 项的阶段性日志；后续增加出处字段及页面检查后，以最终 348 项完整日志为准。

仍未完成：真实中国原文导入；原文及元数据人工核验；真实 Claude 本地证据合成联调。自动 PDF/OCR、向量检索与上传管理未实现，不属于此最小版本。部署需保留项目根目录下 knowledge/；构建不会自动下载或补齐资料。

## 下一阶段具体操作

1. 人工取得可保存的中国法律框架与相关官方指南正文，核对原文、机构、日期、真实链接、现行状态和场景范围；保留原件。不要直接复制本项目摘要充当原文。
2. 按 knowledge/README.md 与 LocalDocumentSchema 将 UTF-8 原文／核对转录放入 documents，填写 SHA-256 与人工审核信息；先检查 /evidence 的可用正文计数和实际摘录。论文、案例缺失仍须明示。
3. 复跑 Mock 测试并人工核对引用，不修改 .env 或申请额外搜索密钥。
4. 单独获得真实调用授权后，使用现有配置启动项目，开始演练并等实际事件出现，暂停、输入描述、选择本地知识库并点击 AI 分析。先核对本地出处与逐字引用，再由用户选择方案、校验并明确审批。不得跳过审核直接执行，也不必先运行网页搜索 Smoke。

本阶段完成后停止，等待原文导入及下一次真实联调授权。
