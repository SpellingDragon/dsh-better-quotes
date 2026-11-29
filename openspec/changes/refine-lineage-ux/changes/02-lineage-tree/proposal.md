# Proposal — 02-lineage-tree

父变更：`refine-lineage-ux`（依赖既有 lineage bridge 读面与 session catalog）。

## Why

右侧当前只列“片段锚点与视口相交”的子会话（`viewportChildren`），文档根、父会话与视口外子会话都不出现；会话右栏标签同样如此。用户看不到节点关系，只能看到一屏内的列表。

## What Changes

- 新增纯模型 `src/client/panel/lineage-tree.ts`：从 `LineageBridgeView` 派生“文档根→…→当前会话→子会话”的完整树，保留 stale 与墓碑，按锚点位置稳定排序。
- 新增展示组件 `src/client/panel/LineageTree.tsx`：缩进、默认折叠、当前节点高亮、片段摘录、定位/讨论动作、点击导航。
- 阅读视图右侧改为“节点关系 / 讨论”两页；关系页显示完整树，讨论页保留既有嵌入式会话。
- 会话右栏 `LineageTab` 复用同一棵树：显示当前会话的祖先链与当前子树，文档根可点击回到阅读视图。
- 注入面新增 `rootOf`、`titleOf`、`openDocument`、`openMindmap`；`measure` 与边注继续服务视口定位，不再决定树的行集合。

## 边界与依赖

- **依赖**：`LineageBridgeView.childrenOf/treeOf/parentOf/roots`、session displayTitle、阅读视图地址的 rootDocumentId；不新增 Host 数据。
- **被依赖方**：03 的 toast 后树即时可见；04 的“展开”入口挂在树头部。
- **接口面**：`lineageTree(input)`、`LineageTree` props、`LineagePanelInjected` 的四个新读面在 W0 冻结；`LineagePanel` 的 props 由行数组改为树结果。
- **禁止**：不写桥、不写 registry、不新建节点 store、不把视口过滤用于树、不删除墓碑/stale 行、不做重命名/删除/移动。

## Capabilities

### New Capabilities

- `lineage-tree`: 完整血缘树、两处分栏展示与节点导航。

### Modified Capabilities

无。

## Impact

影响 `src/client/panel/*`、`src/client/reading/ReadingView.tsx`、`DiscussionPane.tsx`、`interaction.ts` 的注入面、locale、styles 与既有面板/阅读血缘测试。`viewport-children.ts` 仍用于边注与定位，其位置比较器抽成共享纯模块。
