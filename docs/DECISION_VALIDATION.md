# 校验与执行

DecisionActionRegistry 枚举原动作；DecisionValidator 复用 prerequisites/canApply，并补 AI 链路检查；SimulationCommandAdapter 只调用原 requestAction/confirmAction。拒绝任意代码、坐标和世界状态修改。

- 第二签到台：备用台真实存在且未启用、已安装、设备/空间/预算满足、暴雨前提、合格空闲人员、通行和紧急出口约束。验证实际被原引擎选择的具体人员，途中或忙碌者不能被视为立即可用。
- 工作人员调配：原引擎选择的人真实存在且在岗、其具体路线可达、目标区域有效，调配后原主会场仍有人留守。
- 全部动作：演练未停止或完成、未重复、当前版本一致、方案有执行资格，用户必须明确确认。概念方案不显示应用按钮。

后端逐项提供 satisfied/missingReason，前端展示后弹出原人工确认组件，填写操作人、勾选确认后提交。

## 版本与一次性授权

主动分析时暂停并导出 checkpoint，使用稳定排序 JSON + SHA-256 计算版本。后端通过原 checkpointValidation 重建，重建 worldState 必须与提交世界一致。分析绑定 scenarioId/eventId/snapshotVersion；validate/apply 都必须重新读取当前世界并与之匹配。

validate 发放两分钟一次性 token，绑定 analysisId/decisionId/version。apply 同步消费执行权后再等待回执，阻止并发重放，原引擎再次检查执行条件。未经确认、凭证错误/过期、世界变化均不执行。

浏览器接收前再核对当前 checkpoint 与回执版本。期间继续、重置、切换时不覆盖新世界；旧建议只能查看。reset/切换沿用 revision 清理前端状态和中止请求。前端中止不保证免除已发生的上游费用，服务端可能继续到自身超时。

这是本机单用户原型，无账户、多人权威世界或签名存档。SHA-256 是一致性标识，不能作为恶意客户端的身份授权。正式部署还需权威世界与用户权限。
