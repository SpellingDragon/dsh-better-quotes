# round-35 独立终审报告

verifier: HungerG，独立只读终审，≠实施者；不采信历史报告结论。

scope: `translation-inplace-page` 的 C3/C5/C8/C16/C19/C20/C24/C25/C28；复核 round-34 F1–F4，检查图形、连通上限、切片回退、排版、栅格错误与指针。

inputs: 当前 orchestration/spec、claims.tsv、runtime-evidence.tsv；`src/client/reading/{inplace-background,inplace-fit,inplace-projection,InPlaceLayer}`、`src/client/pdf/PdfPages.tsx` 与测试；自建纯函数、组件/PDF-raster double、Chrome 探针。artifact/installed SHA-256 实测 `3754d1d3d2e92d8e5f83e563fc4d8d4fb9e8e3be8c45a367ecb777aca4b6040d`。

not-given: 不调用真实模型、不翻译大书、不做桌面视觉验收；104 files/903 tests、两页小样、500 页数据未重跑。未验证其他字体/PDF 引擎及 Windows；不回滚既有改动。

commands:
- 聚焦：`npx vitest run tests/inplace-background.spec.ts tests/inplace-pages.client.spec.tsx tests/inplace-geometry.spec.ts tests/inplace-render.client.spec.tsx tests/reading-view.client.spec.tsx tests/translation-model.spec.ts --reporter=dot` → exit 0；6 files/235 tests，3.40s。
- `npm run typecheck` → exit 0；host/client 通过。
- runtime-evidence：`bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh runtime-evidence openspec/changes/translation-inplace-page/acceptance/runtime-evidence.tsv` → exit 0；11 source+artifact+installed，哈希/mtime 通过。
- closure：同脚本 `closure openspec/changes/translation-inplace-page` → exit 0；leaf_id 唯一、无产品 Go 叶、账项齐。
- claims：仅 `/tmp/dsh-r35-claims-20261126/repo` 执行同脚本 `claims openspec/changes/translation-inplace-page f` → exit 0；31 claims、31/31 mutations killed，恢复一致。
- verify：原仓同脚本 `verify openspec/changes/translation-inplace-page f` → exit 1；缺 round-35、round-34 未放行，另 round-30 的 inputs/not-given 为空。
- `/tmp` 副本 `npx vitest run tests/r35-pure-probe.spec.ts --reporter=verbose` → exit 1；四控制通过，6 反例失败。
- `/tmp` 副本 `npx vitest run tests/r35-raster-probe.spec.tsx --reporter=verbose` → exit 1；3 DOM 断言通过，Vitest 捕获 3 Unhandled Rejection。
- esbuild+真实 `InPlaceLayer`/样式，独立 Chrome headless profile `--dump-dom` → exit 0；`elementFromPoint`/矩形实测。
- 原仓 `find src tests \( -name '*.orig' -o -name '*.rej' \)` → exit 0、空；`git status --short` 无本轮新增项。

frontier: 非空（F1–F6）

- **F1 C24：连通上限反向漏拒。** 输入：100×30 框、10px、Q=1，白底，`(40,9)` 放 12×12 红块。期望 refuse；实际 color，白底、红 ink；黑块同样 color。根因：`solidGraphicAt` 在 `seen.size>128` 提前 false，144 像素体失去图形判定，又未达长规则门槛。影响：图标被白补丁覆盖，违反 C3/C24。命令 7，exit 1。
- **F2 C24：灰度空心矩形漏拒。** 输入：3×4/3×5、`rgb(32,32,32)` 一像素空心矩形。期望 refuse；实际 color/white、黑 ink。根因：`hollowSquareAt` 仅识别正方形，非满填充灰度图形不进实心/彩色分支。影响：空心符号被覆盖。命令 7，exit 1。
- **F3 C16/C19：跨段落余槽不重分配。** 输入：四个 100×10 槽，`layoutInSlots(...,'中，。\n\n甲乙丙')`。期望 `['中，。','甲','乙','丙']`；实际 fits=false、四槽空。根因：`spreadCounts` 把余槽全给第一段，三行触发闭标点禁则；`pour` 退回贪心却不迁余槽给第二段。影响：合法译文整体保留，违反 C16/C19。命令 7，exit 1。
- **F4 C28：无 placed 回退丢选择区。** 输入：两 missing，块 y=100/200，各 200×20，源文 `AAAA\n\nBBBB`。Chrome 实测仅一个 200×20@y=100 整页切片；u1 命中整页，u2/下方无切片。期望分别可选。根因：`inplaceProjection` 早退整页 source，`InPlaceLayer` 按首个未绘 block 定位。影响：后续原文不可选/误引。命令 9，exit 0。
- **F5 C28：前缀切片重叠。** 输入：u1 missing@100、u2 ready@200，源文 `HEAD\nAAAA\nBBBB`。Chrome 实测 `HEAD\n`/`AAAA` 两个 auto 切片均 200×20@100，HEAD 被遮。期望不重叠。根因：source 与随后 unit 共用当前 block。影响：前缀误选/漏选。命令 9，exit 0。
- **F6 C5/C8/C20：栅格抛错未收敛。** 输入：真实 `PdfPages`+PDF/raster double，分别令 raster `getContext`/`drawImage`/`getImageData` 抛错。实际三例保留 `Alpha beta`、0 patch，但 Vitest 各捕获一个 Unhandled Rejection，且无 waiting/blocked。期望收敛并保留。根因：`rasterPixels` 无捕获，`groundBlocks(...).then` 无 catch。影响：视觉退化但错误逃逸。命令 8，exit 1。

verdict: 不放行。round-34 四图形控制及首 placed 指针控制通过；相邻图形阈值、跨段回试、源切片回退与栅格错误仍有可复现 frontier。证据位于 `/tmp/dsh-r35-claims-20261126/`。
