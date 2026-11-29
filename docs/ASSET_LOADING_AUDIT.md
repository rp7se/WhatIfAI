# 素材与渲染审计（实施前）

日期：2026-11-26。先检查原工程，再增量实施模拟驾驶舱。

## 已复现与已确认

- 根路径重定向 `/dashboard`，模拟页是指标、画布、趋势、事件、明细、因果图构成的长页面，画布高度被挤压。
- 用户现有 `3002/simulation` 标签显示人物/环境校验失败与程序备用图。重新启动项目并打开 `5173/simulation` 后原素材成功显示，原 PNG 并非普遍损坏。此前验收结束曾关闭服务，已打开的旧页面继续切换/重建 Phaser 时无法请求资源，这是可确认的生命周期问题；尚不能据此认定所有失败都只有这一个原因。
- `SimulationCanvas` 捕获异常时丢失 URL、HTTP 状态和解析详情，清单解析后立即显示“已加载”，早于 Phaser 图片解码/尺寸核验，失败后也未刷新成功文案。需要逐文件诊断、明确状态及重试。
- 实际人物根目录为 `public/assets/characters/ModernTownCharactersVol2_FreeSample_v1.0/`（包内含同名嵌套目录）；环境根目录为 `public/assets/environment/modern-office-tileset-16x16-free-sample/`。不是猜测的 modern-town 简写路径。两包已有原图、清单及许可。当前清单选择 3 张实际 336×384 PNG（48×96、7列4行）；4角色共享其中3张，工作人员/负责人使用程序岗位标识。四方向及待机/行走/坐姿来自原始动画元数据，不重新猜测。
- `npm run assets:audit` 已实际解码原 PNG。全部原始 PNG 由既有回归测试校验字节、尺寸与 alpha；不修改原文件。
- 工作区递归检索没有找到 `villager_npc_spritesheet.zip`，不猜测外部路径。若需改用该包，请放入 `public/assets/characters/villager_npc_spritesheet.zip`；当前使用已可用 modern-town，不等待缺失包阻塞工作。
- 自有 A*、拓扑谓词、邻近占位索引、世界检查点、事件因果与分支均已实现，继续复用。

## 性能问题

- Hook 每50毫秒推进后生成完整快照并触发整个 Workspace 的 React 更新；画布与统计没有分频。
- 场景每帧重绘全部路径、改道标识与热力；每人每帧重复设置动画/深度，分配坐标对象并解析岗位颜色。
- 现有 FPS 由 Scene.update 的实际时间测得，但遇可见人数或推断的暂停/运行状态变化会重置，且只保留1800帧；短窗口与旧长采样不能直接比较。不能用它证明稳定60秒达标。
- 旧页面显示的70或240帧是当时短窗口实测值，不是模拟 TPS，但窗口含义不清且不是同一次测试。新监测必须基于实际提交渲染帧，分别给出完整窗口平均、P95、TPS、更新耗时、人数、活动动画与当前采样时长。

## 实施范围

新增驾驶舱页面和中文词条；修改 Shell、启动行为、低频 React 快照、实际资源诊断、Phaser 静态/动态分层与交互、统一性能采样；保留原全部业务页面和接口。自动演示不调用外部 AI，只明确点击分析时调用已有接口。普通浏览器限制下提供可退出的应用内全屏布局，同时诚实显示原生全屏状态。

交互参考 [SUMO 行人模型](https://github.com/eclipse-sumo/sumo/blob/main/docs/web/docs/Simulation/Pedestrians.md) 和 [SUMO GUI](https://github.com/eclipse-sumo/sumo/blob/main/docs/web/docs/sumo-gui.md) 的对象选择、跟随、路线与摄像机操作；不复制源码、不引入 SUMO。

实施后的逐文件 HTTP、解码和验收结果将在下方补充。
