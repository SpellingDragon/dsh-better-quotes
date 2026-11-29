# Proposal — harden-lineage-e2e

## Why

真实浏览器回归暴露了两条组件测试未发现的生产断链：血缘桥已含新边，阅读视图却在滚动前一直显示空态；会话转录虽有 session-anchor 测量模块，却没有生产入口调用它，因此无法从子会话继续嵌套 quote-fork。需要以真实交互症状为准修复并防止再次漏接线。

## What Changes

- 将血缘桥快照接入响应式 hooks 与 `workspaceFiles.changes`，Host 落盘后阅读视图、会话血缘页和来源钉自动更新。
- 在正文或桥快照对应的 DOM 提交后重新测量片段，消除 render 阶段读取旧 DOM 造成的空列表。
- 将 session 转录选区接入会话 overlay，复用空子会话首消息协议，沿桥回溯完整父链并继承父会话工作区。
- 以真实浏览器覆盖文档/PDF fork、边注、讨论、脑图、分析派发和拖放；核对原生文件对话框及附件入口的已承诺边界。

## Capabilities

一级仅定义编排契约；领域验收规格下沉到 `changes/01-live-lineage/`、`changes/02-session-nested-fork/`、`changes/03-entry-regression/`。

### New Capabilities

- `orchestration`: 症状直译、叶任务派发、真实消费者和独立放行证据。

### Modified Capabilities

无。

## Impact

影响 `src/client/interaction.ts`、阅读/会话选区组件、血缘面板与相关测试；复用现有 session 消息 envelope、storageDomain registry、workspaceFiles Remote 和 dsh slots。不改变 dsh 核心、SESSION_FORMAT_VERSION、模型可见协议或既有整消息引用功能。
