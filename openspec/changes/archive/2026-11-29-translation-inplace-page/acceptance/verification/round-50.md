# round-50 独立只读终审报告

verifier: round-50 独立只读终审（≠实施者）；未复用实施者结论。原仓仅写本报告，实验均在 `/tmp/bq-r50-audit`；临时 Chrome 与 HTTP server 已关闭，未修改桌面 profile 或用户浏览器。
scope: F5/F9/F11、C24/C29、真实 PDF、字体矩阵、小样/fullbook 像素门、claims f、结构校验、最终源码/artifact/installed 与 r56 五份 JSON provenance。
inputs: round-49.md、ORCHESTRATION.md 第 60 行及相关 r60 台账、orchestration/inplace-render spec、design/tasks、claims.tsv、C24.diff、当前源码与测试、r56 五份 JSON、runtime-evidence.tsv、既有 /tmp 探针；实施者摘要仅作为待核实断言。
not-given: 未调用真实模型；未重译大书；未覆盖 Windows、全部字体/DPI；未操作用户窗口或标签页；未伪造用户裁定。

commands:
- `/tmp/bq-r50-audit/repo` 隔离 `node ./node_modules/vitest/vitest.mjs run --no-cache` → exit 0，104 文件/981 测试。
- 隔离 `node ./node_modules/vitest/vitest.mjs run --no-cache tests/inplace-geometry.spec.ts tests/inplace-background.spec.ts tests/inplace-render.client.spec.tsx tests/inplace-pages.client.spec.tsx tests/reading-view.client.spec.tsx` → exit 0，5 文件/297 测试。
- 隔离 `tsc -p tsconfig.host.json` → exit 0；`tsc -p tsconfig.client.json` → exit 0。
- 隔离 `npm run build` → exit 0；归一化 13 处依赖模块注释路径后，`lib/client.js` 与仓库逐字节相同，SHA-256 `b127727c99daa2c0a8752b98362a4d446ca1f76045e34397ec46ae6ef9843ad3`。
- C24 变异副本 host/client typecheck → 均 exit 0；精确点名 `background: a one-pixel source color outside every glyph box keeps the original words` → exit 1，1 failed/125 skipped；未变异同用例 → exit 0，1 passed/125 skipped。
- 隔离 `validate.sh claims … f` → exit 0，33/33 green、33/33 killed、0 FAIL；C24 变异 failed=5。
- 隔离 `validate.sh review …` → exit 0，92 PASS；`validate.sh runtime-evidence …` → exit 0，14/14 hash/mtime 绑定。
- `node /tmp/bq-r49-fix/run.mjs r50-current background-r50.js` → exit 0；`gap-space-149` quality=1/1.5/2/3 全 refuse、0 补丁；挂载 0 补丁/1 waiting，红点保留；主框内控制 color/1 补丁。
- `node /tmp/bq-r50-audit/six-dump-ab-r50.mjs` → exit 0；6/6 dump 像素相同，红点 `(199,66)` alpha=49、covering=0；修复前 6/6 color，修复后 6/6 refuse。
- 字体矩阵 A/B → 均 exit 0；Han 3280 例、Latin 2000 例、彩色 6 例，修复前后拒绝集合逐字相同（Han 8、Latin 1、color 0），无新增漂移。
- `node /tmp/bq-r50-audit/red-attribution-r50.mjs` → exit 0；`gap-space-147` 红点 covering=1 且 color，`gap-space-148/149/150/151` covering=0 且 refuse，`gap-inside-box` color/1 补丁。
- 当前小样捕获 → exit 0，页 1/2 补丁 4/3、waiting 0；页卡 identity、滚动、卡片矩形与 raster 前后全稳定。当前小样像素门 → exit 0，patch/outside=0；边框 `(0,100)` 与内部 `(10,100)` 负锚 4/4 detected、均 fail。
- 当前 fullbook 捕获 → exit 0；286/500 为 2/15 补丁。当前 fullbook 像素门 → exit 0：286 `originalDifference=3175`，500 `originalDifference=47774`，patch/seam/nonMaskChange/outside 均 0；注入 30px 蓝线负锚 → exit 1，page500 `nonMaskChange=6`。
- `node /tmp/bq-r50-audit/small-glyph-refuse.mjs` → exit 0，输出实际 `refuse`、期望 `color + rgba(0,0,0,12/255)`；最小反例仅 12 个黑源像素、12 个不同 alpha、单一源色。

frontier: 非空（2 项：F5、F9）。

### F5 中：普通小字号单字在稀疏 alpha 层上仍被误拒

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/inplace-background.ts:381-396`；契约 `/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/specs/orchestration/spec.md` C24/C29。
- 最小反例：`/tmp/bq-r50-audit/small-glyph-refuse.mjs`。12 个黑源像素分别覆盖 alpha=1..12，全部位于主 glyphBox 内，实际像素严格按 alpha 合成；无第二种源色、无图形。Chrome 实测同形反例为 `丶8@1.5/serif`、`丶10@1/serif`、`冫8@1/serif`、`Y8@1/serif` 等 9 例。
- 实际/期望：实际返回 `refuse`；期望单一源色跨 alpha 层可证明，取最高有效 alpha=12 的黑色，返回 `color` 且 `ink=rgba(0,0,0,12/255)`。当前行为使用户可见普通文字整行保留原文，违反 C24/C29 的“正常单字/抗锯齿不得误拒”。
- 根因：跨 alpha 的 `sourceGroups` 已证明只有一个有意义源色，但每个 alpha 层只有 1 像素时，`held.count >= Math.max(2, total*0.05)` 永无候选，`maskColor` 保持 undefined，最终 `maskAmbiguous=true`。这是既有缺陷；本次 `outside>0` 修复前后矩阵拒绝集合完全一致，不是新分支引入，但终审仍须阻断。
- 建议：源色歧义与 alpha 层代表频率分开判定。全局已证明单一有意义源色后，最高有效 alpha 层允许该源色的单像素候选；不同源色仍由 `sourceGroups`/own glyphBox/unowned 规则拒绝。补“每个 alpha 层仅 1 像素”的正锚及 C24/C29 变异。

### F9 高：r56 证据并非全部来自当前构建，顶层哈希重贴掩盖旧运行

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/runtime-sample-r56.json:4-5`、`runtime-fullbook-echo-r56.json:291-311`、`runtime-counterexamples-r56.json:11-20,2273-2361,4789`、`runtime-text-mask-r56.json:11`；生成脚本 `/tmp/bq-r56-probe/write-evidence.py:20-35,49-58,91-121`。
- 最小反例：仓库 `runtime-sample-r56.json` 顶层写当前 artifact/installed `b127…`，但其直接来源 `/tmp/bq-r56-probe/runtime-sample-r56.json` 与 `final-sample-r56.log` 仍写旧 `e57d4f141d51565ed1fe66ad453da21c5c8b11644341e3aa2063dafb707db7bf`，截图时间 03:04 早于当前源码 03:10。fullbook 正锚内层 provenance 明记旧 `inplace-background.ts=339be0…`，与顶层 `5e3eede…` 冲突。
- 实际/期望：实际把旧 sample、旧 fullbook 正锚、旧 text-mask/runtime fixtures 与旧字体矩阵结果贴上当前哈希；期望每个结论段来自当前源码/构建，并与 runtime-evidence 一致。`runtime-counterexamples-r56.json` 的旧 `fontMatrix` 仍为 3200/0，而同文件当前 A/B 为 3280 例且 Han 8/Latin 1 拒绝，内部口径已分裂。
- 根因：`write-evidence.py` 加载旧 /tmp 结果后只重写顶层 artifact/source 字段，没有重跑对应探针，也没有校验嵌套 provenance、命令指向与结果时间。D5“任一哈希不一致即证据作废”因此被绕过。
- 建议：从当前源码重跑五份 JSON 的全部底层探针；为每个结果段记录 run id、生成时间、源码/artifact/installed/harness 哈希与命令，增加“顶层与嵌套哈希必须一致、结果不得早于构建”的校验。不可仅重贴顶层哈希。

正面证据:
- 最终 SHA-256：源码 `5e3eede52447548af213fc1d269e5121b69a484225cd3ab7b561f0d26ef750bb`；`lib/client.js` 与桌面 installed 均为 `b127727c99daa2c0a8752b98362a4d446ca1f76045e34397ec46ae6ef9843ad3`；runtime-evidence 14/14 通过。
- round-49 F5 的真实 PDF 反例已修复：无 glyphBox 红点在 4 个质量档全部拒绝，6/6 dump A/B 从 color 变 refuse；主框内单像素异常仍不劫持，shared/own-box 控制通过。
- round-49 F11 已修复：小样门移除 blanket 边框豁免，边框与内部负锚均失败；fullbook 正常像素门与非 mask 蓝线负锚均有效。
- C24.diff 精确咬合新分支：类型检查通过，只有精确点名用例在变异后失败；claims f 33/33 green、33/33 killed。
- 全量 981、focused 297、host/client typecheck、build、92 项结构校验均通过；当前独立小样/fullbook 重跑与实施者数值一致。

verdict: 不放行。F5 为普通文字误拒，F9 为验收证据失真；frontier 非空，不能进入 F3 放行或归档。
