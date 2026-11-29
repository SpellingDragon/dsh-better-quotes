# round-42 独立只读终审报告

verifier: round-42 独立只读终审者；未复用实施者结论。原仓、依赖、.git、桌面 profile 与用户浏览器均未修改；独立 Chrome 使用 `/tmp/bq-r42-audit/` 隔离 profile。

scope: C24 组件归属、C6/C28 源偏移与指针命中，以及 knownRects、page/text 身份、fit、复杂页和换文档 host 生命周期。

inputs: 必读 spec/design/tasks、round-41、claims 与 C6/C24/C28 变异及 red log、r52 runtime JSON；源码 `inplace-background.ts`、`inplace-projection.ts`、`InPlaceLayer.tsx`、`page-blocks.ts`、`PdfPages.tsx`、`pdf-page-items.ts` 与三组聚焦测试。自建探针位于 `/tmp/bq-r42-audit/probe.ts`、`/tmp/bq-r42-audit/ui-probe.tsx`。

not-given: 未调用真实模型、未翻译书籍、未安装依赖、未重跑 desktop/fullbook/claims/mutation、未跑全量测试或构建；未穷举字体、PDF 引擎、Windows。runtime JSON 的全书与桌面结果仅作证据对账，未声称独立复现。

commands:
- 全部 runtime-evidence 源文件、`lib/client.js`、桌面 installed SHA-256 对账 → exit 0。
- esbuild 打包真实 Canvas 分类探针 → exit 0；独立 Chrome CDP 执行 → exit 0。
- esbuild 打包生产 `pageBlocksResult + InPlaceLayer + CSS` 指针探针 → exit 0；独立 Chrome `elementFromPoint` → exit 0。
- 聚焦 `inplace-background/inplace-pages/inplace-render` Vitest → exit 0；127 passed。
- `npm run typecheck` → exit 0。
- `reading-pdf-live + inplace-geometry` Vitest → exit 0；58 passed。
- `reading-view` 层身份/切换/引用聚焦 Vitest → exit 0；7 passed、79 skipped。
- 探针搭设阶段的 dump-dom、Node WebSocket、React 解析命令分别 exit 2、1、1，均为隔离探针环境问题；修正后最终命令均 exit 0。

frontier: 非空。

### F1 高 C24/C3：附加图形与字形同色连通后，被整体当作主字形豁免

- 文件：`src/client/reading/inplace-background.ts:333,342-348,421-427,520,792,830`。
- 最小反例：真实 Chrome 32px `@` 正常返回 color；在 opaque 字形像素旁接 10×10 同黑矩形后只有一个 459px 连通体，仍返回 color。16px `Alpha` 接 6×6 黑块、32px 红色 `一` 接 8×2 红条也均返回 color；同一红条分离时对照返回 refuse。
- 实际/期望：实际接受底色并绘制补丁，附加图形被覆盖；期望按 C24/C3 整 unit refuse、保留原文与图形。
- 根因：`labelComponents` 将全部非地面像素按 8 邻接合并，最大组件直接视为主字形；`orientedStroke`、`glyphComponent` 和提前的 `isolatedBoundsAt` 失败分支把整个合并体豁免，无法识别连接在字形上的新增部分。
- 建议：用源文字渲染掩码或可证明的字形归属判定组件，不能仅凭“最大/唯一连通体”授予豁免；至少补同色接触块、接触彩条的真实 Canvas 负锚。

### F2 高 C24/C3：比字形更大的附加组件成为 primary，反而跳过实心图形检测

- 文件：`src/client/reading/inplace-background.ts:333,421-427,520`。
- 最小反例：真实 Chrome 16px `Alpha` 加分离 16×16 黑方块，组件为 `[256,126,105,63]`，方块大于全部字形组件，分类返回 color；相同方块加到单字 `l` 则返回 refuse。
- 实际/期望：实际覆盖 256px 实心图形；期望 refuse。
- 根因：`inspectSolid = !primary || singleGlyph || components.sizes.length === 1`。多字行中最大的附加图形成为 primary 后不进入实心检测，检测反而落在较小字形组件上。
- 建议：对所有可构成实心图形的组件执行硬规则，主字形身份必须独立证明；补“附加图形大于主字形”的多字行负锚。

### F3 高 C28/C6：跨带 unit 的 block 并集命中区重叠，后置源切片劫持前面可见文字

- 文件：`src/client/reading/InPlaceLayer.tsx:401-450`；`src/client/pdf/page-blocks.ts:724-729,758-769`。
- 最小反例：源文本 `BBBB\nAAAA\nCCCC`，两个连续 range `uB=[0,4)`、`uAC=[5,15)`；PDF 内容序为 B、A、C，视觉基线分别为 200、100、300。两 unit 均 missing。生产 `pageBlocksResult` 返回 `layout: prose`、无 unplaceable；Chrome 中 `uB` 命中盒为 y=190.2–203.8，`uAC` 使用并集 y=90.2–303.8。坐标 `(30,200)` 实际命中 `AAAA\nCCCC` 切片。
- 实际/期望：实际指针命中后置 `uAC`，可能引用错误文字；期望命中可见的 `BBBB`，各未覆盖源切片命中区互不重叠。
- 根因：源切片使用 `block.rect` 的跨带并集，而 knownRects 只检测各行框补丁交叠；并集覆盖另一 unit 的可见行时不会被拒绝。
- 建议：命中几何按实际 `block.lines` 拆分，或对跨带交错/并集交叠保守拒绝；补生产组件加 `elementFromPoint` 的负锚。

### F4 中 C6/C28：乱序持久化 range 会被 cursor 夹成零宽，投影顺序错误

- 文件：`src/client/reading/inplace-projection.ts:33-42`；`src/client/reading/ReadingView.tsx:773-788`；`src/lineage/translation.ts:300-317`。
- 最小反例：`text='ABCDEFGH'`，先给 `[5,8)` placed，再给 `[0,3)` placed。实际部件为 `source('ABCDE',start=0)`、`unit late[5,8)`、`unit early[8,8)`；前段原文保留，后段译文被移到末尾。
- 实际/期望：实际阅读顺序变为 `ABCDE + late + early`；期望 `early + CDE + late`，或明确拒绝乱序索引。
- 根因：投影假设输入已按源序排列，却用 `max(unit.start,cursor)` 静默夹扁；持久化索引校验只检查数字类型，不检查有限、非负、有序、非重叠，调用方也未规范化。
- 建议：在持久化读取边界拒绝非法 range，或投影前按源偏移规范化并定义重叠策略；补乱序与重叠负锚。正常有序的重复尾文本、重复前缀和零宽 unit 未发现 `indexOf` 反查残留。

### F5 中 C29：真实抗锯齿小字被采样成接近底色的淡色

- 文件：`src/client/reading/inplace-background.ts:377-381,464-473`。
- 最小反例：真实 Chrome 10px Arial 黑色 `H` 得到 `ink=rgb(164,164,164)`，红色 `H` 得到 `rgb(207,161,161)`，10px 黑色 `国` 得到 `rgb(192,192,192)`，均绘制在白色补丁上。
- 实际/期望：实际译文明显比源字淡；期望应用可辨识的代表源墨色，而不是抗锯齿像素的精确 RGB 众数。
- 根因：所有非地面抗锯齿像素按精确颜色计数，最终取频数最高值；小字号时众数常是边缘浅色而非字形核心。
- 建议：按距地面距离、饱和度或 PDF 源填充色估计代表墨色；无法确定时不应宣称已证明源文字颜色。r52 `runtime-counterexamples` 自身的 coloredText 输出也已显示接近白色的 ink。

证据与契约:

- source/artifact/installed 哈希全部与 runtime-evidence.tsv 一致；`lib/client.js` 内含当前 `part.start`、`inspectSolid` 与 `labelComponents` 实现，构建时间晚于相关源码。
- C24/C6/C28 red log 显示旧变异分别能被 2/2/4 个既有断言杀死，但 F1–F4 不在其断言面内；因此“33 green claims / 33 mutations killed”不能覆盖本轮新增行为。
- `changes/02-inplace-render/design.md:3` 与 `tasks.md:16` 把最大组件当主字形并宣称附加图形必拒；`changes/04-quotes-selection/design.md:8` 与 `tasks.md:7` 宣称命中区不重叠，均被 F1–F3 推翻。
- 独立 300 例正常字形矩阵未发现误拒；有序投影、knownRects 行框交溢、page/text 身份、fit 与聚焦生命周期测试通过。上述结果不消除已确认反例。

verdict: 不放行
