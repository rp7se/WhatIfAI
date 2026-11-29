# 中国应急管理原文知识库

Phase 2.4.1 已将用户提供的四份 PDF 对应正文加入 manifest：气象灾害防御条例（2017年修订）、高等学校消防安全管理规定、突发事件应对法（2024年修订）、国家突发事件总体应急预案（2025年公开主要内容）。十二条旧索引全部保留，其中两条已有对应正文，另十条仍是 METADATA_ONLY；新增两种国家级资料，不以广东、江门或上海文件替代。

原件在 originals/，不得修改、重命名或覆盖。正文在 documents/。三个文件直接提取 PDF 文字，预案使用系统中文 OCR 后核对原页并修正；原始 OCR 稿 `.ocr.md` 未经修正，不列入 manifest、不参与检索。页眉页脚去除、双栏阅读顺序与文档边界见 ../artifacts/phase2-4-1/；不是 AI 摘要。完整审查见 ../docs/PHASE_2_4_1_KNOWLEDGE_INGESTION_REPORT.md。

气象条例、消防规定和公报与官方 PDF 副本的字节 SHA256 一致。法律的全部106条匹配官方法规全文，但该本地 PDF 的精确下载直链未定位，不能宣称完成官方 PDF 字节同一性核验。此项待用户补充下载记录；报告整体保留 PARTIAL 来源追溯状态。

人工导入流程：将有权保存的原始 UTF-8 TXT/Markdown 正文，或已逐字核对且保留原件的转录文本，放入 knowledge/documents/；在 manifest.json 增加 LocalDocumentSchema 定义的元数据。保留来源机构、类型、司法辖区、真实链接和有依据的日期，缺失日期／链接设 null。

sha256 为原始文本文件字节的 SHA-256。人工核对正文及元数据后填写 reviewedBy、reviewedAt、reviewStatus=verified；contentKind 为 original_text 或 verified_transcription。未审核文本、摘要、哈希不符、清单错误或越界路径不进入可信检索。勿把开发用 Mock 正文导入本目录。

metadata 使用现有 EvidenceMetadata 字段；country、region、效力及活动范围必须有资料依据。unknown 保留未知。没有原始链接的文本可以检索和核对摘录，但不会伪造网页地址，也不会绕过原有中国证据充分性门槛。

运行时不自动执行 PDF/OCR 或云端嵌入。provenance 为兼容性增量，记录原件路径、原件哈希及大小、总页数、正文字符到 PDF 物理页码的映射、修订日期、来源/提取/版本审核状态及提取方法。页面偏移使用 JavaScript UTF-16 单位；本批文本均在基本多文种平面内。sha256 仍指正文 UTF-8 字节，不能与 originalSha256 混用。

加载器校验正文与原件哈希、路径边界及页码映射；SOURCE_UNVERIFIED、EXTRACTED/OCR_REQUIRED、SUPERSEDED、DUPLICATE 均不进入可信检索。仅 ORIGINAL_PRESENT 不代表通过审核。CONTENT_VERIFIED 只代表本轮原文检查，不自动证明所有条款均适用于现场。versionStatus=CURRENT 指本轮核实的版本，预案未核实法律时效/精确施行日，保留 legalStatus=unknown、effectiveAt=null 和间接参考限制。

本轮 reviewedBy 如实记录由 Codex 进行的文件、页面与官方内容核对，不冒充外部专家签名；上线前可继续独立人工复核。保留现有决策验证、一次性审批及模拟执行安全边界。


## 邯郸地区增量审核（2026-11-29）

生产组合入口使用 manifest.handan-2026.json；历史 manifest.json 与 manifest.phase2-4-final.json 保持不变供复核。新增两份官方HTML正文及五份原始网页保存在原件目录，正文仅作公布版本审查，未确认现行效力，不进入有效决策集合。邯郸市原文仍缺失，不以备案、摘要或草案替代。详见 handan-audit.json 和 ../docs/PHASE_2_4_HANDAN_KNOWLEDGE_AUDIT.md。HTML引用使用真实条款映射和 pageNumber=null；PDF引用仍须真实正整数页码，不能互相替代。
