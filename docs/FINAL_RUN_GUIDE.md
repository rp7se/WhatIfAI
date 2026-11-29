# 最终运行指南
Node.js 22.12+。首次npm.cmd ci；本轮没有安装新依赖。
本地演示：npm.cmd run demo:build，然后npm.cmd run demo；访问http://127.0.0.1:3001，不调用模型。
开发：npm.cmd run dev；前端5173、后端3001。
真实模式持有者在服务端配置OPENAI_NEXT_API_KEY，AI_MODEL=gpt-6.1-sol，AI_PROVIDER=openai-compatible，AI_BASE_URL=https://api.openai-next.com。不要发送密钥到聊天或提交Git。此处只是运行说明，本轮禁止真实请求。
回归：npm.cmd run typecheck；npm.cmd test；npm.cmd run build；npm.cmd run demo:build。
当前历史引用修复离线通过，历史决策仍条件不足，不得宣称真实全链路PASS。

最终终止状态：PARTIAL，开发停止。历史stagger方案无证据ID，双方案准入条件正确拒绝；不开放历史结果执行。比赛展示使用明确标注的LOCAL_DEMO，详细结果见FINAL_ENGINEERING_CLOSURE_REPORT.md。
