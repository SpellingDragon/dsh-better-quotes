# round-39 独立只读终审报告（探针恢复）

verifier: 独立只读审者 round-39（≠实施者）；审者在 150 轮上限停止，未产出正式报告，Ω 从 `/tmp/dsh-r39-audit.5MYjmd/` 的探针、JSON 与隔离测试恢复以下反例并逐条复跑。

scope: C5/C6/C24/C33 与跨单元安全；检查细长图形、彩色文字、同文本 run 迁移、被拒单元与原邻居的几何关系。

inputs: round-38 后当前契约、claims/runtime JSON；`inplace-background.ts`、`pdf-page-items.ts`、`PdfPages.tsx`、`page-blocks.ts` 与对应测试；审者隔离副本 `/private/tmp/dsh-r39-audit.5MYjmd/repo`。artifact/installed SHA-256 实测 `bd043ccdf30b4611c9ce1fcf9e5a00f96eab5840db63dee20b75a7eac791c16e`。

not-given: 审者未给出正式 verdict/frontier 文本，本报告由 Ω 按探针证据恢复，不伪称审者已放行。未调用真实模型、未修改原仓、未操作桌面/profile；未穷举全部字体与 PDF。

commands:
- `/private/tmp/dsh-r39-audit.5MYjmd/repo` 的 `vitest run tests/r39-counterexamples.spec.ts --reporter=verbose` → exit 1；5 failed/3 passed。
- 同副本 `vitest run tests/r39-pages.client.spec.tsx -t "r39 F2 component|r39 F4 component|r39 F1 component" --reporter=verbose` → exit 1；3 failed/37 skipped。
- 审者真实 Chrome `graphic-probe.html` → exit 0；achromatic 2×26、chromatic 1×26、缺一像素 2×26 均返回 color，仅完整 2×26 彩色条 refuse。
- 审者真实 Chrome `colored-text-probe.html` → exit 0；红色 `国` 当前 refuse，而去除 chromatic fallback 的对照为 color；黑色 `国`、红色/黑色 `@`、红色/黑色 `H` 均 color。
- 审者真实字体矩阵 → exit 0；10752 例中 current/baseline 各 274 refuse、deltas 0，说明专用 `国` 反例不在该矩阵覆盖内。
- round-38 本地全量 104 files/925 tests、typecheck/build、claims f 33/33 → exit 0，但不能覆盖以下反例。

frontier: 非空（F1–F4）

### F1 高 C24/C3：细条边界同时存在漏判与误拒

- 文件：`src/client/reading/inplace-background.ts` 的长宽比分支与 chromatic fallback。
- 反例 A：白底、fontSize20、Q1、glyphBox `(55,151,40,28)`，2×26 黑色竖条；返回 color/黑 ink，期望 refuse。
- 反例 B：同行框、2×26 红色条缺一个像素；返回 color/红 ink，期望 refuse。
- 反例 C：1×26 红色竖条；返回 color/红 ink，期望 refuse。
- 反例 D：真实 Chrome 红色 `国` 正常文字；当前 refuse，去除 chromatic fallback 的对照为 color，期望按源文字覆盖。
- 根因：achromatic 细长体一律豁免；chromatic fallback 只接受 `filled===area`，且未排除单字 CJK 的正常连通笔画。
- 建议：achromatic 文字豁免要求足够粗度；chromatic 细长体允许高填充率并拒绝细规则；单字 Han 的正常字形不走该 fallback。补纯函数、真实字体和生产路径负锚。

### F2 高 C33/C6：同文本新 page 对象仍复用旧 run

- 文件：`src/client/pdf/pdf-page-items.ts:24,44-45,84`；`src/client/pdf/PdfPages.tsx` 的 geometry textKey。
- 反例：同一 PdfDocument/pageNumber/text=`Same`，run x 从 10 改为 100，并以新 page 对象 `{...page}` 再读；第二次仍返回首次 Promise/items，x 未变。组件路径同样保留旧补丁。
- 实际/期望：旧几何继续套用；期望新 page 对象代表新修订，重新读取 run 并使旧 geometry/ground 首帧失效。
- 根因：页项缓存只按 document/page/text/kind，geometry 也只按 textKey；page 对象修订身份未进入键。
- 建议：页项缓存按 page 对象身份分层，内层再按 text/kind；geometry 身份加入 page 对象。补同文本迁移、稳定对象缓存命中、异步旧 Promise 不覆盖新几何回归。

### F3 高 C5/C19：被拒窄单元的原字形仍被邻居补丁覆盖

- 文件：`src/client/pdf/page-blocks.ts` 的跨单元交叠检测只遍历 `blocks`。
- 反例：`A\nB`，A 行宽 1、em10，被窄行拒绝；B 行宽60，与 A 的外扩行框交叠。当前只有 u1 进入 unplaceable，u2 仍出 block/补丁。
- 实际/期望：u2 白补丁覆盖保留原文的 A；期望 u1/u2 都无 block、都标放不下、投影保留 `A\nB`。
- 根因：窄行/截断/边距等已知几何在进入 blocks 前被拒绝，未参与跨单元矩形交叠检测。
- 建议：所有已知 covered 几何先登记 rect，再统一做跨单元交叠；交叠双方无论是否已可放都进入 unplaceable。补几何与真实 PdfPages 负锚。

### F4 中 C33：现有 C33 变异未覆盖同文本 run 迁移

- 文件：`acceptance/mutations/C33.diff` 与 `tests/inplace-pages.client.spec.tsx`。
- 反例：C33 只移除 text 字段/缓存文本键；同文本新 page 对象的 run 迁移路径仍可复用旧值，现有 C33 命令未包含该路径。
- 期望：C33 的身份变异同时删除 page 对象修订身份，且命令覆盖同文本迁移负锚。
- 建议：扩展 C33 命令、测试和变异到页项缓存/geometry 的 page 对象身份。

verdict: 不放行

## 已检查且未发现问题

- round-35/36/37/38 的共享 gap、blocked 标记、点阵/粗体 CJK、连通缓存、document/text host 身份、跨单元已放块交叠聚焦回归仍通过。
- 240/240 当前字体矩阵与 10752 例审者矩阵的 current/baseline 差异为 0；专用彩色 `国` 是矩阵外反例。
- r48 台账与 JSON 一致，round-38 构建哈希绑定通过；这些证据不覆盖本报告反例。
