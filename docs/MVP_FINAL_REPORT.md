# WhatIf AI 最终比赛 MVP 交付

2026/11/30 02:26:26（北京时间）。**比赛本地演示MVP：PASS**；真实Claude：**NOT_TESTED**；全面生产就绪：**PARTIAL**。本轮收敛到一条真实可运行的主线，不继续扩展灾种、资料覆盖或极限性能。

## 运行与演示

在项目根目录，已有依赖直接执行：

```powershell
npm run demo:build
npm run demo
```

打开http://127.0.0.1:3001。首次安装用npm ci；Windows受脚本策略限制可用npm.cmd。详情见MVP_RUN_GUIDE.md。

首页准备态 → 开始 → 暴雨 → 暂停 → 本地演示分析/原文 → 同步方案比较 → 人工申请与确认 → 真实执行回执 → 本次执行回顾 → 继续观察 → 保存和刷新报告，已用独立可见Chrome实际跑通。端口3915使用真正npm run demo生产入口，未替换Provider、模型返回或业务路由。

## 核心验收

| 编号 | 验收项 | 状态 | 证据 |
|---|---|---|---|
| A | 正常启动 | PASS | server.log：实际npm run demo生产入口 |
| B | 首页校园场景 | PASS | screenshots/home.png，准备态00:00 |
| C | 210人模拟 | PASS | 真实快照：200参与者+10工作人员 |
| D | 暴雨事件 | PASS | 25秒脚本；重置两次后均仅一个暴雨事件 |
| E | 决策分析 | PASS | 两次真实业务请求返回LOCAL_DEMO；非Mock Provider |
| F | 准入证据 | PASS | 本次检索三份原文，原验证器核对引用；无资料测试禁止执行 |
| G | 不同方案 | PASS | 三项规则方案及独立引擎同步分支 |
| H | 人工审批 | PASS | 先拒绝0执行，再勾选确认 |
| I | 验证后执行 | PASS | 真实回执succeeded，重放409 |
| J | 前后快照 | PASS | 不同前后版本，210→210全体人数 |
| K | 保存恢复 | PASS | DOM、存储和Markdown刷新一致 |
| L | 无真实服务时可演示 | PASS | 演示入口禁用模型，不依赖密钥 |
| M | 不冒充真实AI | PASS | 明确本地演示，模型null、token0、原文真实 |
| N | 实际测试/构建 | PASS | 663/663，TS及前后端构建退出0 |
| O | 启动说明 | PASS | README及运行指南给出本轮实测命令 |

实际引擎为200名参与者加10名工作人员，总计210，初始预置不等于到场。原Sprite、比例、透明背景、动画、固定随机种子、24TPS和核心引擎保持。

本次分析使用3份实际准入正文、3条原文引用。来源：cn-meteorological-disaster-regulations、cn-university-fire-rule、cn-national-emergency-plan-2025。没有将旧索引或2024旧版本法律补成有效证据。资料不足测试返回insufficient_evidence并禁执行。

人工拒绝时未执行；重新分析后人工明确勾选并确认，在第33模拟秒执行“启用第二条室内签到通道”。执行前后版本：e4d9814d50496537d77d5f74dfa696d1cf631cbe05c28c708c2e6296e894b8f6 → 6e5663050b23588a4771ee86d24061ff2b7d4394c635a89ede28e7d7dcd6b8c6。全部人物210→210；即时队列10→0是状态/路线转移，不能证明等待或安全改善。备用台启用与工作人员到岗分开。独立假设分支不会授权当前世界；实际即时回顾使用已验证前后检查点。

报告保存至第106模拟秒，原文、模式、风险和匹配回执持久化；稳定DOM、实际存储与导出Markdown刷新前后完全相同。首次立即比对受到数字过渡影响的记录保留；最终等待稳定再逐项核验。最终导出明确区分辅助索引与已准入引用。

## 最小改动

- 复用既有localDecisionAnalysis、EvidenceResearchService、EvidenceValidator与citationCandidates，为明确的本地模式附加本次准入原文；没有伪造Claude响应。
- 保留真实Provider、45秒SDK超时及生产决策零自动重试；启动/刷新不请求模型。演示进程用白名单环境强制无密钥，不读取.env。
- 无密钥时主按钮明确本地演示，外部模型步骤显示未调用；真实请求失败不自动伪造成功。
- 原审批、动作校验、版本校验、拒绝、重复执行及异常回执不变；本地新版分析补齐演练/contextHash绑定。
- 回顾显示具体操作、执行结果、前后快照与全体人数；修复父面板曾误用假设分支的取数，统一绑定回执的执行后快照；当前演练推进后再返回，时钟与队列仍与回执一致。假设并排视图的父面板明确标注当前现场，分支时间使用其独立同步时间轴。导出补充索引/有效依据边界。
- 更新README、运行指南和比赛脚本。没有新依赖、没有改素材或下载法规，没有更换模型或重写引擎。

修改的既有文件：

- README.md
- package.json
- server/ai/DecisionIntelligenceService.ts
- server/ai/config.ts
- src/components/AIIntelligencePanel.tsx
- src/components/DecisionEngineeringView.tsx
- src/components/ExecutionReview.tsx
- src/hooks/useDecisionIntelligence.ts
- src/i18n/analysisMode.ts
- src/i18n/cockpit.ts
- src/pages/DecisionPages.tsx
- src/pages/SimulationCockpitPage.tsx
- src/services/presentation/simulationView.ts
- src/services/reports.ts

新增源文件与测试：

- server/ai/LocalDemoEvidence.ts
- tests/mvp-local-demo.test.ts
- scripts/build-demo.mts
- scripts/local-demo.ts

完整清单见artifacts/mvp/modified-files.json。无Git仓库，git status实际返回not a git repository，因此不伪造Git diff；提供本轮磁盘冻结前后SHA256，README旧版实际备份。历史基线不重建、不覆盖。

## 测试与保护

完整663/663 PASS、0失败、0跳过；原654个测试全部保留，46个旧测试文件字节不变，新增9项本地演示与安全回归。TypeScript、Vite前端、esbuild后端本轮实际退出0。源码最终修改后已重新完整回归；报告最后说明调整后的导出也已在生产浏览器复核。

1440×900、1366×768、390×844，共23组页面/尺寸检查无横向溢出；人物、区域、签到台、路线、事件、时间轴、暂停/继续/速度、跨页画布恢复、审批、执行与报告均实际操作。重置两次各只触发一次暴雨，恢复00:00、排队0、室外台开放，主Game实例保留。资源失败0，页面异常0。

652项原始资料、Sprite、核心模拟、Provider、证据验证器、审批/执行核心及Phase3历史记录SHA256不变。未读取真实密钥、未修改.env、未消耗真实AI额度。

## 仍需说明的边界

- 真实Claude：NOT_TESTED。真实接口保留，只有持有者配置并主动点击后才调用。本轮不测试或声称网关可用、计费或上游请求状态已确认。
- 性能：PARTIAL。沿用历史68.47秒/210人/最低一秒28.89，原30标准未通过；本轮不再做60秒极限采样，不以短时HUD值冒充通过。
- 中国资料：现有7正文记录、6可检索、3准入，地方完整法规缺口保留。索引不等于原文，不能补造来源或现行效力。
- 只在当前浏览器保存报告，本机单用户，无跨设备同步、生产权限或现实安全认证。
- 首次网络安装未重复执行；本轮验证现有依赖、package-lock一致性和实际构建/启动。

本轮MVP交付停止，不自动进入新阶段或真实API测试。比赛操作按MVP_DEMO_SCRIPT.md执行。机器结果、原始测试、截图、HTTP业务响应和检查点保存在artifacts/mvp。
