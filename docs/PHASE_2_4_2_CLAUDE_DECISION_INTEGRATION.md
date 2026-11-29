# Phase 2.4.2 Claude 决策工程正式交付

日期：2026-11-29（Asia/Shanghai）。从现有三十个交接文件续接，保留已有功能和修改。

| 类别 | 状态 |
|---|---|
| ENGINEERING_IMPLEMENTATION | PASS |
| AUTOMATED_TESTS | PASS |
| BROWSER_ACCEPTANCE | PASS（12/12，真实浏览器、Mock模型） |
| REAL_API_VALIDATION | PENDING |

## 工程现状与范围

工程基于现有 React / TypeScript / Node / Phaser。继续使用 OpenAI Next Credits、`openai-next-anthropic`、`claude-sonnet-5-5` 与 `/v1/messages`，服务端变量仍为 `OPENAI_NEXT_API_KEY`。没有新增搜索服务或依赖，没有修改密钥，没有真实模型或外部搜索调用。

原有工作区没有 Git 元数据，因此交付的是 SHA256 基线核对清单，不提供不存在的分支或 Git diff。三十个交接文件均存在，原实现得到保留并增量修复。相对本阶段前代码基线，共改动31个生产/测试/配置文件：20个已有文件（包含知识库manifest元数据）及11个新增文件。交付辅助脚本、报告、日志、截图不计入这31个。

工程初始审查见 `artifacts/phase2-4-2/initial-audit.json`；完整模块审查与架构见 `artifacts/phase2-4-2/architecture.md`。逐文件清单、状态和 SHA256 见 `modified-files.json`，三十文件续接前记录见 `continuation-before.json`。

## 已实现的决策闭环

1. 用户事件作为待核实报告保存；引擎快照另行提供参与者、未到场、工作人员岗位、区域、队列、设施和已触发事件。
2. 本地检索复用现有正文和 EvidenceResearchService。缺失字段明确 unavailable，索引摘要不当作正文，官方资料的适用主体与范围保留。
3. Claude 上下文包含实际现场、支持的四种动作与执行前提、具备准入资格的证据原文和 sourceId。用户与资料文本作为不可信数据处理。
4. 正式 PDF 决策使用扩展 JSON Schema，要求多方案、推荐理由、备选不优先原因、资源与限制、连锁假设、监测、不确定性和逐条引用。
5. EvidenceValidator 校验本次来源、文档/片段、正文哈希、页码与条款、逐字引用和证据类型。数字事实与快照逐项核对，未知动作/参数、假法规、错引文均拒绝。
6. 用户可比较、切换、拒绝、取消、重新分析。审批必须另行校验最新快照并明确勾选确认；凭证绑定上下文与动作内容且只能消费一次。
7. 既有 SimulationCommandAdapter 调用原引擎，返回真实执行前后指标、岗位目标、设施与事件差异；没有让模型直接控制 Phaser。

## 知识库盘点与限制

四份本地正文均存在且哈希匹配；十条资料仍只有索引。气象灾害防御条例、高等学校消防安全管理规定可在对应适用范围内作为证据；2024应对法PDF的官方原件来源追溯尚未完成，2025总体预案版本/效力尚未完全确认，均不纳入本次有效决策依据。不是将四份资料一律标记为已验证。

本轮只调整 manifest 中的审核元数据。四份原始PDF、全部已核验正文及OCR文件未修改，SHA256核对见 `security-integrity.json`。无资料/证据不足时仍返回明确不足状态，不推荐可执行方案。

## 续接修复

- 执行失败、超时、部分结果与畸形回执增加结构化失败回执。只展示已知执行前状态，后状态和成功动作无法核实则显示不可用；凭证仍失效，不重放。
- 浏览器发现失败后旧方案仍可申请：页面和 hook 均增加终态保护，后端保护不变；已在实际浏览器与 Mock 测试中重测。
- 验证失败后的明确拒绝/丢弃采用合法状态转换，不授予执行权限。
- 新增审批SSR检查精确选取人工确认复选框，避免误选用于方案比较的复选框。原有测试文件未改动。
- 只读 smoke 准备阶段增加实际本地证据状态；提供确定性独立引擎快照夹具，不推进用户正在运行的演练。

## 验证结果

| 项目 | 实际结果 |
|---|---|
| 原有基线 | 383/383通过；原测试文件哈希不变，383个测试名称仍通过 |
| 新增测试 | 113通过 |
| 全量测试 | 496通过，0失败，0跳过，0待办；37个测试文件 |
| TypeScript | PASS，`tsc --noEmit` |
| 前端生产构建 | PASS，Vite现有生产配置，禁止环境文件发现 |
| 后端生产构建 | PASS，既有esbuild生产参数，生成 `dist-server/index.js` |
| 浏览器 | 12项实际操作全部PASS；明细和截图见浏览器报告 |
| 只读准备命令 | PREPARED；本地资料ready；logicalCalls=0、approved=false、executed=false |
| 真实API | 未运行，PENDING |

测试使用隔离 Vitest 配置，包含全部原有测试，仅禁用环境文件发现。没有修改真实.env，也没有删除、跳过或放宽原有断言。构建出现已安装Zod的PURE注释警告和前端包体积提示，未阻断构建，不声称已完成包体优化。

实际执行的离线验证命令：

```powershell
# 子进程只使用隔离环境路径，不读取真实.env。
$env:DOTENV_CONFIG_PATH='C:\Users\LEGION\Desktop\WhatIfAI\artifacts\phase2-4-2\empty-env\no-env-file'
$env:OPENAI_NEXT_API_KEY=''
npm test -- --config artifacts/phase2-3-2/vitest-isolated.config.mts --reporter=json --outputFile=artifacts/phase2-4-2/final-tests.json
npm run typecheck
node --import tsx artifacts/phase2-3-2/build-isolated.mts
npm run test:ai:decision:smoke
```

最后一个命令默认仅准备本地分析，未启用 `--allow-real-api`。该命令本身只读取快照和知识库，不审批、不执行。随附 `smoke-snapshot.json` 来自独立确定性引擎第70秒夹具，不是声称来自当前浏览器的实时导出。

## 交付文件

- `artifacts/phase2-4-2/architecture.md`：工程现状、模块审查、来源资格与保护边界。
- `artifacts/phase2-4-2/modified-files.json`：31个代码/测试/配置文件与三十交接文件完整性。
- `artifacts/phase2-4-2/test-summary.json`：基线、新增与全量测试和构建结果。
- `artifacts/phase2-4-2/final-tests.json`：Vitest原始全量结果。
- `artifacts/phase2-4-2/typecheck-final.log`、`build-final.log`：实际检查日志。
- `artifacts/phase2-4-2/acceptance-report.json`：四类最终状态与遗留事项。
- `artifacts/phase2-4-2/browser-acceptance-report.md`：12项实际浏览器验收与截图说明。
- `artifacts/phase2-4-2/security-integrity.json`：PDF/正文/原测试/引擎/锁文件哈希核对及.env元数据核对。
- `artifacts/phase2-4-2/browser-*.jpg`：真实页面截图，无生成/拼接截图。

## 尚未解决与下一步

- **真实API尚未验证**：网关能否接受完整决策Schema、真实模型能否持续满足严格引文与多方案约束、实际延迟及额度尚未验证。Mock通过不证明这些事项通过。
- **需要人工处理**：补齐法律PDF官方原件来源证明、确认2025预案版本及现行效力，后续为十条索引导入真实正文。
- **现有引擎限制**：一个方案只有一个原子动作；异常“部分成功”整单拒绝，不扩展为多动作部分提交。不提供现实安全认证或定量因果预测。
- **部署限制**：本地可信演示的快照观察不等于独立权威多用户世界；本机操作人文本也不等于账户认证。
- **无已发现回归**：全部基线与实际浏览器闭环通过；不外推到未测试设备、真实AI或多用户生产部署。

下一步先人工阅读浏览器报告和截图。如需复核，可在项目目录运行默认的 `npm run test:ai:decision:smoke`，只会产生PREPARED/PENDING本地报告，不调用AI。审核通过后，另行明确授权一次真实决策联调，再执行已有的显式真实模式；本轮没有执行该模式，也不自动进入下一阶段。
