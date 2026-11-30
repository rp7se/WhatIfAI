# GPT-6.1 Sol 接入说明

当前生产 AI 适配器使用 OpenAI Chat Completions 兼容协议，连接 OpenAI Next Credits 的 GPT-6.1 Sol。旧 Anthropic Provider 仅保留为历史兼容代码，不是当前产品运行时的 GPT 路径。

## 服务端配置

在项目根目录自行创建或更新 `.env`：

```dotenv
OPENAI_NEXT_API_KEY=你的服务端API_Key
AI_PROVIDER=openai-compatible
AI_MODEL=gpt-6.1-sol
AI_API_BASE_URL=https://api.openai-next.com/v1
AI_REQUEST_TIMEOUT_MS=90000
PORT=3001
```

不要把密钥发送到聊天、提交到 Git、写入 `VITE_*` 变量或放进浏览器存储。仓库只提供空密钥示例。服务端读取 `OPENAI_NEXT_API_KEY`，浏览器只收到配置状态。

OpenAI Next Credits 官方 GPT-6.1 Sol 模型页公布的接口为：

- Method：`POST`
- URL：`https://api.openai-next.com/v1/chat/completions`
- Model：`gpt-6.1-sol`
- Authentication：`Authorization: Bearer <API Key>`
- Protocol：OpenAI Chat Completions

`AI_API_BASE_URL` 必须是带 `/v1` 的 Base URL，SDK 会追加 `/chat/completions`。如需尝试平台美国节点，可改为 `https://us.api.openai-next.com/v1`；同一 API Key 和路由适用。切换节点不是对真实可用性的保证。

## 启动与连接验收

```powershell
npm install
npm run dev
```

先在设置页点击“测试 GPT 连接”，或在终端执行：

```powershell
npm run test:ai:smoke
```

连接测试只发送一条最小 JSON Schema 请求，不发送当前校园模拟快照，不触发搜索、审批或模拟执行。它会产生一次真实模型调用，可能产生少量费用；只有本人主动点击或执行命令才会发出。

测试成功表示密钥、模型权限、Chat Completions 路由及本项目使用的 JSON Schema 请求格式完成了一次真实往返。它不代表完整决策链路已经通过。

## 产品中的完整 GPT 分析

1. 开始校园演练并等待暴雨事件发生。
2. 暂停模拟并点击“AI 分析当前事件”。
3. 默认使用本地知识库证据；该模式不需要额外搜索 API Key。
4. GPT 根据当前模拟快照和已准入证据生成结构化决策分析。
5. 服务端校验模型响应、引用、方案动作和引擎执行条件。
6. 只有通过所有校验的方案才进入人工审核。
7. 人工确认后，原模拟引擎才执行允许的模拟操作。

模拟指标仍由仿真引擎计算。模型不能直接修改世界、伪造证据或绕过人工审批。

## 超时与失败处理

- GPT SDK 自动重试固定为 0，避免超时后自动重放可能已被服务商接受的请求。
- 单次请求超时由 `AI_REQUEST_TIMEOUT_MS` 控制，允许 45,000–90,000ms。
- 请求超时不代表服务商没有收到请求，也不代表没有计费；应以 Credits 控制台的请求记录和账单为准。
- 本地诊断会记录 fetch 次数、HTTP 状态、阶段、取消/超时类别和允许的请求编号，不记录密钥、请求头或模型正文。
- 主域名的网络限制及美国节点说明以服务商当前文档为准。切换节点前先完成一次低 Token 连接测试。

## 当前协议边界

当前 GPT 适配器不执行模型工具调用，也不支持把 Anthropic 原生 `web_search` 工具直接传给 GPT。产品默认使用本地知识库证据模式；选择不支持的原生搜索模式会明确报错，不会伪装为实时检索成功。

## 验收标准

- 配置状态不等于连接成功；只有实际模型响应被完整接收并通过结构校验，状态才会变为已验证。
- 连接测试 PASS 不等于完整决策 PASS。
- 完整决策必须获得真实模型正文、通过证据与业务 Schema 校验，并显示 LIVE_AI。
- 人工审批与模拟执行必须分别验收；不能用 Mock、构建通过或本地预设结果冒充真实 GPT 成功。
