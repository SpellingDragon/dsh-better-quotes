# round-41 独立只读终审报告

verifier: 独立只读终审者 round-41（≠实施者）；62 次工具调用内提交，未修改原仓、依赖、profile、桌面或用户浏览器。

scope: C3/C6/C24/C28 与既有 page 身份、knownRects、fit、host 生命周期；复核 round-40 的单字形组件豁免、细条/纹理硬规则和重复尾文本投影。

inputs: round-40 后当前契约、claims/runtime JSON；`inplace-background.ts`、`InPlaceLayer.tsx`、`inplace-projection.ts`、`page-blocks.ts`、`PdfPages.tsx`、`pdf-page-items.ts` 与对应 tests；自建 esbuild 分类/knownRects/SSR 探针。artifact/installed SHA-256 实测 `c1fe809b3bab428a09e2f15b8c4faba1e590acaaf992e97f92d6dbef606d784d`。

not-given: 未调用真实模型、未翻译大书、未重跑全量 tests/build/claims/mutation；未穷举全部字体、PDF 引擎与 Windows。分类探针共用 quality=1、白底、rect=(15,150,120,30)、fontSize=20、glyphBox=(55,151,40,28)。

commands:
- 首轮 esbuild 分类/knownRects/SSR 组合探针 → exit 1；分类结果有效，SSR 因 Dynamic require of stream 失败。
- 修正后的短条/薄规则分类探针 → exit 0。
- CJS React SSR 重复尾文本探针 → exit 0。
- background/pointer 聚焦 Vitest → exit 0；11 passed/68 skipped。
- page identity/overlap 聚焦 Vitest → exit 0；6 passed/82 skipped。
- `reading-pdf-live.client.spec.tsx` → exit 0；10 passed。
- 哈希、runtime JSON、claims 对账 → exit 0。

frontier: 非空（F1–F4）

### F1 高 C24/C3：单 Glyph 整体关闭纹理硬规则

- 文件：`src/client/reading/inplace-background.ts:258,410-418`。
- 反例：正常黑色 `@` 环之外，在 `x=78..85,y=160..167` 绘制红蓝逐列竖纹。`text:'@'` 返回 color；同样像素改为 `'@@'` 返回 refuse。
- 实际/期望：附加重复纹理被覆盖；期望保留原文。
- 根因：`singleGlyph` 无条件跳过二维交替及横纵色相条纹判据，未区分正常抗锯齿与附加纹理。
- 建议：纹理判据按组件是否可解释为源字形豁免；补单 `@`/单 Han 附加竖纹的纯函数及生产负锚。

### F2 高 C24/C3：细条硬规则仍被整行开关和长度阈值绕过

- 文件：`src/client/reading/inplace-background.ts:268,395-403`。
- 反例 A：`'一'` 的正常红色横画 `x=65..84,y=164..165`，附加 5×1 红条 `x=75..79,y=158`，返回 color。
- 反例 B：正常黑色 `'田'` 之外，在 `x=95,y=155..171` 增加 1×17 黑条或红条，均返回 color。
- 实际/期望：5px 彩条、薄 achromatic 规则被覆盖；期望 refuse。
- 根因：A 被 `!singleHan` 跳过；B 只有竖长达到 18px 才进入组件判定。判据仍按整行文本和长度阈值，而非组件能否属于源字形。
- 建议：对分离组件核验源字形归属；不能解释的实心条直接拒绝，并补 A/B 负锚。

### F3 中 C24：空白导致正常小字号 `丨` 误拒

- 文件：`src/client/reading/inplace-background.ts:257-261,420-433`。
- 反例：fontSize8、rect=(15,150,120,14)、glyphBox=(55,154,40,10)，绘制 1×6 黑竖画。`'丨'` 返回 color；`' 丨 '` 与 `'\n丨\n'` 均 refuse。
- 实际/期望：同一正常字形仅因两侧空白被拒；期望均可覆盖。
- 根因：`singleHan` 使用 trim()，方向判定却使用未规范化的精确文本，末尾稀疏宽度豁免因此失效。
- 建议：统一使用同一个规范化单字形令牌决定方向、组件豁免和末尾检查。

### F4 高 C6/C28：重复尾文本被定位到已覆盖单元

- 文件：`src/client/reading/InPlaceLayer.tsx:400-405,447-469`。
- 反例：`sourceText='xxABCABC'`，已绘单元 `u1=[0,5)`，块位于 y=100,height=20。真实尾文本 `ABC` 从 5 开始，`indexOf` 却定位到 2。
- 实际/期望：SSR 输出源切片 top:0%;height:100%;pointer-events:auto；期望命中区从已覆盖块下界 y=120 到页底。
- 根因：投影已给出真实顺序，组件又用文本搜索重新定位，且游标未越过 placed 单元。
- 建议：投影部件直接携带源偏移，或遇到 placed 单元先推进游标；禁止重复文本反查。

verdict: 不放行

## 已检查且未发现问题

- page 身份：readPageItems 按 document/page 对象隔离，key 含 pageNumber/kind/text；geometry 同步校验 document、page、text、ranges 并取消旧异步任务。
- knownRects：窄行、截断、边距拒绝前均登记已知矩形；交溢双方删除。
- 换文档/换文本 host：identity、staged 节点和清理路径未发现新反例；10 项测试通过。
- fit/溢出：逐槽可见字符、真实字体宽度及墨迹边界检查未发现新反例；未穷举字体。
- 哈希：source 与 runtime-evidence 一致；lib、installed、r51 JSON 均为 `c1fe809b…606d784d`。
