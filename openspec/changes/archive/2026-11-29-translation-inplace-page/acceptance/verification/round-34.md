# round-34 独立终审报告

verifier: 独立只读终审者 round-34（≠实施者）

scope: 原位译文覆盖、排版、分段、投影/指针与 Canvas 退化；原仓只读，claims 仅 /tmp 隔离副本

inputs: 当前 orchestration spec、design、claims/runtime-evidence；`src/client/reading/`、`src/client/pdf/`、交互样式；指定六组测试

not-given: 不采信历史报告；未调用真实模型、未翻译大书、未重跑 build/全书/桌面真机；给定 runtime JSON 仅定位

commands:
- `npx vitest run tests/inplace-background.spec.ts tests/inplace-pages.client.spec.tsx tests/inplace-geometry.spec.ts tests/inplace-render.client.spec.tsx tests/reading-view.client.spec.tsx tests/translation-model.spec.ts --reporter=dot` → exit 0；6 files / 228 tests passed。
- `npm run typecheck` → exit 0；host/client 无诊断。
- `bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh runtime-evidence openspec/changes/translation-inplace-page/acceptance/runtime-evidence.tsv` → exit 0；11 source + artifact + installed 全 PASS，二者 SHA-256 均 `d79dbaad7861ba18eef749222b7da9e4de56a7393995c8b243c9d15bb6815c4a`。
- `bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh closure openspec/changes/translation-inplace-page` → exit 0；3 PASS，但“无产品 Go 叶”不证明 TS 闭环。
- `bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims /tmp/dsh-bq-r34.JVQoXi/repo/openspec/changes/translation-inplace-page f` → exit 0；31/31 变异击杀；原仓无 `.orig/.rej`。
- `bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page f` → exit 1；实报 r30 `inputs/not-given 为空`、r33 `frontier 非空（）/verdict 非放行`，未单报缺 round-34。
- `npx vitest run tests/round34-frontier.spec.tsx tests/round34-layout-frontier.spec.ts --reporter=verbose`（/tmp/probe-repo）→ exit 1；6 个自建反例全红。
- Chrome `--headless=new --dump-dom /tmp/dsh-bq-r34.JVQoXi/probe-repo/pointer-probe.html` → exit 0；真实命中结果见 F3。

frontier: 非空（F1–F4）

### F1 小图形漏检与 64 像素悬崖

- 输入：quality=1.5、120×20 行框、10px 字号、固定词范围的 raster double，分别画 2×2 红色实心块、3×3 一像素空心框、5×1 红条、9×9 红块。实际：四例均返回白色 `color`；期望：C24/C3 全部 `refuse`。
- 根因/影响：实心检测调用门槛要求横纵 run≥3，空心检测要求 run≥4，5px 彩条低于 6px 门槛；9×9 分量在 `seen.size>64` 时提前返回 false。`groundBlocks` 因而接受并绘补丁，擦掉词范围内图形。命令：上述探针，exit 1。

### F2 `getContext` 抛错逸出

- 输入：`placedUnit` 接收命名 serif 的 ready block，`HTMLCanvasElement.getContext` double 抛错。实际：`getContext rejected` 逸出；期望：返回 `undefined`、保留原文并标记。
- 根因/影响：`InPlaceLayer.tsx:70` 创建 context 无 try/catch；round-33 只覆盖 font setter/measureText。Canvas 获取失败会崩溃而非按 C20/C5 退化。命令：上述探针，exit 1。

### F3 未覆盖源切片互相遮挡指针

- 输入：真实 `InPlaceLayer`，源文 `AAAA\n\nBBBB\n\nCCCC\n\nDDDD`，u1 已绘、u2–u4 未译。实际：Chrome `(50,70)` 命中译文；`(50,200/300/400)` 全命中最后源切片 `DDDD`。期望：各未覆盖区域可选中本地原文。
- 根因/影响：所有 `.bq-pdf-text-plain` 均 `absolute;inset:0;pointer-events:auto`，后切片完全遮住前切片；BBBB/CCCC 无法指针选取，可能误引 DDDD，违反 C28。命令：上述 Chrome 探针，exit 0。

### F4 可行版式误判放不下

- 输入：四槽宽 `[26,13,40,19]`、字号 10，译文 `文A，中A，文`。实际：`fits:false`、四槽 undefined；期望：0.85 档 `文A，|中|A，|文`，宽 25.5/8.5/17/8.5，均合法。
- 根因/影响：`spreadLine` 一次余数分配后 `breaksOf` 失败即放弃，不回试合法切分；可排段落仍保留原文，违反 C16/C19。命令：上述探针，exit 1。

verdict: 不放行
