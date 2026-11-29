# round-31 独立终审报告

verifier: 独立只读终审者 round-31（≠实施者；未修改源码、依赖包或 Git 历史）

scope: `/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page`，覆盖背景分类、几何分段、逐行排版、字体度量、投影、指针、节点状态及运行时证据绑定。

inputs: 当前 `specs/orchestration/spec.md`、`design.md`、`claims.tsv`、相关源码与测试、自建 PDF/raster double、真实 PDF 第 500 页。

not-given: 历史验收报告和实施者结论未作为证据；未调用真实模型；未验证真实桌面全书目视、Windows、C1 首跑失败根因。环境声明 Node 24，实际 PATH 初跑为 Node 20.20.0，另用已安装 Node 26.3.1 复跑。

commands:
- `npx vitest run tests/inplace-background.spec.ts tests/inplace-pages.client.spec.tsx tests/inplace-geometry.spec.ts tests/inplace-render.client.spec.tsx tests/reading-view.client.spec.tsx tests/translation-model.spec.ts --reporter=dot` → exit 0：6 files / 212 tests passed；Node 26 复跑同结果。
- `npm run typecheck` → exit 0：host/client 均无诊断；Node 26 复跑同结果。
- `validate.sh runtime-evidence …/runtime-evidence.tsv` → exit 0：13 个文件哈希及绑定 PASS；artifact/installed SHA-256 均为 `8781f5053f54ebf8d70274b360d9736ff4c2a6a442090f6c8caeb687cd9c9604`。
- `validate.sh closure openspec/changes/translation-inplace-page` → exit 0：3 PASS，leaf_id 唯一、无产品 Go 叶、账项齐全。
- `validate.sh claims … f`（`/tmp/bq-r31/claims-repo`）→ 首跑 exit 1，仅 C1“声明 green 却红”；C1 单独复跑 exit 0；全量复跑 exit 0，31/31 变异击杀。首跑根因未捕获。
- `validate.sh verify … f` → exit 1：末轮仍 r30；`inputs 为空`、`not-given 为空`、`frontier 非空`、`verdict 非放行` 四项 FAIL。
- 自建纯函数探针 `/tmp/bq-r31/r31-probe.spec.ts` → exit 1：4 个反例失败，普通黑灰抗锯齿对照通过。
- 真实 `PdfPages`＋PDF/raster double `/tmp/bq-r31/r31-component.spec.tsx` → exit 1：实际画出 block 和白色 patch。
- 真实 Chromium/Zapfino 探针 `/tmp/bq-r31/font-probe.mjs` → exit 1：`placed=true`、`fits=true`、`clientWidth=21`、`scrollWidth=34`、实测字宽 33.84、`overflow:hidden`。
- 独立 PDF.js 渲染 `/tmp/bq-r31/page500.mjs` → exit 0：第 500 页 prose、4 segments、4 blocks、24 个可放置补丁、1 个 11 行保留块。
- 收尾字节复核 → exit 0：原仓 628 文件、status、diff 与基线一致；隔离副本源码一致；无 `.orig/.rej`。`node_modules` 仅 Vitest 自动更新缓存 `results.json`，未安装依赖。

frontier:
- **F1 黑灰二维交替纹理被当文字覆盖。** 最小输入：10pt 行框内 8×6 像素 `(32,32,32)/(96,96,96)` 棋盘格。实际返回 `color`，真实 `PdfPages` 绘制白色 patch；按 C24 应整体 refuse。根因在 `/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/inplace-background.ts`：交替检测只比较色相差，二维灰度纹理不进入反例门槛。影响：局部纹理/图形被擦除。
- **F2 小型实心图形漏检。** 同一字框内分别放 8×6 实心三角、7×1 短横条、4×4 近方形矩形；实际均返回 `color/ink=rgb(220,20,20)`，期望 refuse。根因是横条最小长度、实心图形横纵门槛及完整包围盒校验，使小于阈值或非矩形轮廓图形穿透。影响：图标、小符号和短线被覆盖。
- **F3 未命名字体仍会裁字。** 最小输入：20.81×10.08 槽位、17.96px Zapfino、译文 `W`、`fontFamily=''`。实际 `placedUnit` 接受；浏览器继承 Zapfino，34px 内容被 21px 槽位隐藏。按 C20 应拒绝。根因在 `/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/InPlaceLayer.tsx`：空字体族跳过 `paintedBox`，退回每字 1em；`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/styles.interaction.ts` 同时 `overflow:hidden`。影响：超宽字形静默丢失。
- **F4 第 500 页保留块范围过宽。** 实测棕色 callout 的上下边框确实使首尾两行 refuse，保留 callout 本身合理；但同一 unit 还吞入框外 `23.10.2` 标题及随后两行，三行均独立分类为可覆盖白色底。期望在框边界分段，仅保留 callout。根因在 `/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/pdf/page-blocks.ts`：分段只看基线间距、字号和缩进，不识别栅格框边界；`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/pdf/PdfPages.tsx` 任一行 refuse 即保留整块。影响：多出 3 行可译正文被无谓保留。证据为 `/tmp/bq-r31/page500.json` 与 `/tmp/bq-r31/page500-r31-3-refused.png`。

verdict: 不放行
