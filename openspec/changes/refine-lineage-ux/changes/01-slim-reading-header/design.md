# Design — 01-slim-reading-header

## Context

现有 `.bq-reading-header` 是 `flex-wrap: wrap` 的两行结构：heading（标题+路径）与返回按钮一行，path form（输入+浏览+打开）换到第二行；PDF 的 `.bq-pdf-toolbar` 是 header 的兄弟节点，形成第三行。原生选择器、拖放、返回与加载逻辑都在 ReadingView，注册面通过 `pickDocument` 注入。

## Goals / Non-Goals

**Goals:** 一行 chrome；入口能力不丢；PDF 控件与文档控件同排；菜单键盘可达；既有加载/错误/选择路径不变。

**Non-Goals:** 不改内容源或地址解析；不新增“访达中显示”（未确认 Host API，草图项暂缓）；不做响应式折叠以外的布局系统；不改正文测量区。

## Decisions

- **H1 单行结构。** `ReadingHeader` 输出一个 `.bq-reading-header` 行：`back`、`title`、`spacer`、`pdfControls`、`overflow`。所有子项 `flex: none`，标题 `min-width:0` 且省略；窄宽只缩标题，不换行。
- **H2 溢出菜单。** 一个锚在 ⋯ 按钮上的 popover：顶部是地址输入（本地路径或 URL）+ 打开；下面是浏览文件、返回会话、复制路径。菜单打开时聚焦输入；Escape 关闭并把焦点还给 ⋯；点击外部关闭。空输入提交调用 `onBrowse`（保持“空打开仍有响应”的既有修复）。
- **H3 标题与地址。** 标题取 `address.kind === 'document'` 的 basename 或 web 地址的 host（含一级路径时取 host+pathname 的紧凑形式），空地址显示 `reading.title`；完整 `addressText` 放在标题 tooltip 与菜单顶部。菜单的“复制路径”复制完整地址，clipboard 失败时不谎报成功。
- **H4 PDF 控件内联。** `PdfToolbar` 保持自己的 reader 接口，不作为独立条渲染；header 通过 `pdfControls` 槽接收它。样式上去掉外层的边框/内边距，只保留按钮组，页面计数与缩放仍可读。非 PDF 文档不渲染该槽。
- **H5 seed 行为。** `pathInput` 到达时自动打开菜单并用 seed 填充输入、聚焦；消费一次后由 ReadingView 调 `onOpenSeedConsumed`，避免重挂载再次弹出。无 seed 时菜单默认关闭。
- **H6 可访问性。** ⋯ 按钮 `aria-expanded`/`aria-haspopup="dialog"`；弹出层 `role="dialog"`（内含输入与表单，不冒充菜单模型）；Tab 顺序为输入→打开→浏览→返回→复制；Escape 与外部点击关闭。
- **H7 保留既有不变量。** 状态通知（loading/failed/idle）继续在正文测量区之外；选择浮层、边注、拖放和返回逻辑不动。

## Risks / Trade-offs

- [窄宽单行溢出] → 标题截断、控件不缩；1280 与 1440 各验一次真机。
- [菜单抢走选区] — 菜单打开时代码只移动焦点，不创建选区；选择状态不受影响。
- [复制路径权限] — Electron/Web 的 clipboard 可能拒绝；失败时保留菜单并显示本地化失败文案，不显示“已复制”。

## Migration Plan

纯展示重构。回滚恢复旧 header 结构与独立 PDF toolbar；加载/选择/右栏逻辑不受影响。
