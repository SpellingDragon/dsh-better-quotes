# round-53 独立只读终审报告

verifier: round-53 独立只读终审（≠实施者）；未复用实施者结论。原仓仅写本报告，实验、变异、构建与临时产物均限 `/tmp/bq-r53-audit` 及既有 `/tmp` 探针目录；真实 PDF/字体探针使用独立 headless Chrome 并在结束后关闭，未修改桌面 profile、用户浏览器或用户窗口。
scope: round-52 F9 两项修复、r61 五份 JSON 与直接来源、validator/selftest、新增内容变异、30 张 fullbook capture、两页 10 张 sample capture、26 fixture、dump/raster/mask、pagesProvenance、F5 稀疏 alpha/14 例边界/C24/C29/真实 PDF/字体矩阵、sample/fullbook 像素门、全量/聚焦/typecheck/build/claims f、ORCHESTRATION/tasks 状态。
inputs: round-52.md、ORCHESTRATION.md 第 131 行 r61 台账、05 acceptance tasks、当前源码/测试/产物、r61 五份 JSON、verify-runtime-provenance.py、`/tmp/bq-r61-probe/write-evidence-r61.py`、r61/r56/r60/r49/r45 直接运行文件与日志；实施者摘要仅作为待核实断言。
not-given: 未调用真实模型；未重译大书；未覆盖 Windows、全部字体/DPI；未伪造用户裁定；未安装依赖；未修改 src/tests/spec/design/tasks/ORCHESTRATION/claims/mutations/既有 evidence JSON、node_modules、.git、桌面 profile 或用户浏览器。

commands:
- `python3 /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py` → exit 0，5/5、1184 checks；`--selftest` → exit 0，8 个变异与原目录均通过。
- `/tmp/bq-r53-audit/audit_evidence.py` → exit 0，853 项独立回算：125 个 path+sha256 stamp 的 path/hash/bytes/mtime、117 个 source-map 叶、10 张 sample capture、16 个正常/负锚 capture 镜像叶、30 张 fullbook capture、26 fixture、3 dump/raster/mask 及直接来源全部一致。
- `/tmp/bq-r53-audit/mutation_probes.py` → 33 项单字段/单键变异中 24 项 exit 1、9 项 exit 0；round-52 的负锚 capture 镜像单改与 pages patches 单改均已 exit 1。9 个残余绕过见 F9。
- `/opt/homebrew/opt/node@26/bin/node /tmp/bq-r61-probe/sparse-alpha-r61.mjs` → exit 0，12 个 alpha=1..12 像素全在 glyphBox 内，before=`refuse`，after=`color` 且 `ink=rgba(0,0,0,12/255)`；`/tmp/bq-r51-audit/sparse-alpha-matrix.mjs` → exit 0，14/14。
- `/tmp/bq-r53-audit/exact_mutations.py` → exit 0；C24/C29 补丁均干净适用，host/client typecheck 均 0、精确点名用例均 exit 1，还原后源码逐字节相同。
- Node26 独立 headless Chrome 真实 PDF/字体探针 → exit 0；current 48 grounds、3 mounts、errors=[]，Han 3280/3280、Latin 2000/2000、color 6/6；baseline Han 8、Latin 1 拒绝。`gap-space-149` quality=1/1.5/2/3 全 refuse、0 补丁，挂载 0 补丁/1 waiting 且保留红点；`gap-space-147` q1 color/1 补丁，q1.5+ refuse；`gap-control` 与 `gap-inside-box` 全质量 color/1 补丁。
- `BQ_ONLY=repeat` 8 次真实 PDF 复跑 → exit 0，raster/mask 各单一 SHA、生产路径恒 refuse、0 补丁。
- 隔离 sample 像素门 → exit 0，页 1/2 补丁 4/3、patch/outside=0，边框与内部负锚 4/4 detected 且 fail；隔离 fullbook 正常门 → exit 0，286/500 补丁 2/15，patch/seam/nonMaskChange/outside 全 0；同一 gate 的蓝线负锚 → exit 1，page500 `nonMaskChange=248`。三组输出与已发布直接来源逐项相等。
- 隔离 `/tmp/bq-r53-audit/repo`：Node26 `vitest run --no-cache` → exit 0，104 文件/983 测试；五项 focused → exit 0，5 文件/299；`npm run typecheck` → exit 0；`npm run build` → exit 0。将 13 处隔离依赖路径前缀归一化为 `node_modules/` 后，`lib/client.js` 与仓库逐字节相同，SHA-256 `a3f8fed82cced8708a88a9d74e98d50d7433554618b597e24e89d08fc982e67a`。
- 隔离 `validate.sh claims … f` → exit 0，33/33 green、33/33 killed、0 FAIL、210 PASS；C24 failed=5，C29 failed=10。
- `validate.sh runtime-evidence …/runtime-evidence.tsv` → exit 0，14/14；当前 source=`fe5df973…`、artifact/installed=`a3f8fed8…`、HEAD=`708163b3…`。

frontier: 非空（1 项：F9，直接来源与 stamp 元数据门禁仍有 9 个单字段绕过）。

### F9 高：当前发布数值正确，但 validator 的直接来源相等仍不完整

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:360-375,596-600,670-676,707-717,733-745`；`runtime-counterexamples-r56.json:39-70,226-385,4394-4405`；`runtime-fullbook-echo-r56.json:333-338`；`runtime-sample-r56.json:34-98`。
- 最小反例：每项只在 `/tmp/bq-r53-audit/mutations/<case>` 改一个字段或删一个键，其余五份 JSON 与全部直接来源不动。

| case | 单字段/单键改动 | 实际 | 期望 |
|---|---|---|---|
| font-baseline-total | `fontMatrix.cohorts.before.han: 3280 → 3279` | exit 0 | exit 1 |
| claims-passes | `claims.passes: 210 → 209` | exit 0 | exit 1 |
| tests-full-passed-files | `testSummary.full.passedFiles: 104 → 103` | exit 0 | exit 1 |
| tests-full-failed-files | `testSummary.full.failedFiles: 0 → 1` | exit 0 | exit 1 |
| runtime-fixture-delete | 删除 `runtimePdfFixtures.fixtures.form-valid` | exit 0 | exit 1 |
| capture-log-mtime | `pagesProvenance.captureLog.mtime: 2026-11-27T20:24:45Z → 2026-11-27T20:06:00Z` | exit 0 | exit 1 |
| capture-log-bytes | `pagesProvenance.captureLog.bytes: 6196 → 6197` | exit 0 | exit 1 |
| sample-capture-mtime | `provenance.captures.1.original.mtime → 2026-11-27T20:00:00Z` | exit 0 | exit 1 |
| fixture-mtime | `runtimePdfFixtures.fixtures.form-valid.mtime → 2026-11-27T10:00:00Z` | exit 0 | exit 1 |

- 实际期望：直接来源相等的 cohort 总数、claims/test 全计数、fixture 键集合以及本轮要求的 captureLog/capture/fixture path+hash+bytes+mtime 任一字段不一致，validator 必须 exit 1。
- 根因：baseline 只核对 refused 数与 sample，未核对 `han` 总数；claims 只核对 green/killed/failures，漏 `passes`；testSummary 只核对 `files` 与 passed tests，漏 `passedFiles/failedFiles`；fixture 只要求非空且逐个 stamp 可回算，未与 runtime 源重建的完整 map 比较；通用 stamp 只核对 path 存在与 sha256，未核对 bytes/mtime，captureLog 的 recorded mtime 也只用于源码下界判断，不与实际 stat 相等比较。
- 影响：round-52 指定的两个 F9 绕过已真实修复，但“直接来源绑定”仍可被上述单字段篡改绕过；当前发布值经独立回算全部正确，问题在门禁完整性而非已发布证据数值。
- 建议：从直接源重建并整体比较 baseline cohort、claims 四项计数、testSummary 文件计数与 fixture map；通用 stamp 同时核对 bytes 和按记录精度归一化的 mtime；selftest 增加表中九项，均要求 exit 1。

正面证据:
- round-52 两项精确绕过均已独立击杀：负锚 `pixelGateNegative.fullbook[0].capture.original` 单改 exit 1；`pages["286"].patches: 2 → 999` 单改 exit 1。正常 capture 镜像单改也 exit 1。
- 五份 JSON 的 sample 几何/译文/interaction/documentSwitch/pixelGate/negative、fullbook pixelGate/provenance/thresholds/rule/negative/pages、bench、sparse/A-B/runtime results/pointer/sourceGeometry/lifecycle/font cohorts/thin rules/colored text/claims/test counts、text-mask results 均与当前直接来源相等；pages 五页与 `/tmp/bq-r61-probe/fullbook-r61.log` 的 `translated` 映射逐项相同，五份 JSON 均未引用 `fullbook-r56-f11.log`。
- 30 张 fullbook capture、两页 10 张 sample capture、26 fixture、3 dump/raster/mask、captureLog 的 path/hash/bytes/mtime 全部回算通过；正常与负锚 capture 镜像分别按各自 provenance 的 16 个哈希叶逐项相等。
- F5 未被证据修改影响：稀疏 alpha 正负锚、14 例边界矩阵、C24/C29 精确变异、真实 PDF gap-space-149/shared/control、当前字体矩阵与 baseline 8/1 均符合预期。
- 全量 983、focused 299、typecheck/build 0、claims f 33/33 green 与 33/33 killed 均通过；sample 4/3、fullbook 2/15，正常像素门全 0，sample 负锚 4/4、fullbook 蓝线负锚 248 均有效。
- ORCHESTRATION r61 的 1184 checks 与 `generatedAt=2026-11-27T21:21:21Z` 准确；pages 直接来自当前 r61 日志及 30 path 的描述准确，但“直接来源相等/逐项机判”描述因 F9 尚未完全成立。tasks 中 F3、F4 仍未勾选，与当前不放行状态一致。

verdict: 不放行。F5 已闭合；F9 仍有 9 个 validator 单字段绕过，frontier 非空，不能进入 F3 放行或归档。
