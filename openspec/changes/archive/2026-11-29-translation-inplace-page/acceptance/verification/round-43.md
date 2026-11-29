# round-43 独立只读终审报告

verifier: round-43 独立只读终审者；未复用实施者结论。目标仓库、node_modules、.git、桌面 profile 与用户浏览器均未修改；探针、Chrome profile 与缓存仅位于 `/tmp/bq-r43-audit.XoeEYs/`。

scope: C24 组件归属与新增图形启发式、C28/C6 源切片及指针命中、C29 加权墨色，以及 knownRects、page/text 身份、fit、复杂页和 host 生命周期回归。

inputs: 已读 round-42 报告、r53 四份 runtime JSON、runtime-evidence.tsv、当前 specs/design/tasks/claims、C3/C6/C24/C28/C29 mutations 与 red logs，以及 `src/client/reading/inplace-background.ts`、`inplace-projection.ts`、`InPlaceLayer.tsx`、`src/client/pdf/page-blocks.ts`、`PdfPages.tsx`、`pdf-page-items.ts` 和对应测试。

not-given: 未调用真实模型、未翻译书籍、未安装依赖、未运行 claims/mutation、未重跑 desktop/fullbook、未跑全量测试或构建。字体矩阵限于独立 Chrome 的 560 个正常样例；未穷举 PDF 引擎、字体与 Windows。

commands:
- 仓库 `ls/git status/git rev-parse` → exit 0。
- 合成背景探针 esbuild + Node → exit 0。
- 前三轮 Chrome `--dump-dom` 探针及结果解析 → 分别 exit 1；均为探针加载/head 中无 body 问题，随后改用 CDP。
- CDP smoke：Node 20 无全局 WebSocket → exit 1；加载事件竞态 → exit 1；修正后 → exit 0。
- 最终真实 Canvas esbuild + 独立 Chrome CDP → exit 0。
- React 指针探针首次 esbuild：bare React 解析失败 → exit 1；使用 workspace `NODE_PATH` 后 esbuild + CDP → exit 0；后续细化复跑均 exit 0。
- 聚焦 Vitest：`inplace-background/inplace-render/inplace-pages/inplace-geometry/reading-pdf-live` → exit 0，190 passed。
- host/client TypeScript typecheck → 分别 exit 0。
- `reading-view` 的 in-place、identity、geometry、other elements、complex page 聚焦测试 → exit 0，10 passed、76 skipped。
- runtime-evidence 全部源文件、artifact、installed SHA-256 与四份 r53 JSON 对账 → exit 0。
- `lib/client.js` 当前实现符号 grep → exit 0。
- 最终四文件哈希复核、Git status、node_modules 审计时间窗文件计数 → exit 0；哈希全部 MATCH，node_modules 新增/修改文件为 0。

frontier: 非空。

### F1 高 C24：同色接触的附加块、短条与非方形图形仍被当作字形

- 文件：`src/client/reading/inplace-background.ts:349-356,428-438,821-861`。
- 最小反例：使用生产同口径的 0.30em glyphBoxes 衬丁，真实 Chrome 中 10px Arial 黑体 `H` 右上接 3×3 黑块、32px `@` 接 7×7 黑块，均返回 `color`；32px `H` 接字框内约 34×4 黑条、接约 18×18 实心菱形，也均返回 `color`。合成探针另确认组件内部 7×7 块和 9×9 薄边块可绕过边缘方块规则。
- 实际/期望：实际允许绘制补丁，附加图形被覆盖；期望按 C24 整 unit refuse，保留原文与图形。
- 根因：边缘方块规则要求方块达到 `0.25em`、触及组件 bbox 且大于 `0.3em`；接触图形因此可因过小、过薄或位于组件内部而跳过。`solidGraphicAt` 对连通字形的非孤立组件最终走 `glyphComponent`/`allowSlenderGlyph` 豁免，非满填充异形返回 false。“所有组件 inspectSolid”没有改变这一结果。
- 建议：主字形身份必须独立于像素形状证明，例如源文字渲染掩码；无法证明的接触组件应保守拒绝。分别补接触小块、薄条、内部块、非方形满填充的真实 Canvas 负锚，不能只调单一阈值。

### F2 高 C24：大于字形的非满填充 achromatic 图形成为 primary 后仍漏拒

- 文件：`src/client/reading/inplace-background.ts:493-551,734-861`，关键为 `837-861`。
- 最小反例：真实 Chrome 32px Arial `@` 周围绘制半径约 19.5px、线宽 3px 的黑色圆环；圆环位于该字形的加衬 word range 内，非地面像素超过 128 且大于字形组件，分类返回 `color`。
- 实际/期望：实际覆盖圆环；期望按“超过连通分量上限的异形连通图形”拒绝。
- 根因：非满填充、非细长且非彩色的组件在 `solidGraphicAt` 末尾直接返回 false；圆环既非完整矩形，也非小型三角，且不满足彩色填充率分支。逐组件检查没有赋予 achromatic 非满图形硬拒绝。
- 建议：对超过规模阈值的大型非满组件执行独立图形判定，不以 primary、chromatic 或 `filled === area` 作为放行条件；正常粗体/衬线字形则用源掩码保护。

### F3 高 C28：源序与视觉序相反时，gap 命中带覆盖前一个可见 unit

- 文件：`src/client/reading/InPlaceLayer.tsx:406-420,495-515`。
- 最小反例：生产 `pageBlocksResult` 输入文本 `AAAA\nBBBB\nHEADER\nCCCC`；unit 为 `uA=[0,4)`、`uB=[5,9)`、`uC=[17,21)`，视觉 y 分别约 290.2、90.2、190.2，`HEADER` 无 unit。结果 `layout: prose`。独立 Chrome 中 `(30,100)` Visible `BBBB` 实际命中后置 `\nHEADER\n` 切片；该切片命中区为 `y=0–190.2`。
- 实际/期望：实际指针引用错误文本 `HEADER`；期望命中 `BBBB`，各未覆盖切片命中区互不重叠。
- 根因：`nextTop <= previousBottom` 时把 base 强制为 0，仍分配 `[0,nextTop)` 命中带，完全忽略前面 source unit 的实际行框；gap 在 DOM 中后于 `uB`，因此覆盖其指针。
- 建议：源序与视觉序交错时使用未覆盖 run 的真实几何；无法证明垂直 gap 时不要分配交互带。对所有 source/placed 命中矩形做最终两两碰撞检查，并补生产几何 + `elementFromPoint` 负锚。

### F4 中 C29：加权墨色仍可被单个深色异常像素劫持

- 文件：`src/client/reading/inplace-background.ts:474-489`。
- 最小反例：真实 Chrome 10px Arial `H`，源填充 `rgb(200,200,200)`、地面 `rgb(240,240,240)`，正常返回 `ink=rgb(202,202,202)`；在字形核心仅增加一个黑色像素后返回 `ink=rgb(0,0,0)`。8px sans-serif 红色 `H` 源填充 `rgb(220,20,20)`，返回 `rgb(240,152,152)`。
- 实际/期望：实际译文分别变成黑色或明显偏粉红；期望应用可辨识的代表源墨色，而非异常像素或浅色边缘像素。
- 根因：`frequency × distance²` 没有源填充模型，也没有异常值抑制；一个深色像素可获得 57600 分并压过近地面字形核心，大量浅色边缘像素也可累积压过核心。
- 建议：优先使用 PDF 文本填充状态；纯栅格路径采用背景解混、覆盖率/核心像素聚类与稳健代表色，无法证明时不要宣称已恢复源文字颜色。补真实 Canvas 色差、单异常像素、彩色背景和多色字负锚。

证据与契约:

- 所有 runtime-evidence 行与 r53 JSON 的 artifact/installed SHA-256 均匹配；`lib/client.js` 含当前 `thinStem`、`oversizedStroke`、`part.start`、`lineStart` 和加权墨色实现，mtime 晚于相关源码。
- r53 的 `coloredText` 虽全部 `kind: color`，但仍记录源红 `rgb(220,20,20)` → `rgb(232,102,102)` 等明显偏差；“6/6 color”只证明分类放行，不证明墨色保真。bench JSON 仍指向 `/tmp/bq-r52-probe/...r52.mjs`，命令为描述而非精确可复跑命令。
- C24 mutation 同时关闭边缘方块规则和整个实心检查，未独立覆盖 `thinStem`、bbox 边缘、`oversizedStroke`、`glyphComponent/allowSlenderGlyph` 及大型非满图形；C28 仅变异 `part.start=0`，未覆盖按行切片和反向 gap；C6 为整函数粗变异；C29 仅比较频数与加权公式。上述新反例均不在现有断言面内。
- round-42 的乱序投影已修复；重叠尾部、正常跨带行切片、合成乱序/重叠/零宽行均未发现文字丢失或重复。560 个正常真实 Canvas 样例零误拒，knownRects、page/text 身份、fit、复杂页与聚焦 host 生命周期回归通过；这些通过不消除已确认 frontier。

verdict: 不放行
