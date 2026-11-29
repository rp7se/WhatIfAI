# 最终架构
React/TypeScript界面→真实Phaser引擎快照→Express决策服务→邯郸地区本地准入资料→GPT Chat Completions→Zod→逐字/页码/条项引用→决策条件→人工审批凭证→快照与动作哈希绑定→引擎命令→回执→本机报告存储。
模型不直接执行命令；LOCAL_DEMO独立。历史Claude适配器及测试留存，不作为app真实入口回退。本轮修复只增加引用条项精确定位，原文、哈希、页码、证据准入全部继续核验。

最终终止状态：PARTIAL，开发停止。历史stagger方案无证据ID，双方案准入条件正确拒绝；不开放历史结果执行。比赛展示使用明确标注的LOCAL_DEMO，详细结果见FINAL_ENGINEERING_CLOSURE_REPORT.md。
