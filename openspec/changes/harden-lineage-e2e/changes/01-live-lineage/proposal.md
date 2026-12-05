# Proposal — 01-live-lineage

父变更：`harden-lineage-e2e`（依赖既有 lineage bridge 与 reading view）。

修复桥已更新但 UI 不更新、正文提交时读到旧 DOM 的真机问题。

## 边界与依赖

- 依赖：`createLineageBridgeSource`、`workspaceFiles.changes`、renderer hooks。
- 被依赖方：阅读视图、会话血缘页、来源钉、脑图复用同一桥读语义。
- 接口面：LineageBridgeState 经 hooks 发布；组件仍在提交后测量 DOM。
- 禁止：轮询替代通知、修改 registry truth、render 中假定新 DOM 已存在。
