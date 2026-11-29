# 最终引用根因

结论C：本地条款标签比较过粗，误拒绝更精确的条/项定位。
历史GPT仅一条引用citation-fire-access，sourceId cn-university-fire-rule，正文逐字存在（含英文逗号和换行），quoteRange找到1146–1199，映射PDF物理第4页。模型clause=第九条第五项；旧excerptSection只输出第九条。旧验证器直接字符串等值，因而拒绝。不存在sourceId、页码或原文错误证据。
原始PDF SHA256 b7de139df880ff9dbe165c544a9926066ee134d6ea2604d1f7570bb473a19f26 与provenance一致；本轮未安装PDF工具、未重新渲染物理页，页码结论基于现有已核验提取映射及原件哈希，不冒称重新目视检查PDF。
修复：仅当clause明确为第X条第Y项、所属条一致、实际正文存在行首（Y）、整个引用位于该项边界内时接受。保留原quote/page/hash/source/admission检查。不改变模型返回，不自动改页，不忽略未知来源，不放宽逐字匹配。
新增回归：真实历史引用通过，错误项/条/页/source/quote及跨项范围继续拒绝。历史完整离线重放进入业务校验，但最终insufficient_context，两方案不可执行，未开放审批。不等于新的真实端到端PASS。
原始逐条审计在citation-audit.json（修复前结果保留）；修复后结果在historical-replay.json。
