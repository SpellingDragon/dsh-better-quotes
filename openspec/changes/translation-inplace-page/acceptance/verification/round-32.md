# round-32 独立终审报告

verifier: 独立只读终审者 round-32，≠实施者；未修改原仓源码、依赖或 Git 历史。

scope: `/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page`，覆盖背景分类、几何分段、字体度量、引用投影及运行时证据绑定。

inputs: 当前契约、源码、测试、自建 PDF/raster double 与真实 PDF 第 500 页。round-31 原 F1–F4 用例均在指定 218 项中通过；新增邻域反例失败。

not-given: 不采信历史报告；未运行全量 104 files/886 tests，未重跑 build，未调用真实模型或翻译大书，未验证真实桌面/Chromium 目视及 Windows。PDF 探针使用已安装 Node 26.3.1；常规 Vitest/typecheck 使用 PATH 中的 Node 20.20.0。原仓既有 tracked 工作区改动未触碰。

commands:
- `npx vitest run tests/inplace-background.spec.ts tests/inplace-pages.client.spec.tsx tests/inplace-geometry.spec.ts tests/inplace-render.client.spec.tsx tests/reading-view.client.spec.tsx tests/translation-model.spec.ts --reporter=dot` → exit 0：6 files、218 tests passed。
- `npm run typecheck` → exit 0：host/client 无诊断。
- `bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh runtime-evidence openspec/changes/translation-inplace-page/acceptance/runtime-evidence.tsv` → exit 0：source/artifact/installed 绑定通过；SHA-256 为 `b68d6caa5c5b9f221416858696106d3ae0c29b7aa3c908a27636afc38fed7a31`。
- 同脚本 `closure openspec/changes/translation-inplace-page` → exit 0：3 PASS，leaf_id 唯一、无产品 Go 叶、账项齐全。
- 同脚本 `claims openspec/changes/translation-inplace-page f`，仅 `/tmp/bq-r32-claims.foUWNY/repo` → exit 0：198 PASS、0 FAIL，31/31 变异击杀。
- 同脚本 `verify openspec/changes/translation-inplace-page f` → exit 1：实际红因为 `verify:r30 inputs 为空`、`not-given 为空`、`verify:r31（末轮）frontier 非空（）`、`verdict 非放行`，并非仅“缺 round-32”。
- A：`npx vitest run tests/r32-independent.spec.tsx --reporter=verbose` → exit 1：4 tests failed。
- B：`PATH=/opt/homebrew/opt/node@26/bin:$PATH npx vitest run tests/r32-page500.spec.ts --reporter=verbose` → exit 1：真实第 500 页标题反例失败。
- C：`PATH=/opt/homebrew/opt/node@26/bin:$PATH Q=3 npx tsx /tmp/bq-r32-page500.mts` → exit 0：追踪到标题拒绝点；`Q=1` 同标题返回白底黑字。
- A+B 在 Node 26 下重复 10 轮 → driver exit 0；每轮均按预期 exit 1，10/10 都是 2 files、5 tests failed。
- 收尾 `diff -qr` 原仓与隔离副本 `src`、检查 `.orig/.rej` → exit 0：源码零差异，无残留补丁文件。

frontier:
- **F1 连通实心矩形仍漏判。** 最小输入：Q=1.5、10pt、120×20 行框，40×16 原文字范围；内部 `(90..99,156..159)` 为 10×4 实心红矩形。实际 `color/white/ink=red`，期望 `refuse`。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/inplace-background.ts` 的 `solidGraphicAt()` 排除长宽比超过 2 的连通体；横向 run=10 又小于 `shortHorizontalMinimum=12`，高度 4 也不满足单像素彩条条件。影响：图形被白色补丁擦除，红色被误当源文字色，违反 C24/C3。命令：A。
- **F2 稀疏二维点阵漏判。** 最小输入：同一行框内，于 `(64+8k,156+8k)` 放置 21 个红色 1×1 点，全部位于原文字范围。实际 `color/white/ink=red`，期望 `refuse`。根因：地面间隙不断重置横纵 run 与交替状态，分类器没有局部密度/周期性判定。影响：二维纹理被覆盖，违反 C24。命令：A。
- **F3 首行缩进后仍吞并持续 callout。** 最小输入：5 行左缘依次 `14,10,14,14,10`，文本为 `Indented first / Body continuation / Callout one / Callout two / Body resumes`。实际 `prose` 且只有一段；期望三段，callout 两行独立。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/pdf/page-blocks.ts` 固定取首行 `baseLeft=14`，把真实正文 x=10 当作单行缩进，持续 x=14 反而不构成缩进。影响：callout 与正文合并翻译，违反 C12。命令：A。
- **F4 字体无法度量时仍覆盖并删投影。** 最小输入：真实 `InPlaceLayer`，`CanvasRenderingContext2D` 存在但 `getContext('2d')` 返回 null；命名字体 `Source Serif`、32×20 槽、8px、源文 `Original`、译文 `WWWW`。实际 `{patches:1,text:"WWWW"}`，期望 `{patches:0,text:"Original"}`。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/InPlaceLayer.tsx` 的 `advancesOf()` 退回默认宽度，`paintedInside()` 对 `painted===undefined` 继续，最终 placed=true 并删除源投影。影响：违反 C20，可能裁字且引用丢失。边界：正常 `PdfPages` 在无 canvas 时更早被栅格闸门拦住；此项是真实组件契约反例，不宣称完整无-canvas产品路径必然复现。命令：A。
- **F5 “23.10.2 行框有浅色横图形”不成立。** 最小输入：真实 `/tmp/bq-w5-probe/book.pdf` 第 500 页、Q=3 栅格、`23.10.2` 标题。实际整段三行因标题 `refuse` 被保留，期望白底黑字可覆盖。独立追踪显示拒绝点是 raster `(971,2921)` 的单像素 `(137,137,137)`，位于 `Action` 与 `Spaces` 的词间抗锯齿边缘；放大图可见其属于前一字母，不是横图形。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/inplace-background.ts` 对文字范围外任一非地面像素立即拒绝，而 `glyphBoxesOf()` 的等分字宽加 3px rim 未覆盖 Q=3 抗锯齿溢出；`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/pdf/PdfPages.tsx` 又因一行拒绝而丢弃整块。影响：标题及随后两行正文被无谓保留，涉及 C2/C17/C24。命令：B、C；追踪日志 `/tmp/bq-r32-page500-debug.log`。

verdict: 不放行
