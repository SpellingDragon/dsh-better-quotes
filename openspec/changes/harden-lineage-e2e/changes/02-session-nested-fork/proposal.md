# Proposal — 02-session-nested-fork

父变更：`harden-lineage-e2e`（依赖 01 的当前桥快照）。

将已有 session-anchor 测量模块接入真实会话，支持嵌套 quote-fork 与回父导航。

## 边界与依赖

- 依赖：`measureSessionSelection`、`SelectionPopup`、`buildParentChain`、`sessions.create/using`。
- 被依赖方：全屏子会话、嵌入讨论、会话血缘页、脑图。
- 接口面：`conversation.input.overlay` 的 session-scoped 贡献；SessionQuoteForkRequest；parentOf 回溯。
- 禁止：native fork、无根会话编造 root、跨消息选区猜测 message、重复共享面写入。
