# Proposal — 03-fork-flow

父变更：`refine-lineage-ux`（依赖 02 的关系树可见性；复用既有 `LINEAGE_TAB_ID` 与 Toast 原语）。

## Why

`createChild()` 创建子会话后无条件 `openSession`，文档 fork 也把读者带离文档；而进入 fork 子会话时，右侧血缘标签不会自动出现。用户要的是“fork 后能在右侧看到节点关系”，不是“fork 后必须离开当前阅读”。

## What Changes

- 文档片段 fork：创建成功后不切换会话，留在阅读视图；显示成功 toast，提供“查看”；新节点经既有桥 watch/重读进入关系树。
- “查看”与树节点点击走 `openChild`：进入子会话并自动展开“血缘”标签。
- 会话片段 fork：保持进入子会话，并在目标会话激活后自动展开“血缘”标签。
- 失败与 busy：不显示成功 toast、不打开会话，既有错误文案留在原处。

## 边界与依赖

- **依赖**：`sessions.create/using`、既有 bridge source 的重读与 watch、`Toast`（`dsh-client-ui-primitives`）、`sidebarRight.openTabIn`、既有 `LINEAGE_TAB_ID`。
- **被依赖方**：02 的关系树显示新节点；01 的阅读视图根节点承载 toast。
- **接口面**：`confirmQuoteFork(): Promise<{ childSessionId: string }>`；`ReadingViewInjected.openChild(childSessionId)`；`createChild` 不再自行导航。
- **禁止**：不改 quote-fork 首消息协议；不伪造桥节点或本地插入假行；不在失败时打开子会话；不关闭用户已打开的标签/窗口。

## Capabilities

### New Capabilities

- `quote-fork-flow`: 创建后的导航分流、成功提示与血缘标签自动展开。

### Modified Capabilities

无。

## Impact

影响 `src/client/interaction.ts`、`src/client/reading/ReadingView.tsx`、locale、fixture 与新测试。不改 Host、桥格式或 session 数据。
