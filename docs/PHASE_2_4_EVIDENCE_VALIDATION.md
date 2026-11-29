# Phase 2.4 证据与执行完整性复核

日期2026-11-29。工程校验 **PASS**，地方资料覆盖 **PARTIAL**，真实Claude可用性 **BLOCKED**。本轮所有模型测试为Mock，证据来自已保存原件。

生产服务复用 `LocalKnowledgeService → EvidenceResearchService → EvidenceValidator → DecisionSynthesisService → DecisionOutputValidator → DecisionValidator → 人工审批 → SimulationCommandAdapter`，仅选取新的邯郸版清单；不重写模拟引擎或改变已正确的计算逻辑。旧原生搜索诊断链继续保留。

资料真实性、正文完整性、版本状态及场景适用性分别判定。原件哈希通过不代表现行效力通过；能检索也不代表允许进入有效决策集合。全国、河北、邯郸地域匹配，其他省市地方规定不会成为邯郸直接依据；学校自身预案缺失明确保留 unavailable。

PDF校验保留：原件路径包含性、PDF签名、长度、SHA256、正文SHA256、连续页码偏移、审核状态和版本。新增HTML载体只增加一条严格路径：原始HTML路径、原件SHA256、长度、正文SHA256、条款连续覆盖、来源/提取/版本状态。双载体冲突、路径越界、错哈希和错映射一律拒绝。不把HTML转PDF冒充官方PDF。

每次引用仍绑定实际检索 sourceId/documentId/chunkId、正文哈希、逐字 quote、来源类型和条款。PDF页码必须位于原文对应页；HTML必须无页码且quote位于对应真实条款范围，旧条号或伪造页码不能通过。只容许既有空白规范化，不做语义近似或AI补写。法律性 claim 还需约束性、适用性及原文引用匹配，模型解释只能标 inference。没有有效证据不能通过推荐与可执行性校验。

新的 DecisionContext 从真实引擎读取200参与者与10工作人员、到场/签到/排队状态、岗位目标、区域占用、服务点 enabled 与 ready。学校预案、官方预警接收、工作人员收悉、信息传播时延、真实等待时间、真实疏散成功率、伤亡及事故概率明确 unavailable。地区名称不提供学校设施事实。

queue 为当前 `state==='queue'` 的参与者人数，不是全部未签到需求。重新规划路线可使 queue 下降；这不证明真实等待改善。原有 `awaitingCheckIn`、`movingToQueue`、`inService`、`checkedIn` 和模型完成样本等待统计分别保留。模型等待时间不能当现实测量。

执行展示分开说明当前快照、动作、预期效果、即时引擎差异、尚未发生/不能确认的预期变化及残留风险。备用台 enabled=true、ready=false 时明确尚未就绪；岗位目标变更不等于到岗；区域人数未变化如实显示。UI不将模拟回执写成现实结果。

快照/上下文/知识库版本绑定、一次性审批、过期拒绝、重复执行保护和回执验证全部保留。Provider超时、损坏响应、取消或迟到结果不生成有效审批，不执行模拟，不自动回退Mock。Mock模型标识在界面明确显示“模拟测试分析（Mock，非真实AI）”。

复核数据：`artifacts/phase2-4-remediation/final-tests.json`、`knowledge-integrity.json`、`browser-service-status.json`、`browser-replay.json` 和 `acceptance-report.json`。真实地方现行全文准入仍受原件缺失约束；测试夹具通过不等于真实资料已导入或法律效力已经确认。
