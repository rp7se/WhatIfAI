# 证据研究

EvidenceResearchService 使用 Responses 正式 web_search，强制搜索并设置 allowed_domains，不默认使用 web_search_preview。根据实际暴雨、队列、工作人员、有效签到点动态生成五类查询：关闭后分流、室内拥堵、并行服务、岗位调配、官方复盘。

优先域：HSE、GOV.UK、FEMA、WHO、英国独立警察行为办公室；PubMed/PMC、Nature、ScienceDirect、Springer、SAGE、Taylor & Francis、Frontiers、arXiv。博客/论坛/营销域不在允许列表。publisher 保存实际域名，不编造出版机构或 DOI。

## 引用与主张

只从实际 message.output_text.annotations 提取 url_citation 的 URL、title 和字符范围，并保存原注解。URL 必须 HTTPS、无凭据及自定义端口、域名受限。模型 JSON 不能新增网址；EvidenceValidator 拒绝不在注解中的 URL、重复 ID 和不存在的证据引用。

服务端为来源分配 evidenceId，以引用位置所在段落摘录作为 relevantFinding/supportingClaims，并附中文场景说明。该摘录是检索摘要，尚未经独立全文核实。每个方案的 evidenceIds 只能引用本证据包；前端在方案旁提供可点击来源并可展开原题、中文说明、辖区及限制。

sourceType 按出版域及调查/报告标题路径保守分类；一般事故应急指南不会因 incident 一词被当成真实事故报告。论文域名不能证明同行评审，默认 unverified；声称 verified 的输入会被降级。发布日期未核实为 null，检索日由后端实际时钟填写。英国、美国、国际机构辖区标注，其他 null；国外指导不是当地法律。

缺少官方指南、研究论文或官方事件报告任一类别即 insufficient_evidence，不补造缺失来源；取消实时推荐及执行资格，允许保留概念方案。预印本不自动满足研究类别。

## 缓存与本地模式

最终公开的实时证据 ID 带 analysisId 命名空间，避免两次检索的 ev-1 指向不同 URL。当前演练的来源归档会随原报告保存，方案日志中的证据 ID 保持可追溯；新演练清理当前归档，已保存报告不变。

证据缓存十分钟/一百份，按配置命名空间和动态查询指纹复用；世界变化仍须重新合成并校验版本。证据包保存真实注解与检索文本。本地复用 BUILTIN_EVIDENCE，retrievedAt=null、citations=[]、status=local_demo，明确标“预置索引，未联网”。

目前没有独立全文抓取、DOI 元数据认证或同行评审审核服务，不能从模型或域名推断这些能力已具备。
