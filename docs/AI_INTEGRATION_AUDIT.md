# Phase 0：AI 集成审查

审查日期：2026-11-27。基于实际源码，保留首页体验阶段的全部改动和原 105 项测试。

## 现状与复用

- `package.json` 尚无 OpenAI SDK；已有 Express、Zod、React、Phaser、Vitest 和 Supertest，无需替换技术栈。
- `server/app.ts` 的 `/api/analyze` 使用 ContextSchema、本地规则、可选 Tavily 检索以及 `server/providers/openai.ts` 的原始 fetch Responses 请求；其结构化输出只增强三项既有方案文案。失败明确返回 demo 标识，但没有错误分类及 Responses 引用注解检索。
- `server/settings.ts` 已有同源保护、运行时服务配置及密钥不回显机制；`.gitignore` 已忽略 `.env`、`.env.*` 并保留空密钥示例。不能读取或输出真实密钥值。
- `decisionContext` 只提取部分指标及人员，需增量完善完整 ScenarioContext，保留旧 API 和类型兼容。
- 驾驶舱与独立决策页目前读取 Provider 中 `localAnalysis`，手动刷新才调用旧接口。首页、tick 和渲染不会调用外部 AI。
- 原引擎支持 `add-lane`、`stagger`、`reassign`、`reorder`。`requestAction → confirmAction → executeDecision` 记录审批与命令，不支持模型任意代码/坐标执行。`applyDecision` 已拒绝直接执行。
- `prerequisites/canApply` 已校验备用台、设备、预算、人员资格、通行和出口；重新调配的原检查只确认主会场工作人员可达，AI 链路需要额外验证岗位留守、调配状态及所选人员真实存在。
- `worldState/exportCheckpoint/fromCheckpoint` 已提供人物、区域、站点、动态障碍、事件、指标、原始世界及完整命令日志。`checkpointValidation` 已做结构、人数、时钟、队列及因果一致性校验。
- 事件因果链来自 `EventCausalityEngine`，指标来自 `SimulationEngine.metrics`；不由 AI 计算。
- `comparison` 与 worker 已从相同 checkpoint 创建独立分支。AI 应用前后状态只可标为前后观察，不能冒称独立反事实对照。

## 必要增量

新增共享 AI 类型/上下文/快照版本、官方 SDK 网关、证据研究/验证/缓存、决策合成、注册动作验证与命令适配、后端 AI 路由及会话缓存。前端复用原驾驶舱/决策页/Provider/确认弹窗，补充用户主动分析、明确模式、错误重试、证据、校验和真实应用回执。

## 架构边界与冲突

1. 本地演示的权威世界在浏览器，不在服务器。后端接受受限 checkpoint，使用原引擎重建、重新计算上下文及指标；分析与执行绑定完整 SHA-256 版本。前端在接收执行结果前再次检查当前世界版本。不会建立第二个后台持续推进的模拟。
2. 后端分析不持有实时浏览器状态，因此不能假装知道浏览器是否变化；每次 validate/apply 必须提交并检查最新快照，前端仍需拒绝在请求期间变旧的回执。这是本机原型，不提供防恶意客户端的多人权威服务器。
3. 保留旧 `/api/analyze` 和旧 105 项测试；新垂直链路以 `/api/ai/*` 和 SDK 实现，旧接口不被伪装成新证据链。
4. 外部证据 URL 只能来自 Responses `url_citation` annotations，不能接受模型 JSON 中无来源的 URL。论文网站域名本身不构成同行评审证明；默认未核实，不凭模型字段升级 verified。
5. 可执行操作只有注册 ID，执行条件由引擎及新增验证器决定。模型的 executable 标志只能降低权限，不能提升权限。
6. 实时 API 模型权限、费用及外部可用性需要真实 smoke test；没有密钥时只报告本地演示和 mock 验证，不伪造调用成功。

后续实现与测试状态见 `OPENAI_INTEGRATION.md`、`EVIDENCE_RESEARCH.md`、`DECISION_ENGINE.md`、`DECISION_VALIDATION.md`、`AI_TEST_REPORT.md`。
