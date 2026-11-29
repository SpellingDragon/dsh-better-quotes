# round-40 独立只读终审报告

verifier: 独立只读终审者 round-40（≠实施者）；93 次工具调用内提交，未修改原仓、依赖、profile、桌面或用户浏览器。

scope: C24/C3 与验收链；复核 round-39 的单字 Han 豁免、细条规则、真实字体误拒、page 身份、knownRects、投影/指针和哈希绑定。

inputs: round-39 后当前契约、claims/runtime JSON；`inplace-background.ts`、`page-blocks.ts`、`PdfPages.tsx`、`pdf-page-items.ts` 与对应 tests；自建 Node/esbuild 分类探针、真实 Chrome 字体矩阵与判据插桩。artifact/installed SHA-256 实测 `e9fac7ca69194965478d79c74e1111bac7f6dc546bfab0ddb91d2a1231fe4c6d`。

not-given: 未调用真实模型、未翻译大书、未重跑全量 tests/build/claims/mutation；未穷举全部字体、PDF 引擎与 Windows。round-40 报告落盘前，runtime/claims 已到 r50，正式报告止于 round-39，验收链存在断层。

commands:
- Node 直接加载 TS → exit 1（Node20 不支持）；改 esbuild 内存打包后分类探针 → exit 0。
- 真实 Chrome 彩色拉丁矩阵 2880 例 → exit 0，2 例误拒。
- 真实 Chrome Han 矩阵 3200 例 → exit 0，165 例误拒。
- Chrome 判据插桩探针 → exit 0。
- `pageBlocksResult` 窄行/截断/分离探针 → exit 0。
- `readPageItems` 反向完成探针 → 修正脚本关键字笔误后 exit 0。
- `shasum -a 256`、`git status --short` → exit 0。

frontier: 非空（F1–F4）

### F1 高 C24/C3：单字 Han 豁免范围过宽，图形漏判

- 文件：`src/client/reading/inplace-background.ts:257,400-417,419-420`。
- 反例：`text:'一'`、fontSize20、Q1、`rect=(15,150,120,30)`、`glyphBox=(55,151,40,28)`。白底上绘制红色 3×3 实心块 `[75,78)×[155,158)`，或红色 3×26 竖条 `[75,78)×[153,179)` 并挖去 `(76,165)`。
- 实际/期望：两者均返回 color/红 ink；期望 refuse。3×3 实心块和彩色细条均为契约明确拒绝对象。
- 根因：`singleHan` 是整行开关，跳过所有组件实心性与色相条纹判据；末尾稀疏/宽度检查只拒绝总墨迹宽度小于 `0.15em` 的形态，3px 宽图形因此通过。
- 建议：取消整行豁免，只对能够解释为源字形的组件豁免；保留小型实心块、彩色细条等硬规则。补 `一 + 外来图形` 的纯函数及生产路径负锚。

### F2 中 C24：正常单字 Han 误拒

- 文件：`src/client/reading/inplace-background.ts:396-399,406-412,419-420`。
- 反例：真实 Chrome、白底、正常字体绘制，行框按字体实际墨迹加衬丁：sans-serif `一` 8px Q1 红/黑命中 short-horizontal-bar；sans-serif `丨` 20px Q3 红命中 single-han-sparse-width；sans-serif `木` 10px Q1.5 黑命中 two-dimensional-pattern。
- 实际/期望：均 refuse；期望按正常源文字覆盖。扩展矩阵 3200 例中 165 例拒绝。
- 根因：正常横画被当分离短横条；正常竖画被整行稀疏/宽度规则拒绝；局部交替密度把抗锯齿笔画误判为二维纹理。Han 豁免未覆盖这些判据。
- 建议：所有字形/图形判据统一按源字形组件解释，不以整行墨迹宽度或计数证明规则；将上述真实字体样例固化为负锚。

### F3 中 C24：正常衬线 `@` 误拒

- 文件：`src/client/reading/inplace-background.ts:406-412`。
- 反例：真实 Chrome `normal 8px serif` 的 `@`，白底、Q1；红、蓝、黑均拒绝，插桩原因为 two-dimensional-pattern。彩色拉丁字母矩阵 2880 例中，红/蓝 `@` 各 1 例误拒。
- 实际/期望：返回 refuse；期望 color。小字号圆环、内芯与抗锯齿被局部横纵交替密度误作重复纹理。
- 建议：二维纹理判据要求跨多个重复单元或独立于源字形的组件；补小字号衬线 `@` 真实字体负锚。

### F4 低 验收证据：版本断层

- 文件：`acceptance/verification/round-39.md:54`、`acceptance/runtime-counterexamples-r50.json`。
- 实际情况：round-39 为“不放行”，runtime/claims 已到 r50，但不存在 round-40～50 报告；r50 的 240/240 字体矩阵未覆盖本轮反例。
- 建议：C24 在 F1/F2 修复前保持未关闭，补齐对应轮次的 verdict/frontier 与反例记录。

verdict: 不放行

## 已检查且未发现问题

- page 身份：同对象共享 Promise；新对象重新读取；反向完成时旧 Promise 不覆盖新结果。`PdfPages.tsx` geometry 校验 page 对象身份并取消旧异步任务。同对象原地修改 run 不属于只读 page 对象的修订契约。
- knownRects：窄行交叠、截断交叠均双方拒绝；分离邻居仍可放置。已知几何在窄行/截断/边距拒绝前登记。
- C33：变异确实删除 text 与 page 对象身份，命令包含同文本新 page 对象用例。
- 投影/指针/换层：源码未发现新的串层反例；投影按源序，源切片几何分区，旧 geometry/ground 有身份与取消保护。
- 哈希：源码哈希与 runtime-evidence 一致；lib/client.js 与 installed artifact 均为 `e9fac7ca…fe4c6d`。
