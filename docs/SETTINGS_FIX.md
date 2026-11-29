# Phase 2.2 设置页保存修复

## 根因与修复

原 Vite 字符串代理自动使用 changeOrigin:true，将 Host 改为后端地址，而浏览器 Origin 仍为前端地址。后端同源校验因此返回403。

当前 `/api` 代理改为明确对象：target 仍由后端 PORT 决定，changeOrigin:false。后端原 Host/Origin 与 sec-fetch-site 校验完整保留，没有开放跨站写入或暴露局域网服务。

前端通过 `readSettingsResponse` 读取服务端中文 error，保留具体原因和 HTTP 状态；网络连接和非 JSON 响应有不同的中文提示。读取失败不再把未知配置状态冒充“未配置”。

## 两种密钥

- `OPENAI_NEXT_API_KEY`：OpenAI Next / Claude Messages 和原生搜索共同使用，只能由本人设置服务端环境；没有前端模型密钥输入或本地持久化。
- `TAVILY_API_KEY`：仍有旧 `/api/analyze` 用途，明确显示“备用检索服务（Tavily，旧接口可选）”。Claude 原生搜索不需要 Tavily。

GET 只返回配置布尔状态、模型及兼容性状态，不返回密钥。保留原来拒绝 openaiKey/clearAI 运行时模型凭据修改的规则；旧 Tavily 设置仍仅保存在服务进程中。

没有创建、覆盖或读取输出 `.env` 中的密钥内容，没有修改 `.env.example`。配置密钥仍由用户本人完成。真实搜索未验证时显示“实时搜索尚未验证或不可用”，本地索引不会显示为实时搜索成功。

## 验证

自动化启动真实的本机 Vite 代理和 Express 服务，使用 Mock 环境变量：同源 PATCH 返回200，外国 Origin 返回403；检查凭据不出现在响应或日志、不进入浏览器存储。另测服务端具体403/400错误和异常HTML响应的中文提示。

当前开发地址 `127.0.0.1:5173`、后端 `127.0.0.1:3001` 实际浏览器提交成功，显示“服务端配置已更新，本次服务进程立即生效”。提交没有输入新密钥、没有清除密钥，也没有调用模型。

截图：`artifacts/phase2-2/settings-saved.jpg`。本轮不运行任何真实 AI smoke。
