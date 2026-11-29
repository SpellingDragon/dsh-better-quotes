# round-54 独立只读终审报告

verifier: round-54 独立只读终审（≠实施者）。原仓仅写本报告；探针、变异、构建与临时产物均限 `/tmp/bq-r54-independent`。真实 PDF/字体矩阵使用独立 headless Chrome，脚本结束时关闭该实例；未触碰桌面 profile、用户浏览器或用户窗口。

scope: round-53 F9 九项绕过修复、r61 五份 JSON 与直接来源、validator/selftest、runId/sample capture/fullbook/textMask/fixture/mtime/path、baseline/current 字体 cohort、focused/repeat/pointer/bench/font/sparse/A-B/lifecycle/sourceGeometry/text-mask results、30 张 fullbook capture、两页 10 张 sample capture、26 fixture、dump/raster/mask、pagesProvenance、F5 稀疏 alpha、14 例边界、C24/C29 精确变异、真实 PDF/字体矩阵、sample/fullbook 像素门与负锚、全量/聚焦/typecheck/build/claims、ORCHESTRATION/tasks 状态。

inputs: `round-53.md`、`ORCHESTRATION.md` 第 131 行 r61 台账、`tasks.md`、五份 `runtime-*-r56.json`、`acceptance/verify-runtime-provenance.py`，以及 `/tmp/bq-r61-probe`、`/tmp/bq-r56-probe`、`/tmp/bq-r60-probe/gate-negative-final`、`/tmp/bq-r49-fix`、`/tmp/bq-r45-audit`、`/tmp/bq-r60-audit` 的直接日志、JSON、PDF、PNG、dump 与源码快照。实施者摘要仅作为待核实断言。

not-given: 未调用真实模型；未重译大书；未覆盖 Windows、全部字体/DPI；未安装依赖；未修改原仓 `src`、测试、规格、既有证据 JSON、node_modules、`.git`、桌面 profile 或用户浏览器。隔离副本的 helper 实体化不改变原仓依赖。未伪造用户裁定。

commands:
- `python3 /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py` → exit 0，5/5、1575 checks；`--selftest` → exit 0，17 个变异与原目录均通过。
- `python3 /tmp/bq-r54-independent/audit_evidence.py` → exit 0，1148 项独立回算：125 个 stamp 出现（67 个唯一 path）、117 个 source-map 叶、10 张 sample capture、30 张 fullbook capture、52 个 fixture stamp 出现（26 个唯一 PDF）、20 个 textMask/aligned stamp 出现（4 个唯一 PNG）、5 个 pages、3 个 dump 全部通过。
- `python3 /tmp/bq-r54-independent/mutation_probes.py` → 87 项单字段/单键变异，74 项 exit 1、13 项 exit 0；`python3 /tmp/bq-r54-independent/mtime_probes.py` → 5 项相邻精度单位变异全部 exit 0。合计 92 项，18 个最小反例，见 F1–F5；原五份 JSON 前后哈希不变，基线 validator exit 0。
- `/opt/homebrew/opt/node@26/bin/node /tmp/bq-r54-independent/sparse-positive.mjs` → exit 0，12 个 alpha=1..12 像素全在 glyphBox 内，before=`refuse`，after=`color` 且 `ink=rgba(0,0,0,12/255)`；`sparse-alpha-matrix.mjs` → exit 0，14/14。
- `python3 /tmp/bq-r54-independent/exact_mutations.py` → exit 0；C24/C29 的 `git apply --check` 与 `patch --dry-run` 均 0，host/client typecheck 均 0，精确点名用例均 exit 1，还原后源码哈希仍为 `fe5df973…`。
- 独立像素门：sample 正常门 exit 0，页 1/2 补丁 4/3、patch/outside=0，4/4 负锚 detected 且 fail；`--anchor border` 与 `--anchor interior` 均 exit 1。fullbook 正常门 exit 0，286/500 补丁 2/15，patch/seam/nonMaskChange/outside 全 0；同一 gate 的蓝线负锚 exit 1，page500 `nonMaskChange=248`。`compare_gates.py` → exit 0，三组输出与已发布直接来源逐项相等。
- 隔离 `/tmp/bq-r54-independent/repo`，Node `v26.3.1`：首轮全量 exit 1（103/104 文件、982/983 测试），唯一红项为 `tests/share/export.spec.ts` 的 missing-session 用例；单独复跑仍 exit 1。根因是 helper 符号链接 Realpath 到另一套 `0.2.2-rc.3` 会话类，fixture 抛出的仓库 `0.2.1-rc.3` 类无法通过 helper 的 `instanceof`。仅在隔离副本将既有 helper 复制为实体包以统一类身份后，同用例 exit 0；全量复跑 exit 0（104/983），五项 focused exit 0（5/299），`npm run typecheck` exit 0，`npm run build` exit 0。构建产物仅两处 `/private/tmp/bq-r54-independent/repo` 路径前缀不同，归一化后与仓库 `lib/client.js` 逐字节相同，SHA-256 `a3f8fed82cced8708a88a9d74e98d50d7433554618b597e24e89d08fc982e67a`。
- 隔离 `validate.sh claims … f` → exit 0，33/33 green、33/33 killed、0 FAIL、210 PASS；C24 failed=5，C29 failed=10。
- 独立 headless Chrome 真实字体矩阵 → 均 exit 0、errors=[]；current Han 3280/3280、Latin 2000/2000、color 6/6，baseline Han 3280 中 8 拒绝、Latin 2000 中 1 拒绝。现有真实 PDF 直接结果另有 48 grounds、3 mounts、errors=[]，`gap-space-149` 四档质量均 refuse/0 补丁，挂载 0 补丁/1 waiting 且保留红点；`gap-space-147` q1 color/1 补丁、q1.5+ refuse；control/inside-box 四档均 color/1 补丁。

frontier: 非空（5 项，18 个最小反例）。当前发布数值经独立回算全部正确，但 validator 仍接受伪造的 mtime、path、摘要键集合、bench 环境/范围与 typecheck/build 状态，不能进入 F3 放行或归档。

### F1 高：mtime 用容差代替按记录精度归一化，相邻一个单位仍 exit 0

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:383-392`；`runtime-sample-r56.json`、`runtime-fullbook-echo-r56.json`、`runtime-counterexamples-r56.json` 的 stamp `mtime`。
- 最小反例：每项只改一个 `mtime`，其余字段与全部直接来源不动。

| case | 单字段改动 | 实际 | 期望 |
|---|---|---|---|
| sample-capture-next-second | `provenance.captures.1.original.mtime: 2026-11-27T20:23:47Z → 2026-11-27T20:23:48Z` | exit 0 | exit 1 |
| fullbook-textmask-next-millisecond | `provenance.gate.textMasks.286.mtime: …27.254Z → …27.255Z` | exit 0 | exit 1 |
| fullbook-capture-next-millisecond | `provenance.gate.captures.286-original.mtime: …27.247Z → …27.248Z` | exit 0 | exit 1 |
| fullbook-capture-log-next-second | `pagesProvenance.captureLog.mtime: 2026-11-27T20:24:45Z → 2026-11-27T20:24:46Z` | exit 0 | exit 1 |
| fixture-next-second | `runtimePdfFixtures.fixtures.sample.mtime: 2026-11-27T09:34:17Z → 2026-11-27T09:34:18Z` | exit 0 | exit 1 |

- 实际期望：记录精度为秒时只能等于实际 UTC 秒；记录精度为毫秒时只能等于实际截断到毫秒的值。后一秒/后一毫秒均非真实 mtime，必须 exit 1。
- 根因：`abs(recorded_time - st_mtime) < precision` 接受整个相邻精度单位。例如实际 `27.254157s` 与记录 `27.255s` 相差 0.000843 秒，小于 0.001，因而误判相等。
- 建议：按记录的小数位将实际 mtime 截断/量化为同一精度后做字符串或 datetime 精确相等比较，不再使用 `< precision` 容差；selftest 增加上述后一秒与后一毫秒用例。

### F2 高：通用 stamp 只证内容，不证 path 身份；七种同内容别名均 exit 0

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:368-397,278-298,668-676,701-707,801-806`；五份 runtime JSON 的 sample capture、fullbook gate 摘要、baseline snapshot、repeat dump 与 fixture stamp。
- 最小反例：每项在 `/tmp` 建一个指向原文件的符号链接，只把 JSON 的 `path` 改成该别名；sha256、bytes、mtime 全部保持原值。

| case | 单字段改动 | 实际 | 期望 |
|---|---|---|---|
| sample-capture-path-alias | `provenance.captures.1.original.path` → 同内容别名 | exit 0 | exit 1 |
| fullbook-textmask-summary-path-alias | `provenance.gate.textMasks.286.path` → 同内容别名 | exit 0 | exit 1 |
| fullbook-capture-path-alias | `provenance.gate.captures.286-original.path` → 同内容别名 | exit 0 | exit 1 |
| font-baseline-snapshot-path-alias | `fontMatrix.cohorts.before.sourceSnapshot.path` → 同内容别名 | exit 0 | exit 1 |
| repeat-dump-path-alias | `repeatStability.dumpPath` → 同内容别名 | exit 0 | exit 1 |
| textmask-fixture-path-alias | `fixtures.form-valid.path` → 同内容别名 | exit 0 | exit 1 |
| counter-fixture-path-alias | `runtimePdfFixtures.fixtures.form-valid.path` → 同内容别名 | exit 0 | exit 1 |

- 实际期望：直接来源绑定要求记录 path 就是产生该证据的已知路径，不是任意同字节别名；任一不一致必须 exit 1。
- 根因：通用 stamp 只检查文件存在、sha256、bytes、mtime，仅 artifact/installed 额外固定路径；baseline 只固定 snapshot 哈希，repeat 只固定 dump 内 raster/mask 哈希，fixture 只重建键集合而不重建 path map。`pixelGate` 正文和 `pixelGateProvenance` 因整对象比较被保护，但 `provenance.gate` 摘要不受同等保护。
- 建议：从直接源重建 sample capture、fullbook capture/textMask、baseline snapshot、repeat dump、fixture 的完整 path map，并做精确绝对路径比较；若允许符号链接，须明确语义并禁止用别名伪造来源路径。selftest 增加七项别名变异。

### F3 高：fullbook `provenance.gate` 摘要未与直接源整体比较，textMask 键集合可缺可多

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:510-546`；`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/runtime-fullbook-echo-r56.json:48-189`。
- 最小反例：只改 `provenance.gate.textMasks`；`pixelGate`、`pixelGateProvenance`、`pixelGateNegative` 与全部直接来源不动。

| case | 单键改动 | 实际 | 期望 |
|---|---|---|---|
| fullbook-textmask-missing-aligned | 删除 `provenance.gate.textMasks.286.aligned` | exit 0 | exit 1 |
| fullbook-textmask-extra-page | 在 `provenance.gate.textMasks` 增加 `999`，值为 286 的完整副本 | exit 0 | exit 1 |

- 实际期望：gate 摘要的 textMasks 必须恰为 `{286,500}`，每页必须同时有原始 mask 与 aligned mask，并与直接 gate provenance 逐项相等。
- 根因：validator 整对象比较了 `pixelGateProvenance` 与 negative provenance，却未整对象比较 `provenance.gate`；capture 有精确键集合检查，textMasks 没有，aligned 也不是必需项。
- 建议：把 `provenance.gate` 与直接 gate provenance 的摘要字段整体比较，并新增 textMasks 精确键集合、outer/aligned 必需字段及 dimensions 检查；selftest 增加缺失 aligned 与额外 page 两项。

### F4 中：bench 只核对四个数值，Node 版本与测量范围可任意伪造

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:593-602`；`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/runtime-background-bench-r56.json:20-33`。
- 最小反例：`node: v26.3.1 → v24.22.1`，exit 0；`scope` 中 `400x42 raster → 800x84 raster`，exit 0。期望均 exit 1。
- 根因：bench 分支只比较 `pixels/medianMs/p95Ms/maxMs`，完全不读 `node` 与 `scope`。
- 建议：将 Node 版本和 scope 写入直接 benchmark 日志或从固定探针配置重建后精确比较；selftest 增加两项。数值当前与 r61 日志相等，但性能声明的环境与范围未被绑定。

### F5 中：testSummary 可声明 typecheck/build 失败而 validator 仍 exit 0

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:604-624`；`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/runtime-counterexamples-r56.json:4416-4424`。
- 最小反例：`testSummary.typecheck.host: 0 → 1`，exit 0；`testSummary.build.exit: 0 → 1`，exit 0。期望均 exit 1。
- 根因：typecheck 状态未进入任何检查；build 只核对 `artifactReproduced`，不核对 `exit`。
- 建议：从直接日志或独立复跑结果绑定 host/client typecheck 退出码与 build 退出码，并要求均为 0；selftest 增加两项。本轮隔离复跑实际均为 0，当前发布值正确，问题在门禁完整性。

正面证据:
- round-53 九项旧绕过全部独立击杀：baseline Han 总数、claims passes、full passedFiles/failedFiles、fixture 键删除、captureLog bytes/mtime、sample capture mtime、fixture mtime；runId 五份顶层与 pagesProvenance、sample capture 额外/缺失页与 kind、focused 三项、repeat 五项、pointer 三项、bench 四个数值、thinRules/coloredText、sparse/A-B、lifecycle/sourceGeometry/text-mask results 的其余变异也均 exit 1。
- 当前 source=`fe5df973d11fcfe0a20a9eb5655b55df77e15adcd3aca79e64f18dc19a6ce00c`、artifact/installed=`a3f8fed82cced8708a88a9d74e98d50d7433554618b597e24e89d08fc982e67a`、HEAD=`708163b3e2234f21365e76eddfb788bc14099580`，五份 `generatedAt=2026-11-28T11:14:47.672Z`。125 个 stamp 的 path/hash/bytes/归一化 mtime 与 117 个 source-map 叶当前全部回算通过。
- 30 张 fullbook capture 为 gate、normal provenance、negative provenance 三组各 10 张；两页 sample capture 10 张；两份 fixture map 各 26 项、共 26 个唯一 PDF；textMask/aligned 共 20 个 stamp 出现、4 个唯一 PNG，PNG IHDR 尺寸、raster 尺寸、maskRoot 与 aligned rule 均通过。
- 三个 dump 的 path、整文件 SHA-256、bytes、mtime 已实算并记录在 `/tmp/bq-r54-independent/evidence-audit.json`；raster/mask base64 SHA 与 A-B 日志及 repeatStability 相等。发布 JSON 只记录 dumpPath 与 raster/mask SHA，未记录 dump 整文件 bytes/mtime，本报告不把未记录的元数据声称为“已比较相等”。
- `pages` 五页与 `/tmp/bq-r61-probe/fullbook-r61.log` 的 `translated` 映射逐项相等；captureLog path/hash/bytes/mtime 实算一致；五份 JSON 均未引用 `fullbook-r56-f11.log`。
- F5 正负锚与 14/14 边界、C24/C29 精确变异、当前/基线真实字体矩阵均通过。sample 4/3、fullbook 2/15，正常像素门全 0，sample 负锚 4/4、fullbook 蓝线负锚 248 均有效。
- 全量 104/983、focused 5/299、typecheck/build 0、claims 33/33 green 与 33/33 killed 均通过。首轮 helper 红项已按重复单测与类身份证据归因为隔离环境/既有 manifest debt，非本变更产品回归；原仓源码与依赖未改。
- ORCHESTRATION r61 的 1575 checks、generatedAt、pages 来源与当前数值准确，但“直接来源相等/逐项机判”仍因 F1–F5 不完全成立。tasks 的 F3、F4 仍未勾选，与当前不放行状态一致。

verdict: 不放行。frontier=5（18 个最小反例）；F1–F5 均为验收门禁阻断。当前发布证据数值正确、F5 产品行为与回归均通过，但必须修复上述绕过并补齐 selftest 后重新独立复审，方可进入 F3 放行或 F4 归档。
