# Phase 2.3.2 验收报告

日期：2026-11-28。本轮无真实 API 请求，无额度消耗；未读取真实密钥，未修改 .env。

## 实际结果

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 修改前完整回归 | PASS | 28 文件，209/209；artifacts/phase2-3-2/baseline-tests.log |
| 原 177 项测试保留 | PASS | Phase 2.2 已扩展为 209；本轮所有原测试文件逐文件哈希一致，且完整回归通过 |
| 新增纯 Mock 测试 | PASS | tests/search-observability.test.ts，39/39 |
| 修改后完整回归 | PASS | 29 文件，248/248，21.74 秒；final-tests.log |
| TypeScript | PASS | npm run typecheck，退出码 0；typecheck.log |
| 生产构建 | PASS | 复用原 Vite 配置及原 esbuild 参数，退出码 0；build.log |
| 前端及模拟引擎未修改 | PASS | src 全目录哈希比对；scope-verification.json |
| 原业务证据验证保留 | PASS | EvidenceValidator 仅更换 AIServiceError 导入来源，验证正文完全一致；EvidenceResearchService 等业务文件哈希未变 |
| 依赖与脚本定义保留 | PASS | package.json 哈希一致，无安装依赖 |
| 实际网关搜索兼容性 | BLOCKED | 按本轮约束未执行真实测试，等待单独授权；不是 Mock 测试失败 |

原 177 项的历史基线见 docs/PHASE_2_1_TEST_REPORT.md；扩展到 209 项的记录见 docs/PHASE_2_2_TEST_REPORT.md。本轮未删除或改写任何原测试文件。

## Mock 覆盖

| 要求 | 结果 |
| --- | --- |
| 1 正常请求与结果 | PASS |
| 2 多工具请求 | PASS |
| 3 缺少匹配结果，包括部分请求缺失 | PASS |
| 4 合法空数组 | PASS |
| 5 原生工具错误及数组包装错误 | PASS |
| 6 未知结果包装与孤立结果 | PASS |
| 7 来源 URL 缺失 | PASS |
| 8 非法协议、凭据 URL、非法字符串 | PASS |
| 9 原生引用字段提取 | PASS |
| 10 引用 URL 与来源不符 | PASS |
| 11 缺少 citation 或原生必需字段 | PASS |
| 12 pause_turn 完整加密块续接 | PASS |
| 13 continuation 上限 | PASS |
| 14 usage 缺失 | PASS |
| 15 原生请求统计缺失，含跨轮缺失与显式 0 | PASS |
| 16 stop_reason 与未完成输出 | PASS |
| 17 零来源不得 VERIFIED | PASS |
| 18 缓存不得成为实时搜索 | PASS |
| 19 来源、原始引用、合格引用分别计数 | PASS |
| 20 敏感内容、未知错误与异常消息不进入诊断 | PASS |

另覆盖 HTTP 来源不能绕过既有 HTTPS 白名单、未知 citation 类型、缺少来源 encrypted_content、实际注解缺失、正常 Mock Smoke PASS，以及模型标识／最终文本不合格时禁止 PASS。参数化用例合计 39 项。

## 隔离执行方式

为遵守“不读取真实密钥”，测试和构建均将 DOTENV_CONFIG_PATH 指向不存在的隔离路径、将子进程 OPENAI_NEXT_API_KEY 置空，并把 Vite 的 envDir 指向隔离目录。没有编辑任何环境文件，也没有使用真实 Smoke CLI。

测试使用原 Vitest 配置，加隔离 envDir；代理集成测试中的 Vite createServer 也保持真实代理，只关闭环境文件发现。原用例照常运行。新增测试全局拒绝真实 fetch，Provider 仅使用注入的 Mock fetch。

构建依次执行 npm run typecheck 与 artifacts/phase2-3-2/build-isolated.mts。后者复用现有 vite.config.ts 的全部构建选项，关闭环境文件发现，再以 package.json 原有参数打包 server/index.ts；没有修改生产配置或 build 脚本。Vite 完成 2388 模块构建，16.06 秒，后端 dist-server/index.js 生成成功。

构建仍有第三方 Zod 注释标记警告及既有大 chunk 提示；不影响退出码，本轮没有扩大范围修改前端分包。

## 修改文件

| 文件 | 改动 |
| --- | --- |
| server/ai/SearchDiagnostics.ts | 新增纯解析器、统计、安全摘要与严格状态门槛 |
| server/ai/OpenAINextAnthropicProvider.ts | 接入诊断、严格搜索判定、保留续接与错误诊断 |
| server/ai/AIProvider.ts | 增加可选诊断／缓存标记与状态类型 |
| server/ai/OpenAIGateway.ts | SDK 错误分类时保留诊断 |
| server/ai/EvidenceValidator.ts | 仅导入路径调整，避免模块循环 |
| server/ai/providerSmoke.ts | 分开报告模型／工具／来源／引用与状态，收紧 PASS、缓存与脱敏 |
| scripts/smoke-provider.ts | 真实 Smoke 使用新的时间戳文件，保留旧真实报告 |
| tests/search-observability.test.ts | 新增 39 项 Mock 验证 |
| docs/SEARCH_OBSERVABILITY.md | 字段、状态、验证规则、隐私与待联调问题 |
| docs/PHASE_2_3_2_TEST_REPORT.md | 本验收报告 |

验证辅助脚本、备份及日志位于 artifacts/phase2-3-2；dist 与 dist-server 为生产构建产物。未改动前端布局、模拟引擎、EvidenceResearchService、Decision Engine、DecisionAnalysis、Human Approval、DecisionValidator 或 SimulationCommandAdapter。

## 诊断样例（仅 Mock）

```json
{
  "diagnosticSource": "MOCK",
  "realAPI": false,
  "modelCallSucceeded": true,
  "modelResponseComplete": true,
  "stopReason": "end_turn",
  "contentBlockTypes": ["server_tool_use", "web_search_tool_result", "text"],
  "toolUseRequestCount": 1,
  "toolResultBlockCount": 1,
  "matchedToolResultCount": 1,
  "recognizedResultCount": 1,
  "sourceUrlCount": 1,
  "citationCount": 1,
  "nativeSearchRequestCount": 1,
  "parseWarnings": [],
  "searchState": "VERIFIED",
  "status": "PASS"
}
```

完整实例及六种失败／缺失场景见 artifacts/phase2-3-2/mock-diagnostics.example.json；包含工具 ID 别名、结构摘要及 usage 缺失时的 null。

本轮到此停止。下一次真实调用需另行授权；此前 PARTIAL 的实际网关返回形状与外部搜索执行情况仍未确认。
