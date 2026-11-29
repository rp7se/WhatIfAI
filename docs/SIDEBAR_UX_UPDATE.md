# Phase 2.2 侧边栏交互

沿用 App Shell 和原导航项，只对已有窄栏增加覆盖式展开；其他页面原有宽栏不重新设计。

- 驾驶舱默认 64px，移动尺寸默认 58px；展开宽 224px。内容区域保留原窄栏边距，不跟随展开改变宽度。
- 精细指针悬停整个 aside 时展开，移出收回；导航图标、文字属于同一个悬停区域。展开不触发 React 状态更新或路由跳转。
- 键盘通过 `:focus-within:has(:focus-visible)` 展开；Escape 收起并离开当前导航焦点，鼠标点击后的普通焦点不会强制保持展开。
- 新增展开/收起按钮，触屏可点击固定展开；点击导航和遮罩可收起。保留原移动菜单入口。
- 尊重 prefers-reduced-motion；当前项继续高亮，根路径首页也有正确 aria-current。所有原有路由及浏览器导航保留。

没有修改 SimulationCanvas、Phaser 场景、useSimulation 或模拟引擎。原 Shell 仍保留已访问驾驶舱的挂载位置；展开只有侧栏宽度变化，不修改 canvas key，不创建新的 Game。

## 实际验证

内置浏览器记录：侧栏由 64px 展开至 224px 时，canvas 始终为 810×540，位置完全一致，DOM 中始终一个 canvas。当前页高亮和中文文字可见，键盘 Tab 展开成功，Escape 可收回。

运行演练后展开导航，“暂停演练”仍可用；往返工作台和驾驶舱后时间继续推进，没有回到初始状态，canvas 数量保持一。验收最后重置回 00:00。

390×844 尺寸下窄栏 58px、展开 224px，按钮状态及标签正确，没有横向溢出。**PARTIAL：没有真触屏硬件测试，也没有在系统层切换 reduced-motion；不将移动视口测试等同于真实触摸测试。**

自动化导航渲染测试隔离了浏览器专用的画布组件，只验证路由、选中项和可访问属性；不冒充 Phaser 生命周期实测。原生命周期与性能回归另外保留。

截图及测量：`artifacts/phase2-2/sidebar-collapsed.jpg`、`sidebar-expanded.jpg`、`sidebar-mobile.jpg`、`browser-checks.json`。
