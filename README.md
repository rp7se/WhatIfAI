# WhatIf AI

AI 突发事件推演与辅助决策比赛 MVP。通过真实2D校园场景，观察暴雨对人员流动的影响，核对官方原文、比较方案，由人工批准，再查看执行前后与复盘报告。

![校园模拟驾驶舱](artifacts/mvp/screenshots/home.png)

## 立即启动

需要 Node.js 22.12+，已用24版本验证。在项目根目录操作。首次安装依赖执行 `npm ci`；已有依赖无需重复安装。

```powershell
npm run demo:build
npm run demo
```

打开 [http://127.0.0.1:3001](http://127.0.0.1:3001)。Windows PowerShell若限制npm脚本，可改用 `npm.cmd run demo:build` 和 `npm.cmd run demo`。

演示命令实际构建并运行生产前后端，使用已有知识库；不读取环境文件、不继承模型密钥、不调用外部AI。现有 `.env` 保持原样。端口被占用时给本次终端设置 `$env:PORT='3015'` 后启动并打开对应地址，不要停止已有服务。

## 三分钟演示

1. 首页点击“开始应急演练”；第25模拟秒观察暴雨、室外签到台关闭与人员改道。
2. 暂停，进入“AI 决策分析”，点击“开始本地演示分析”。查看真实快照、准入原文、建议及风险。
3. 进入“方案对比”，运行原始方案与备用通道方案，操作同步时间轴。
4. 返回分析，申请应用；核对条件与风险，勾选人工确认并执行，也可明确拒绝。
5. 返回驾驶舱查看“本次执行回顾”，核对动作、快照编号及人员/队列变化；继续运行观察岗位到岗。
6. 保存演练报告并导出；刷新后重新打开已保存报告。

界面明确显示“本地演示 · 未调用模型”。规则不是Claude返回；证据来自真实正文检索。假设分支不会自动授权当前现场。详见 [演示脚本](docs/MVP_DEMO_SCRIPT.md)。

## 核心功能与架构

- 200名参与者＋10名工作人员，共210个真实模拟人物；保留原48×96 Sprite、行走、方向、路线、雨效和事件时间线。
- 播放、暂停、重置、倍速、人物/区域/签到台/路线交互、跨页面画布恢复。
- 中国官方正文检索，来源/版本/哈希/逐字引用及准入校验，未准入资料不能作为有效证据。
- 推荐与备选方案、资源前提、潜在副作用、同种子分支同步比较。
- 快照/演练/动作绑定、一次性人工审批、拒绝、重复执行保护和真实引擎回执。
- 前后快照差异、报告保存、恢复、Markdown导出与打印；保留九个原有中文页面。

React、TypeScript、Phaser 3、Node.js/Express。首页 `/` 与 `/simulation` 是同一驾驶舱，`/dashboard` 保留工作台。

实际快照 → 本地检索 → EvidenceValidator → 本地规则或既有Claude Provider → DecisionValidator → 人工审批 → SimulationCommandAdapter → 原引擎执行 → 回执与报告。

## AI服务配置

继续保留 OpenAI Next Credits、`openai-next-anthropic`、`claude-sonnet-5-5`、Anthropic Messages `/v1/messages`，默认地址 `https://api.openai-next.com`。唯一模型服务端变量是 `OPENAI_NEXT_API_KEY`，由持有者自行设置。无需Tavily、Google或第二把搜索密钥，MVP默认使用本地准入正文。

持有者配置好服务端环境后，可用普通模式：

```powershell
npm run build
npm start
```

开发模式 `npm run dev`：前端默认5173，后端默认3001，可通过 `PORT` 指定后端。普通模式沿用dotenv；演示模式跳过环境文件并禁用模型。真实调用仅在用户点击分析时发生；启动、刷新和模拟推进均不自动请求AI。失败显示实际错误，用户可主动改用本地规则演示，不伪造成功。SDK超时45秒，生产决策不自动重试。

不要在前端、URL、截图或报告中放置密钥。原接口字段仍为 `LIVE_AI`（真实Claude语义）和 `LOCAL_DEMO`，界面使用中文。**本轮真实Claude联调：NOT_TESTED**。[详细运行指南](docs/MVP_RUN_GUIDE.md)。

## 数据与已知限制

- 固定种子、初始暂停；首页预置人物尚未入场，不计入已到场/排队。站内导航保留状态，完整刷新重新准备演练，重置后可重复演示。
- 当前7份正文记录、6份可检索、3份准入；地方资料仍不完整。辅助索引、旧版本和模型知识不等于有效原文。
- 配置和最多20份报告保存在当前浏览器；本机单用户，没有跨设备同步或生产权限体系。
- 队列减少可能只是改道，启用不等于就绪；真实容量、伤亡、疏散成功率及事故概率暂不可用。
- 原30 FPS最低一秒标准仍为 **PARTIAL**（历史实测28.89）；本次不减少人物、动画或24 TPS，不继续极限优化。
- 模拟原型不能替代真实气象预警、正式应急预案或安全认证。

## 验证与交付

```powershell
npm test
npm run typecheck
npm run demo:build
```

本轮完整测试、浏览器结果见 [MVP最终报告](docs/MVP_FINAL_REPORT.md)、[测试摘要](artifacts/mvp/test-summary.json)、[验收结果](artifacts/mvp/acceptance-report.json)。历史阶段报告保留；不以历史PASS冒充本轮测试。

[素材导入](docs/ASSET_IMPORT.md) · [素材署名许可](docs/ASSET_CREDITS.md) · [运行指南](docs/MVP_RUN_GUIDE.md) · [比赛脚本](docs/MVP_DEMO_SCRIPT.md)
