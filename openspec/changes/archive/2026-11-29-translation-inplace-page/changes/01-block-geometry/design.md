# 设计

- 归一：`TextContent.items` 按 `hasEOL` 拼接得页文本，与抽取文本逐字符比对（DOM 对齐门槛同一判据）；用 unit 的 `[sourceOffset, sourceOffset+sourceLength)` 定位字符区间，再映射到 item 的 `transform/width/height`。每个 item 记录内容序源行号，空 item 的 `hasEOL` 也递增；同一源行内才按基线容差合并，且前一 run 的源区间末端必须等于后一 run 的源区间起点；源序交错的同基线 run 保持独立行槽，显式换行的小字号行不得并槽。
- 求框：按字体度量（`styles[fontName]` 的 ascent/descent）把每行画成基线以上 ascent、以下 descent 的行框；度量缺失或全零时回退到 run 的 `height`（基线以上）。跨行/跨栏产生多个行框，逐行保存（`UnitLine = {rect, fontSize, fontFamily, start, end}`，行字号取该行各 run 字号的最大值，源区间取该行成员的精确并集）；块矩形为未外扩行框的并集。段内相邻行的间隙不超过 0.6×字号时按中线确定上缘，行框顶部与左右外扩 0.18×字号、底部保留完整 0.22×字号底衬，覆盖原字形抗锯齿与下伸部；底衬可越过中线，交叠仍参与跨单元安全检测。
- 字号：每行保存自己的字号（run 的 `transform[2]`/`transform[3]` 范数，缺失时用 `height`）；不再导出块级字高/行高——译文按行槽取字号，行框即槽高。
- 页边距带：页面上下边距（顶 5%、底 7%）内的 run 先按“边距判定”条分类，只有书印页码/小字号书眉不参与覆盖；基线相隔超过 3×字号的行分成不同的“带”，相邻行只在带内按 0.6×字号确定上缘中线，底边保留完整 0.22×字号底衬。跨带的块矩形仍为并集（供定位），补丁按带逐行铺。规划端对布局段与回退块都应用 `pageMarginRanges`，段跨度吞入的交错书眉/页码按区间切掉。
- 版式闸门：多栏/表格（正文中至少一行存在间隔≥4页面单位的两个不相交文本段，或间隔在[1,4)单位且两侧为≥6em长单元格/首字母大写的≤3字母短标签；栏沟阈值为 `max(4, 0.4×较大字号)`，普通词距随字号缩放不误判表格，右列左缘可逐行错位，页边距书眉不参与）与代码页（等宽字符占比 ≥35%）不出块，页保留原像素；`pageBlocksResult` 返回 `{blocks, layout: 'prose'|'complex'|'unaligned'}`，`pageBlocks` 保持旧签名。
- 纯函数：`pageBlocks` 不做缓存；消费方只通过 `readPageItems` 共享 `(document 身份, pageNumber)` 的页项，块结果必须随当前 unit ranges 重算，缓存旧 ranges 的块会使新计划复用错几何。页旋转非 0（`viewport.rotation`）时按无几何处理；无文档/无 TextContent 时返回空表，渲染方保留原文（D6 声明的退化）。
- 版式分段：`pageSegments` 把页内正文行按“字号变化 >15%、左缘位移 >1.5×字号、行距 >3×字号”切成布局段（标题/段落/框内文字各自成段），段带源区间与逐行行框；边距判定排除的行不入段，回退块的边距由 `pageMarginRanges` 的字符区间切掉。边界：旋转/无法对齐的页没有几何（0/733 本机），回退块无法识别边距，仍按文本块计划——这类页在层上按无几何处理（保留原文+标记）。规划器 `planPdfUnits(pages, planOf?)` 按段出单元（id 仍为 `page-N-block-K`）；`planOf='whole-body'` 时减去边距后只出一个正文单元，无几何的页回退空行块；`planPdfDocumentUnits` 通过 `readPageItems` 共享的页项缓存取几何。
- 边距判定：位于顶/底边距带的 run 先按字号分类，显著大于正文的标题（含纯数字/罗马数字标题）仍是内容；无正文页以页高1.5%作为展示字号阈值。其余小字号书眉与阿拉伯或罗马数字页码才排除，避免靠上的标题被一刀切吞掉。
- 多小段：段数多不再触发整页回退；只要各段源区间不重叠且行框可定位，就逐段规划。只有内容序与几何行序交错等不可靠情况回退为减去边距后的单页正文单元，不按空行再拆。
- α：正锚 `tests/inplace-geometry.spec.ts`（含 segmented 用例、字体行框降部/行缝相接、远距行分带、页边距页脚不覆盖、大字号标题）与 `tests/translation-model.spec.ts -t "plan: a PDF plans one unit per layout segment"`（[C12]）和 `-t "plan: many small clean segments"`；负锚：未对齐/缺 run → 空表、复杂版式页 → 不出单元；消费者锚：`PdfPages` 与翻译开始流程。
