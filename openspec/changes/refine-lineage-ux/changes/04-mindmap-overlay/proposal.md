# Proposal — 04-mindmap-overlay

父变更：`refine-lineage-ux`（依赖 02 的树头部“展开”入口；复用既有 mindmap store、tidy-tree 与分析命令）。

## Why

脑图 overlay 已存在，但实测是约 600px 宽的窄弹窗：左侧文档列表、右侧极简树，没有缩放/适应控件，也没有当前会话高亮；与草图 4 的“宽画布节点关系总览”差距明显。用户已确认草图 4。

## What Changes

- overlay 改为宽画布：头部放标题、文档选择（多根时）、缩放 −/百分比/+、适应、刷新、分析、关闭；画布占满剩余空间。
- 节点卡片显示标题与片段摘录；文档根、会话、墓碑各有可辨识样式；当前会话高亮；stale 边保持虚线并保留关系。
- 增加缩放/适应与滚动平移；点击节点进入会话并关闭 overlay（既有语义）。
- 关系树头部“展开”通过 `summon(rootDocumentId)` 打开当前文档的脑图；侧栏入口与快捷键继续共用同一 store。
- 保留既有“开启分析”、刷新、关闭与空态/失败态。

## 边界与依赖

- **依赖**：`MindmapStore`（panelOpen/load/selected）、既有 `MindmapGraph` 与 `tidy-tree`、`openAnalysis`、`LINEAGE_TAB_ID` 无关。
- **被依赖方**：02 的树头部入口；03 不依赖本域。
- **接口面**：`registerMindmap(ctx)` 返回 `{ dispose, summon(rootDocumentId?) }`；`LineagePanelInjected.openMindmap(rootDocumentId?)`；overlay 的缩放状态留在组件内，不入 store。
- **禁止**：不新写布局算法；不改 bridge 读取或分析命令；不持久化缩放/选中；不改变点击节点进入会话的语义；不删除侧栏入口或快捷键。

## Capabilities

### New Capabilities

- `lineage-mindmap`: 图形化脑图 overlay、缩放/适应与从关系树打开。

### Modified Capabilities

无。

## Impact

影响 `src/client/mindmap/*`（panel、graph、styles、locales、registration）、`src/client/index.ts`、`interaction.ts` 的注入面与既有脑图测试。桥、store 数据形态与 Host 不变。
