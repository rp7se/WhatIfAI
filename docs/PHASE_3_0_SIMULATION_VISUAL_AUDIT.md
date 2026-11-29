# Phase 3.0 模拟视觉与浏览器验收

2026/11/30 01:17:07。模拟驾驶舱：PASS；最终前台性能：PARTIAL；自然调度诊断：PARTIAL。

## 原素材与比例

asset-audit.json记录48张真实人物PNG；实际使用四角色48×96帧、336×384原图，缩放0.4166667，保持1:2比例与透明背景；未替换原文件、未引入新风格或猜测ZIP。现有许可证保留。安保使用既有安全岗位占位原画，程序岗位标记不冒充原包身份。原有方向/待机/行走映射不改，不添加伪造原生动作。

实际浏览器加载、解码、尺寸和Phaser纹理检查通过，资源加载失败0，页面异常0。210人持续运动样本每秒210动画。暴雨原天气覆盖、室外台关闭与26人重新规划在25秒实际发生，初始只是预告；不自动AI。

## 实际交互

- 点击S3原画显示安保岗位、实际位置(16,18)。
- 点击餐饮区显示原模型面积56平方米、认证容量未知。
- 点击签到台显示设备/就绪/预约队列，未将启用当成就绪。
- 点击P035真实路线(310,350)选择实际人物（状态以本轮记录为准），剩余27格。
- 事件弹窗显示25秒、26影响对象及已记录因果前项。
- 时间轴00:28→00:00→00:28恢复；主Canvas跨工作台保持同一实例，返回891×594。
- 两分支时间同步0到120:00，独立结果与即时执行回顾分开；即时执行前后均210实体，7→0排队不等于需求消失。

## 布局

1440×900、1366×768、390×844实际检查；23组最终页面检查横向溢出0。390报告按钮原溢出6px，已仅增加窄屏换行并重新生产构建/完整回归。桌面导航悬停224px，移出64px；手机按现有菜单按钮导航。手机保持比例、可交互，但210人个体细节适合桌面演示。

## 截图

首页native-raf-production-home.png；初始native-raf-production-initial.png；暴雨native-raf-production-rain.png；分析native-raf-production-analysis.png；原文native-raf-production-evidence.png；比较native-raf-production-comparison.png；拒绝/确认native-raf-production-approval-*.png；回执native-raf-production-receipt.png；执行native-raf-production-executed.png；前后native-raf-production-before-after.png；报告native-raf-production-report-restored.png。最终三尺寸页面为native-raf-responsive-*-final.png；最新性能为playwright-natural-foreground.png。全部在browser-screenshots，历史失败截图不删除。

## 数据界限

本轮模型为明确标注的Mock，真实本地检索/验证/审批/引擎执行；真实Claude NOT_TESTED。7份正文记录、6可检索、3准入沿用既有审核，不把未准入法规补成可信依据。未知现实指标继续显示未知或当前不可用。
