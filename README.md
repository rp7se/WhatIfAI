# WhatIfAI：校园暴雨演练与辅助决策 MVP

面向校园活动组织者，通过200名参与者和10名工作人员的Phaser模拟场景，观察暴雨、队列、岗位及服务点变化，再结合中国官方本地资料审阅方案。模拟不是实地安全认证。

## 最终状态：PARTIAL，开发终止
GPT-6.1 Sol历史真实调用HTTP200且Schema通过。引用条/项定位误判已修复，原响应离线引用验证通过；完整业务结果仍为insufficient_context，不可执行。本地Demo可以展示人工审核入口，但不能冒充真实GPT全链路成功。最终报告见[工程收口](docs/FINAL_ENGINEERING_CLOSURE_REPORT.md)。

## 功能与架构
React/TypeScript界面 → Phaser真实快照 → Express → 邯郸地区本地资料检索与准入 → GPT Chat Completions → 严格Zod → 原文/页码/条项/哈希验证 → 决策条件 → 人工审批 → 模拟命令 → 回执 → 报告保存恢复。
原始PDF和已核验正文保留；未核实版本不得作为有效决策证据。模型不能直接执行，审批凭证绑定快照与动作哈希，并限制一次使用。

## 安装和启动
Node.js 22.12+。首次安装 `npm.cmd ci`。

```powershell
npm.cmd run demo:build
npm.cmd run demo
```
访问 http://127.0.0.1:3001 。Demo不读取真实.env，不调用模型或搜索。

开发：`npm.cmd run dev`，前端5173、后端3001。
生产：`npm.cmd run build` 后 `npm.cmd start`。

## GPT配置与模式
服务端使用已有OPENAI_NEXT_API_KEY，禁止提交密钥。目标AI_MODEL=gpt-6.1-sol、AI_PROVIDER=openai-compatible、AI_BASE_URL=https://api.openai-next.com。Chat Completions实际地址为https://api.openai-next.com/v1/chat/completions；结构化输出用response_format.json_schema，非流式且SDK重试0。
- LOCAL_DEMO：本地规则，不耗外部模型额度。
- MOCK：自动化测试假响应，不算真实模型验证。
- LIVE_AI：真实模型结果通过业务链路；HTTP200或Schema通过不能单独证明可执行。
本轮已禁止新真实请求，历史证据仅作审计。历史Claude适配器及兼容默认仍留存，生产app显式注入GPT工厂，不把历史代码当成当前模型证明。

## 回归
```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run demo:build
```
本轮714/714测试通过。自动化覆盖审批、旧快照、重复执行、回执和报告持久化；不等于全部浏览器尺寸现场验证。

## 比赛演示
1. 启动Demo，说明未调用模型。
2. 开始210人演练，模拟第25秒暴雨触发，观察室外签到关闭。
3. 暂停，运行本地分析，查看证据、风险和方案。
4. 打开审核弹窗，解释人工确认与快照绑定。本轮助手没有批准或执行。
5. 由现场操作者本人决定是否执行；之后可展示回执及保存恢复报告。

## 限制
历史GPT stagger方案没有evidenceIds，达不到可执行证据条件；只有一个证据合格候选，既有至少两个可行方案策略使最终状态为insufficient_context。不是引擎不支持，也不是整体证据包缺失。
三种指定分辨率与完整浏览器报告恢复未完成；全历史安全扫描不保证覆盖未知格式凭据。本机单用户原型，无生产权限体系。天气是演练脚本，真实容量、伤亡、疏散成功率不可用。

[架构](docs/FINAL_ARCHITECTURE.md) · [运行指南](docs/FINAL_RUN_GUIDE.md) · [演示脚本](docs/FINAL_DEMO_SCRIPT.md) · [引用根因](docs/FINAL_CITATION_ROOT_CAUSE.md)
