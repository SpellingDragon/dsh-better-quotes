# 01 段落几何

## 边界与依赖

- 依赖：`PdfDocument.pageTextLayer(page)` 返回的 `TextContent`（逐 item 的 transform/width/height，见 `src/client/pdf/pdf-runtime.ts`）与 unit 计划的 `sourceOffset/sourceLength`；DOM 对齐文字层只作为校验门槛，不是几何来源（它只存在于视口页且离开即弃）。
- 被依赖方：02 覆盖渲染、04 引用锚。
- 接口面：`pageBlocks(input): Map<unitId, { rect: {x,y,w,h}, lines: {rect, fontSize}[] }>`（`pageBlocksResult` 另返回 `layout: 'prose'|'complex'|'unaligned'`）；页面文字层不可读时返回空表。
- 禁止事项：不改 Host、不改翻译计划格式、不把几何写进索引文件。

## 基线

无框即无原位替换；框错了整条路线失效。
