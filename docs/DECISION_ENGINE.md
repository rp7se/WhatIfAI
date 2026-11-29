# 决策生成与模拟验证

两阶段调用：证据研究 web_search → Structured Decision Synthesis。后者使用 Responses text.format 的 json_schema/strict=true，由 Zod 生成严格 Schema：对象 additionalProperties=false，字段 required，可未知字段使用 null。模型没有世界修改函数。

ScenarioContext 从原引擎 worldState/snapshot 提取版本、时间、种子、当前/活动事件及因果、真实人数与岗位、区域、签到服务、队列、入口出口、障碍和已有决策。平均等待和延迟的原始单位是秒，占格率已为百分比。模型不接收所有参与者位置、操作人姓名或自定义叙述。事实由后端覆盖为引擎读数。

引擎只提供服务点开闭，未提供整个区域关闭属性，所以 closedZones=null，实际关闭/未启用的服务点列入 closedServiceStations。当地司法辖区、认证容量、实时天气保留 unknown/null。模型网格面积不是实地测量。

DecisionAnalysis 保存分析/场景/事件 ID、snapshotVersion、时间、状态、事实、假设、未知项、因果假设、两至三个方案、可空推荐、证据 ID、限制和 humanReviewRequired=true。每个方案含目的、理由、前提、预期作用、风险、失效条件、连锁影响、证据及 executable。

actionType 仅注册 add-lane/stagger/reassign/reorder 或不可执行的 baseline/conceptual。模型 executable=true 不能提高权限，后端结合证据、状态及引擎条件最终决定。证据/信息不足允许拒绝推荐，不宣称最优。拒绝未知 ID、额外字段、引用伪造、未完成/拒绝输出和生成的数值结果；叙述数字防护保守，可能拒绝无害数字，用户可重试或选择本地模式。

执行使用原 requestAction/confirmAction，记录 DecisionAction、WorldCommand 和因果事件。服务器不自动 step；备用台会真实分配人员和路线，人员到岗前不增加实际服务能力。前端核验 checkpoint 后让原 Phaser/hook 继续读取，用户继续演练才推进后续效果。

回执展示引擎前后真实排队、未完成需求、前往服务点、正在签到、平均等待、最大队列、签到、区域人数/模型占格率、岗位和延迟。人员改道时站定排队数可能瞬间下降，不能解读为需求消失或等待改善，页面明确解释。标为 before_after_actual，非独立反事实实验。原 comparison worker/独立分支对比功能保留。
