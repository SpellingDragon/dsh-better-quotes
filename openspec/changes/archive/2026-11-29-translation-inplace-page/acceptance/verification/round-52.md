# round-52 独立只读终审报告

verifier: round-52 独立只读终审（≠实施者）；未复用实施者结论。原仓仅写本报告，实验与临时产物均限 `/tmp`（主要为 `/tmp/bq-r52-audit`）；真实 PDF/字体探针使用独立 headless Chrome 并在结束后关闭，未修改桌面 profile、用户浏览器或用户窗口。
scope: round-51 F5/F9 修复、r61 五份 JSON 与 pagesProvenance、30 张 fullbook capture、validator/selftest、sample/fullbook 像素门、C24/C29、真实 PDF 与字体矩阵、全量/聚焦/typecheck/build/claims f、ORCHESTRATION/tasks 状态。
inputs: round-51.md、ORCHESTRATION.md 第 131 行 r61 台账、05 acceptance tasks/spec、当前源码/测试/产物、r61 五份 JSON、verify-runtime-provenance.py、`/tmp/bq-r61-probe/write-evidence-r61.py`、`/tmp/bq-r56-probe/pixel-gate-r56.mjs`、r61 直接输入与 pre-sparse-alpha-fix baseline；实施者摘要仅作为待核实断言。
not-given: 未调用真实模型；未重译大书；未覆盖 Windows、全部字体/DPI；未伪造用户裁定；未安装依赖；未修改 src/tests/spec/design/tasks/ORCHESTRATION/claims/mutations/既有 evidence JSON、node_modules、.git、桌面 profile 或用户浏览器。

commands:
- `python3 openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py` → exit 0，5/5、1117 checks；`--selftest` → exit 0，6 个变异与原目录均通过。
- `/tmp/bq-r52-audit/audit_evidence.py` → exit 0；125 个直接 path+sha256 stamp 的 hash/bytes/mtime 全部回算通过；117 个 source-map 哈希叶、22 个无 path 语义哈希、16 个 capture 镜像叶均有独立载体可回算，当前发布值全部一致。
- `/tmp/bq-r52-audit/mutation_probes.py` → 13 项隔离变异中 11 项 exit 1；负锚 capture 镜像单改、pages 内容单改两项仍 exit 0，构成 F9。
- `node /tmp/bq-r61-probe/sparse-alpha-r61.mjs` → exit 0，12 个 alpha=1..12 像素全在主 glyphBox 内，before=`refuse`，after=`color` 且 `ink=rgba(0,0,0,12/255)`；`/tmp/bq-r51-audit/sparse-alpha-matrix.mjs` → exit 0，14/14。
- 独立 `/tmp/bq-r52-audit/font-current` 与 `font-before` 重新 esbuild 后以 Node 26 跑真实 Chrome → exit 0；current/baseline 均 48 grounds、3 mounts、errors=[]；48 grounds 与 3 mounts 逐项相同。current Han 3280/3280、Latin 2000/2000、color 6/6；baseline Han 8、Latin 1 拒绝。
- `gap-space-149` quality=1/1.5/2/3 全 refuse、0 补丁，挂载 0 补丁/1 waiting 且保留红点；`gap-space-147` q1 shared 红点 color/1 补丁，q1.5+ refuse；`gap-control` 与 `gap-inside-box` 全质量 color/1 补丁。`BQ_ONLY=repeat` 8 次 raster/mask 单一 SHA，生产路径恒 refuse；两条探针均 exit 0。
- 隔离 `/tmp/bq-r51-audit/repo`：`vitest run --no-cache` → exit 0，104 文件/983 测试；五项 focused → exit 0，5 文件/299；`npm run typecheck` → exit 0；`npm run build` → exit 0。归一化 5 个模块键与 8 条依赖注释路径后，`lib/client.js` 与仓库逐字节相同，SHA-256 `a3f8fed82cced8708a88a9d74e98d50d7433554618b597e24e89d08fc982e67a`。
- 隔离 `validate.sh claims … f` → exit 0，33/33 green、33/33 killed、0 FAIL、210 PASS；C24 failed=5，C29 failed=10。另独立应用 C24/C29.diff：两者 host/client typecheck 均 0、精确点名用例均 exit 1、还原 cmp 0。
- `node /tmp/bq-r61-probe/sample-pixel-gate-r61.mjs` → exit 0，页 1/2 补丁 4/3、patch/outside=0，边框与内部负锚 4/4 detected 且 fail；`BQ_GATE_OUT=/tmp/bq-r52-audit/fullbook-gate.json node /tmp/bq-r56-probe/pixel-gate-r56.mjs` → exit 0，286/500 补丁 2/15，patch/seam/nonMaskChange/outside 全 0；同一 gate 的蓝线负锚 → exit 1，page500 `nonMaskChange=248`。
- `validate.sh runtime-evidence …/runtime-evidence.tsv` → exit 0，14/14；当前 source=`fe5df973…`、artifact/installed=`a3f8fed8…`、HEAD=`708163b3…`。

frontier: 非空（1 项：F9，含两个残余 validator 绕过）。

### F9 高：当前证据数值正确，但 validator 仍未绑定负锚 capture 镜像与 pages 直接来源

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/runtime-fullbook-echo-r56.json:649-795,864-868,1121-1125`（负锚 capture 镜像）与 `:183-340`（pages/pagesProvenance）；校验器 `/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:448-496`。
- 最小反例一（负锚镜像单改）：在 `/tmp/bq-r52-audit/mutations/negative-capture-mirror-only` 只把 `pixelGateNegative.fullbook[0].capture.original` 改为 `1111…`，保留 `pixelGateNegative.provenance.captures["286-original"]` 的真实 stamp；validator exit 0、1117 checks 全过。实际期望：负锚 capture 镜像与其 provenance 不一致时 exit 1。根因：`check_domain` 只遍历正常 `pixelGate` 的 capture 镜像，未遍历 `pixelGateNegative.fullbook[*].capture`。当前发布值经独立回算一致，但门禁不拒绝伪造。
- 最小反例二（pages 内容单改）：在 `/tmp/bq-r52-audit/mutations/pages-content-only` 只把 `pages["286"].patches` 从 2 改为 999，保留 `pagesProvenance.captureLog` 的 r61 path/hash/mtime；validator exit 0、1117 checks 全过。实际期望：pages 不再等于 r61 日志 `translated` 映射时 exit 1。根因：validator 只核对 captureLog stamp 与时间下界，从未读取日志并比较 `document["pages"]`。当前发布 pages 与 r61 日志逐项相同，但“直接来自 r61”只有 composer 现状保证，未被机器门禁闭合。
- 影响：D5“任一哈希/镜像不一致即证据作废”和 5.10“机器化嵌套 provenance”仍可被负锚镜像或 pages 正文绕过；因此 F9 不能关闭。
- 建议：对正常与负锚两组 `fullbook[*].capture` 分别按各自 provenance 逐字段核对；读取 `FULLBOOK_LOG` 并断言 `pages == {str(row.page): row for row in log["translated"]}`；selftest 增加负锚镜像单改/双改和 pages 内容变异，均要求 exit 1。

正面证据:
- round-51 的三项指定修复已独立确认：composer 实际加载 `/tmp/bq-r61-probe/fullbook-r61.log`；该日志 SHA-256 `613ef690…`、实际 mtime `2026-11-27T20:24:45.765202Z` 晚于源码 `20:05:34.585077Z`，pages 五页与日志 `translated` 逐项相同；三组 provenance 各 10 张、共 30 张 capture 全有 path 且文件 hash 一致。
- sample 两页 10 张 capture、26 个 fixture PDF、3 个 raster/mask dump 与 repeat dump 均闭合；两份 runtime JSON 的 fixture map/results 完全一致。无 path 的结构化哈希均可由 source 键、artifact/installed、HEAD、dumpPath、baseline sourceSnapshot 或 capture provenance 回算；未发现无法回算的发布值。
- F5 未被证据修改影响：稀疏 alpha 正负锚、14 例边界矩阵、C24/C29 精确变异、真实 PDF gap-space-149/shared/control、当前字体矩阵与 baseline 8/1 均符合预期。
- 全量 983、focused 299、typecheck/build 0、claims f 33/33 green 与 33/33 killed 均通过；sample 4/3、fullbook 2/15，正常像素门全 0，sample 负锚 4/4、fullbook 蓝线负锚 248 均有效。
- ORCHESTRATION r61 的 1117 checks、`generatedAt=2026-11-27T21:21:21Z`、当前 fullbook capture 日志与 30 path 描述准确；tasks 中 F3、F4 仍未勾选，与当前不放行状态一致。

verdict: 不放行。F5 已闭合；F9 仍有负锚 capture 镜像与 pages 直接来源两项 validator 绕过，frontier 非空，不能进入 F3 放行或归档。
