# 开源依赖与架构参考

本阶段仅新增 `@xyflow/react`（React Flow）用于真实事件图，没有从参考仓库复制源代码。原人物和环境许可继续保留在素材包及 ASSET_CREDITS.md。既有运行时依赖沿用 package-lock.json 所锁定版本及各自许可。

实际参考：

- Phaser：https://github.com/phaserjs/phaser （现有渲染依赖，场景与 Sprite 生命周期）
- Mesa：https://github.com/mesa/mesa （仅参考 Agent/空间/调度/采集分离，未引入 Python）
- PathFinding.js：https://github.com/qiao/PathFinding.js （仅参考网格可通行性概念，复用项目原有 A*）
- RVO2：https://github.com/snape/RVO2 （仅参考全局路径与局部避让分工，本项目不是 ORCA 实现）
- React Flow：https://github.com/xyflow/xyflow （MIT 依赖，受控真实节点与边；界面提供项目署名链接）
- LangGraph：https://github.com/langchain-ai/langgraph （仅参考检查点、状态转换和人工审批，未引入框架）

## React Flow 随包许可

MIT License

Copyright (c) 2019-2025 webkid GmbH

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
