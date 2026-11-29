# Phase 2.5 架构与数据口径

本阶段沿用原架构和API，不重建引擎。生产组合为 `server/app.ts → DecisionIntelligenceService → handanKnowledge()`，仍使用 `manifest.handan-2026.json`。原始PDF、OCR、正文、旧索引和历史清单不改写。

## 知识库

`LocalKnowledgeService` 负责路径包含性、原件与正文SHA、页码/条款映射及确定性检索。`EvidenceResearchService` 和 `EvidenceValidator` 继续负责检索片段绑定、版本准入、适用性与逐字引用。新增 `KnowledgeAuditService` 是这些实际文件和既有审核依据的只读投影，不替代原校验器、不创建新证据。

新接口 `GET /api/ai/knowledge/audit` 禁止缓存。缺省为河北省邯郸市；`region=CN` 明确表示全国范围，省市参数使用现有白名单。无效清单在二次读取前拒绝；文件读取限制在知识库指定扩展名和真实路径内部，不能读取.env或任意文件。

审计记录独立保存 originalFileObtained、fullTextObtained、documentHashVerified、bodyHashVerified、captureHashVerified、sourceVerified、versionVerified、currentValidityConfirmed、indexedForRetrieval、decisionAdmitted。实际与预期原件/正文SHA分别保存。网页抓取有captureRole，备案目录不会得到法规原件路径或原件SHA。官方HTML全文可以同时作为原始网页载体和全文载体，其两个哈希字段可能相同，角色仍明确；不伪造PDF。

versionVerified指已保存公布版本的来源/原件/正文及既有审核能够对应，不代表已确认最新效力。currentValidityConfirmed还要求既有CURRENT与in_force依据及日期有效，不能由完整正文或SHA单独推出。现行效力仍继承人工/官方审核记录，本轮机器哈希检查不冒充新的法律效力认证。历史记录、草案、未知版本和地域不匹配分别处理。

原始索引12条可从 `artifacts/phase2-4/knowledge-inventory.json` 的 chinaIndex 恢复，当前 `chinaCatalog.ts` 的12个ID与之对照。10条历史记录是当时缺正文子集。独立正文、附件别名、可检索、准入各自统计，不用注册表总数充当原始索引数量。

## 决策及执行

真实引擎快照 → 用户事件原话（非事实）→ 本地检索 → 证据验证 → Claude结构化输出 → 来源/逐字引用/JSON/操作/事实校验 → 方案比较 → 一次性人工审批 → SimulationCommandAdapter → 引擎回执。

模型事实断言增加分句检查，不能利用“但仍需要监测”等后半句让前半句的假事实跳过检查。法律原文引用不经改写；原有引用、操作合法性、上下文/知识库/快照绑定继续保留。这是有限的规则检查，不能证明任意自然语言推理正确，仍需人工审核。

queue是队列状态人数；enabled不等于ready，岗位目标不等于已到岗，模型容量不等于实地容量。学校预案、官方预警收悉、传播时延、现实伤亡与概率仍为unavailable。缺证据不能因模型给出建议而获得执行权限。

## Provider

保持 OpenAI Next / claude-sonnet-5-5 / Anthropic Messages。SDK fetch时限45000ms，业务总体期限120000ms，前端期限135000ms，未延长。生产决策入口关闭自动重试；原生搜索仍为可选补充，不要求第二把搜索密钥。

TransportDiagnostic使用独立异步上下文关联请求，记录安全字段。现在区分用户取消与deadline，并保留响应正文解析期间的网络abort监听，完成后清理。HTTP出口再次投影白名单，未知字段、正文、请求头、thinking、signature、encrypted_content不会经诊断扩展泄露。EMPTY_RESULTS传到业务证据包并明确展示，不等于VERIFIED。

## 前端

KnowledgeIntegrityPanel读取实时文件审计；旧HandanKnowledgeAudit保留在明确标为历史快照的折叠区。原导航、模拟画布、素材与人工审批保持。界面区分Mock、真实Claude与本地规则；审计失败显示真实错误，不沿用旧状态冒充通过。

## 相同快照观察的性能修复

观察接口每次仍对完整checkpoint与scenarioId计算SHA256指纹，仅复用已经通过world完整验证的不可变时间/命令数摘要。缓存最多16条、5秒，不保存或共享可变引擎；每次观察仍执行原序号、时间、命令与最新版本检查。更改内容却复用调用方版本号不能命中有效验证结果。没有改变SimulationEngine计算逻辑或提高测试时限。
