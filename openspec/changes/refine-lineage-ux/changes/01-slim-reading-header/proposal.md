# Proposal — 01-slim-reading-header

父变更：`refine-lineage-ux`（进度由一级 checkbox 跟踪）。

## Why

阅读视图顶部目前三行：标题/路径/返回、路径输入+浏览文件+打开、PDF 翻页/缩放/文本层。用户的直接反馈是“上方内容太多了”。草图中的目标形态是单行工具栏 + 溢出菜单。

## What Changes

- 新增 `ReadingHeader` 展示组件：一行内放文档标题、PDF 控件槽、⋯ 溢出菜单；返回按钮保留在行内。
- 溢出菜单内提供：路径/URL 输入与打开、浏览文件、返回会话、复制路径；空地址提交仍打开原生选择器。
- `PdfToolbar` 由独立一行改为放进头部控件槽，保留翻页、页码跳转、缩放、文本层开关。
- 标题取文档 basename 或 URL host；完整地址放在 tooltip 与菜单中。
- 既有 `pathInput` seed 到达时自动打开菜单并聚焦输入。

## 边界与依赖

- **依赖**：ReadingView 现有的 request/load/close/pickDocument、PDF reader 状态、address 文本与 `pathInput`；原生选择器由注册面持有。
- **被依赖方**：03 的 toast 与 02 的右栏共用同一个阅读视图根节点；本域只改顶部 chrome，不改右侧分栏。
- **接口面**：`ReadingHeader` 的 props（title、addressText、pdfControls、onOpen、onBrowse、onBack、onCopy、openSeed、onOpenSeedConsumed）在 W0 冻结；`ReadingViewInjected` 不新增字段。
- **禁止**：不新增内容源；不改 quote-fork 数据；不移除原生选择器、拖放或返回；不把菜单/标题渲染进 `[data-bq-reading-body]`（正文是锚点测量的投影）。

## Capabilities

### New Capabilities

- `reading-chrome`: 阅读视图的单行工具栏、溢出菜单与内联 PDF 控件。

### Modified Capabilities

无。

## Impact

影响 `src/client/reading/ReadingView.tsx`、新的 `src/client/reading/ReadingHeader.tsx`、`src/client/pdf/PdfToolbar.tsx`（仅样式/放置）、locale、styles 与阅读视图测试。不触及 dsh 核心、Host 或持久化。
