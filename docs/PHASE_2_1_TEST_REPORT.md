# Phase 2.1 验收结果

代码迁移完成；真实服务兼容性待本人主动运行 smoke。此报告的 Mock 结果不代表真实 Claude 或网关搜索已经成功。

## 最终十五项

| # | 验收项 | 结果 | 实际依据 / 边界 |
| --- | --- | --- | --- |
| 1 | 不再依赖 OpenAI 官方 API Key | PASS | src/server/scripts 扫描没有旧环境变量读取或官方 API 地址；旧接口也使用新适配器 |
| 2 | 使用 OpenAI Next Credits Key | PARTIAL | SDK Mock HTTP 验证新环境变量和 Bearer；本机当前未配置，真实鉴权未测试 |
| 3 | 调用 claude-sonnet-5-5 | BLOCKED | 请求模型和地址已用 Mock 验证；按要求没有主动执行真实额度命令 |
| 4 | 生成现有 DecisionAnalysis | PARTIAL | 原生 Messages Mock 贯通完整 DTO 和原始严格校验；真实模型结构化输出未联调 |
| 5 | 保留 EvidenceResearchService | PASS | 服务原位保留，搜索协议转换集中在 Provider，缓存及来源校验继续运行 |
| 6 | 真实 Web Search | BLOCKED | 网关转发尚未验证，不因 Anthropic 有工具文档就宣称网关支持 |
| 7 | 提取真实证据来源 | PARTIAL | 原生搜索结果与 citation 交集、伪 URL 拒绝、加密续接通过 Mock；未取得真实搜索响应 |
| 8 | 原决策校验 | PASS | 旧回归、新 Provider 链路及本机浏览器均实际运行，核心文件无修改 |
| 9 | 人工确认 | PASS | 浏览器实际出现前提/风险/操作人/确认勾选，确认后执行；无确认拒绝测试通过 |
| 10 | 原模拟引擎执行 | PASS | 浏览器收到执行前后实际状态；测试核对真实引擎 checkpoint 和指标，非模型预测 |
| 11 | 原 143 项保持通过 | PASS | 迁移前 24 文件/143 成功；原用例没有删除，协议 fixture 和配置断言按迁移更新 |
| 12 | 新增测试通过 | PASS | 新增 34 项，最终 25 文件/177 项全部成功，全部使用 Mock |
| 13 | TypeScript | PASS | 最终生产构建中的 tsc --noEmit 成功；另有独立检查日志 |
| 14 | 生产构建 | PASS | Vite 前端及 esbuild 后端成功；生产服务运行于 127.0.0.1:3002 |
| 15 | 本地演示 | PASS | 实际浏览器验证初始暂停、210 人、事件、预设分析、审批、回执及重置，无外部 AI 调用 |

## 自动化证据

- `artifacts/phase2-1/baseline-tests.log`：迁移前 24 文件，143/143，22.87 秒。
- `artifacts/phase2-1/final-tests.log`：最终 25 文件，177/177，20.48 秒。
- `artifacts/phase2-1/typecheck.log`：独立 TypeScript 检查；最终 build.log 也包含最新 tsc 成功。
- `artifacts/phase2-1/build.log`：2381 模块，Vite 13.44 秒；后端打包成功。
- `artifacts/phase2-1/protected-files.json`：17 个受保护模拟/入口/核心执行文件与迁移前 SHA-256 对比均一致。
- `artifacts/phase2-1/modified-files.json`：最终文件清单。
- `artifacts/phase2-1/local-provider-status.json`：configured=false，LOCAL_DEMO，providerReachable=null，搜索 not_verified。

中间回归的两处失败已修复：显式固定 SDK 版本头，并为原 HTTP Mock 补 JSON Content-Type。没有移除测试或降低业务 Schema 约束。设置页凭据写入测试按用户的新规则改为验证环境变量专用、拒绝浏览器凭据写入，同时保留不回显与跨站拒绝断言。

新增覆盖：无请求初始化、缺失/旧密钥隔离、无效密钥、精确模型与地址、Bearer 单认证、版本头、content/usage、输出格式转换及原约束保留、搜索 allowlist/auto、原生引用、伪造 URL 拒绝、完整加密续接及次数上限、客户端工具拒绝、搜索不可用/无结果、超时、429、异常结束/非法响应、错误证据 ID/动作、过期快照及审批、实际引擎执行、缓存失效只读展示、独立 smoke runner（注入 Mock）以及缓存 UI 文案。

## 浏览器实测

在最终生产构建的内置浏览器标签页中：

1. 刷新 `/`：实际 200 名参与者 + 10 名工作人员，00:00、准备就绪、室外签到服务中，资源就绪后才可开始。
2. `/settings`：模型为 claude-sonnet-5-5，OpenAI Next Credits 说明、新密钥未配置、原生搜索未验证，没有模型密钥输入框。
3. 返回 `/simulation` 开始演练；观察事件后暂停：室外签到台关闭、人物/队列和时间变化，210/210 人渲染。
4. AI 决策页签点击“使用本地预设分析”：显示 LOCAL DEMO、“未调用模型服务，未进行实时证据搜索”、预置索引。
5. “校验并申请应用”后实际进入人工确认，填写本机角色、勾选确认后应用。出现“执行前后实际状态”回执。
6. 重置后恢复 00:00、准备就绪及室外签到服务中，最后留在根路径首页。
7. 浏览器捕获的控制台 error 列表为空。未将本次瞬时 FPS 作为严谨性能基准。

截图：

- `artifacts/phase2-1/home-local-demo.jpg`
- `artifacts/phase2-1/provider-settings.jpg`
- `artifacts/phase2-1/local-decision-analysis.jpg`
- `artifacts/phase2-1/local-command-applied.jpg`

## 未解决与限制

- **BLOCKED（未执行真实测试）**：当前服务未配置新密钥，且用户明确要求真实 smoke 只由本人主动运行；本轮真实 API 调用为零。没有生成假的 real-smoke 成功报告。
- **PARTIAL（平台文档差异）**：通用 quickstart 的原生示例使用 x-api-key；按本任务采用 Bearer/authToken。实际鉴权、output_config、模型返回标识和原生搜索转发需分别通过手动命令验证。
- 若网关不支持原生搜索，将明确返回 LIVE_SEARCH_UNAVAILABLE；如需实时检索，需要另行配置经授权的搜索服务，本轮没有悄悄替换搜索提供商。
- 生产构建仍有已有的大分块和 Zod 注释提示，未扩大范围修改打包、引擎或前端布局。

手动测试命令和配置见 [迁移说明](OPENAI_NEXT_CLAUDE_MIGRATION.md)。
