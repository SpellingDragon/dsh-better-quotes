# round-55 独立只读终审报告

verifier: round-55 独立只读终审（≠实施者）。原仓仅写本报告；探针、变异、隔离副本、构建与临时产物均限 `/tmp/bq-r55-independent`。真实 PDF/字体矩阵使用独立 headless Chrome 158，脚本结束时关闭该实例；未触碰桌面 profile、用户浏览器或用户窗口。

scope: round-54 十八项精确绕过、r61 五份 JSON 与直接来源、validator/selftest、runId、sample/fullbook capture、fixture、textMask/aligned、captureLog、dump/raster/mask、baseline/current 字体 cohort、pagesProvenance、bench、typecheck/build、focused/repeat/pointer/lifecycle/sourceGeometry、F5 sparse alpha、14 例边界、C24/C29 精确变异、真实 PDF/字体矩阵、sample/fullbook 像素门与负锚、全量/聚焦/typecheck/build/claims、ORCHESTRATION r61 状态。

inputs: `acceptance/verification/round-54.md`、`ORCHESTRATION.md:131` 的 r61 台账、`acceptance/verify-runtime-provenance.py`、五份 `acceptance/runtime-*-r56.json`，以及 `/tmp/bq-r61-probe`、`/tmp/bq-r56-probe`、`/tmp/bq-r60-probe/gate-negative-final`、`/tmp/bq-r49-fix`、`/tmp/bq-r45-audit`、`/tmp/bq-r60-audit` 的直接日志、JSON、PDF、PNG、dump 与源码快照。实施者摘要仅作为待核实断言。

not-given: 未调用真实模型；未重译大书；未安装依赖；未覆盖 Windows、全部字体/DPI；未修改原仓 `src`、测试、规格、既有证据 JSON、node_modules、`.git`、桌面 profile 或用户浏览器。隔离副本将 helper 复制为实体包以统一会话类身份，只发生在 `/tmp`。未伪造用户裁定。

commands:
- `python3 /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py` → exit 0，5/5 文件、1606 checks；`--selftest` → exit 0，35 个变异与原目录均通过。
- `python3 /tmp/bq-r55-independent/mutation_probes.py fixed54` → 18/18 exit 1；`expanded` → 219 项中 216 exit 1、3 exit 0；`declarations` → 27/27 exit 0；`python3 /tmp/bq-r55-independent/remaining_probes.py` → 9/9 exit 0。合计 273 个探针、234 个击杀、39 个 exit 0；三项重复后为 36 个唯一最小反例。五份发布 JSON 前后哈希不变。首轮探针因未把标量替换写回 JSON，结果作废；修正后完整重跑，下列计数仅采用修正后结果。
- `python3 /tmp/bq-r55-independent/audit_evidence.py` → exit 0，216/216 项独立回算：127 个 stamp 出现、68 个唯一 path、117 个 source-map 叶、30 个 fullbook capture stamp 出现（20 个唯一 path）、10 个 sample capture、52 个 fixture stamp 出现（26 个唯一 PDF）、20 个 textMask/aligned stamp 出现（4 个唯一 PNG）、3 个 dump 全部通过。
- 隔离 `/tmp/bq-r55-independent/repo`，Node `v26.3.1`：全量 exit 0（104 文件/983 测试）、focused exit 0（5 文件/299 测试）、`npm run typecheck` exit 0、`npm run build` exit 0。构建产物仅两处隔离路径前缀不同，按最长路径优先归一化后与仓库 `lib/client.js` 逐字节相同，归一化 SHA-256 `7aa8a43815998224025b1fbed24306557b81f67f1062f0c76abeb20958d51a8f`。隔离副本首轮启动错误由复制时全局忽略 `lib` 殃及 `picomatch/lib` 引起；修正副本布局后同命令 exit 0，非产品红项。
- 隔离 `validate.sh claims … f` → exit 0，33/33 green、33/33 killed、0 FAIL、210 PASS；C24 failed=5，C29 failed=10。`exact_mutations.py` → C24/C29 的 `git apply --check`、`patch --dry-run`、host/client typecheck 均 0，逐字点名测试均 exit 1，还原后源码哈希仍为 `fe5df973…`。
- `/opt/homebrew/opt/node@26/bin/node /tmp/bq-r55-independent/sparse-positive.mjs` → exit 0，12 个 alpha=1..12 像素全在 glyphBox 内，before=`refuse`，after=`color` 且 ink 精确等于 `rgba(0, 0, 0, 0.047058823529411764)`；`sparse-alpha-matrix.mjs` → 14/14。
- 独立 headless Chrome 当前 PDF → exit 0、48 grounds、3 mounts、errors=[]；`gap-space-149` 四档均 refuse/0 补丁，挂载 0 补丁/1 waiting 且保留红点；`gap-space-147` q1 color/1 补丁、q1.5+ refuse；control/inside-box 四档均 color/1 补丁。当前字体 Han 3280/3280、Latin 2000/2000、color 6/6；基线 Han 3280 中 8 拒绝、Latin 2000 中 1 拒绝，errors=[]。
- 独立像素门：sample 正常门 exit 0，页 1/2 补丁 4/3、patch/outside/chrome 全 0，4/4 负锚 detected 且 fail；`--anchor border` 与 `--anchor interior` 均 exit 1。fullbook 正常门 exit 0，286/500 补丁 2/15，patch/seam/nonMaskChange/outside 全 0；同一 gate 的蓝线负锚 exit 1，page500 `nonMaskChange=248`。`compare_gates.py` → 复算行与发布直接来源逐项相等。

frontier: 非空（7 项，36 个唯一最小反例）。round-54 的十八项绕过已全部修复，但嵌套 source map、命令来源、claims 日志路径、若干声明字段与 generatedAt 仍可伪造，不能进入 F3 放行或归档。

### F1 高：嵌套 source map 只校验现存叶，缺键与同义别名键均 exit 0

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:368-372`；`runtime-sample-r56.json:provenance.sourceSha256`、`runtime-fullbook-echo-r56.json:provenance.sourceSha256` 与 `pagesProvenance.sourceSha256`。
- 最小反例：对上述三个 map 分别只删除 `inplace-background.ts`；或只增加键 `src/client/reading/inplace-background.ts` 并保持同一真实哈希。六项均 exit 0，期望均 exit 1。
- 实际期望：这三份重复的完整 source map 必须恰含 12 个规定键，且每项与当前源码及顶层 map 完全相等；不得缺项，也不得用同义路径键扩充。
- 根因：所有嵌套 map 都调用 `check_source_map(..., expect_complete=False)`，只检查现存键，未与完整直接 map 比较。pages 的值变异会被抓，缺键不会被抓。
- 建议：对完整重复 map 启用精确键集合与整对象比较；gate 的七项子集继续与直接 gate provenance 整对象比较。selftest 增加三组缺键与别名键变异。

### F2 高：十八个命令来源声明未绑定，改为 `/bin/true` 仍 exit 0

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:110-115,472-871`；五份 runtime JSON 的 `command`、`buildCommand`、`commands` 字段。
- 最小反例：`runtime-background-bench-r56.json:command` 与 `buildCommand` 分别改为 `/bin/true`；`runtime-fullbook-echo-r56.json:pagesProvenance.command` 改为 `/bin/true`；sample/fullbook 的 `commands` 各追加 `/bin/true`；counterexamples 的 font driver/before/htmlProbe、unboxedColorAttribution、sparseAlphaAttribution、repeatStability、runtimePdfFixtures、pointer、claims、testSummary.environment/typecheck/build 共 12 个 command 分别改为 `/bin/true`；text-mask 顶层 command 改为 `/bin/true`。十八项均 exit 0，期望均 exit 1。
- 实际期望：声明为“产生命令”的字段必须与直接日志、composer 清单或可复现探针配置精确一致；无法绑定的字段不得作为来源证据。
- 根因：递归 walk 不收集 command，domain 分支不比较这些字段；baseline command 甚至只检查非空。bench 只比较 node/scope/四个数值与 bundle，pages 只比较 captureLog 与 pages。
- 建议：从 r61 composer/直接日志重建 command manifest并逐项精确比较；动态隔离路径采用显式归一化规则。selftest 覆盖全部十八个字段。

### F3 中：claims 日志路径未绑定，validator 仍读硬编码 r61 日志

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:682-689,832-837`；`runtime-counterexamples-r56.json:claims.log`。
- 最小反例：把 `claims.log` 改为指向同一日志的同内容别名，或改为不存在的 `/tmp/forged-r55.log`。两项均 exit 0，期望均 exit 1。
- 实际期望：发布 JSON 声明的日志必须就是 `/tmp/bq-r61-probe/claims-f-r61.log`，且 path/hash/bytes/mtime 与直接来源一致。
- 根因：claims 数量只与硬编码路径比较，完全不读 `document.claims.log`。
- 建议：用声明路径构造 stamp 并与已知绝对路径 stamp 整对象比较；计数从该已验证路径读取。

### F4 中：sample PDF 来源、运行模式与像素门规则可伪造

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:474-533`；`runtime-sample-r56.json:sample`、`mode`、`pixelGateRule`。
- 最小反例：`sample` 改为同内容 PDF 别名 exit 0；`mode` 改为 `FORGED-r55` exit 0；`pixelGateRule.borderExemption` 改为 `FORGED-r55` exit 0；整个 `pixelGateRule` 改为字符串也 exit 0。
- 实际期望：sample 必须绑定已知 PDF 的绝对 path/hash/bytes/mtime；mode 必须来自直接 capture/composer 元数据；pixelGateRule 的每个规则键必须与直接 gate rule 一致。
- 根因：sample 分支只比较 captures、若干正文、pixelGate 与 negativeAnchors，未比较这三个声明字段；直接 gate 的 `rule` 也未进入比较。
- 建议：补 sample PDF stamp，直接比较 mode/rule；对规则对象使用精确键集合与逐项值比较。

### F5 中：fullbook 模式与 text-mask 拒绝策略未绑定

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:534-630,854-872`；`runtime-fullbook-echo-r56.json:mode`、`runtime-text-mask-r56.json:unsupportedPolicy`。
- 最小反例：fullbook `mode` 改为 `FORGED-r55` exit 0；text-mask `unsupportedPolicy` 改为 `{ "forged-r55": true }` exit 0。期望均 exit 1。
- 实际期望：fullbook 的 current source/PDF.js/echo/sampled 范围必须与直接 capture 一致；unsupportedPolicy 必须与规格及直接 runtime 结果一致。
- 根因：两个 domain 分支均未读取这两个字段。
- 建议：将 mode 与 capture manifest 比较；将 unsupportedPolicy 与规格固定文案或直接结果策略整对象比较。

### F6 中：测试环境 helper 与说明未绑定

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:646-680`；`runtime-counterexamples-r56.json:testSummary.environment`。
- 最小反例：`helper` 从 `@deepseek-ai/dsh-session-log-export@0.2.2-rc.3` 改为 `forged-helper@0.0.0` exit 0；`note` 改为 `FORGED-r55` exit 0。期望均 exit 1。
- 实际期望：helper 版本必须与隔离副本实际包版本一致；说明不得覆盖或伪造已声明的环境处置。
- 根因：testSummary 分支只检查测试计数、typecheck/build 与 status stamp，完全不检查 environment。
- 建议：绑定 helper package manifest stamp与版本；将 note 降为非权威说明或与固定环境记录比较。

### F7 中：generatedAt 只作时间范围检查，可改为相邻合法时刻

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:423-452`；`runtime-sample-r56.json:generatedAt`、`runtime-fullbook-echo-r56.json:pagesProvenance.generatedAt`。
- 最小反例：sample 顶层 `2026-11-28T12:50:09.345Z` 改为 `2026-11-28T12:50:10.345Z` exit 0；pagesProvenance 改为 `2026-11-28T12:49:00.000Z` exit 0。期望均 exit 1。
- 实际期望：当前 r61 发布值必须精确等于 composer 记录的 `2026-11-28T12:50:09.345Z`，或与直接 manifest 的同一字段精确相等。
- 根因：validator 只检查“不早于最新 stamp、不晚于当前时间/顶层时间”，未绑定 composer 的精确时间。
- 建议：从 composer 输出重建精确 generatedAt并比较；保留现有时间范围检查作为附加 sanity check。

正面证据:
- round-54 十八项最小反例全部独立击杀：5 个相邻 mtime、7 个同内容别名 path、缺 aligned、额外 textMask page、bench node/scope、typecheck host、build exit 均 exit 1。
- 扩展绑定字段均按预期击杀：五份顶层 runId 与 pages runId；10 个 sample capture 与 10 个 fullbook gate capture 的 path/bytes/mtime/hash；26 个 fixture 在两份 map 的全部别名；textMask/aligned；baseline snapshot/bundle；repeat dumpPath/rasterSha/maskSha；pages artifact/harness/captureLog 与 source hash 值；bench bundle；typecheck/build status stamp 和退出码；fullbook gate summary 的 generatedAt/root/harness/source/capture/textMask 字段。F1 的 source map 缺键/别名键是唯一例外。
- 当前 source=`fe5df973d11fcfe0a20a9eb5655b55df77e15adcd3aca79e64f18dc19a6ce00c`、artifact/installed=`a3f8fed82cced8708a88a9d74e98d50d7433554618b597e24e89d08fc982e67a`、HEAD=`708163b3e2234f21365e76eddfb788bc14099580`；五份 `generatedAt=2026-11-28T12:50:09.345Z`。发布数值本身经独立回算正确。
- `pages` 五页与 `/tmp/bq-r61-probe/fullbook-r61.log` 的 `translated` 映射逐项相等；captureLog path/hash/bytes/mtime 实算一致。30 个 fullbook capture stamp 出现、10 个 sample capture、26 个唯一 fixture PDF、20 个 textMask/aligned stamp 出现与 4 个唯一 PNG 全部通过；PNG IHDR、raster 尺寸、maskRoot、aligned rule 均通过。
- 三个 dump 的绝对 path、整文件 bytes/mtime/SHA-256 与 raster/mask base64 SHA 已实算；repeat 日志 8 次迭代的 raster/mask 各单一 SHA，发布 `repeatStability` 与 dump/A-B 日志一致。发布 JSON 未记录 dump 整文件 bytes/mtime，本报告不把未记录元数据声称为“发布值已比较相等”。
- F5 正负锚、14/14 边界、C24/C29 精确变异、当前/基线真实字体矩阵均通过。sample 4/3、fullbook 2/15，正常像素门全 0，sample 负锚 4/4，fullbook 蓝线负锚 248 均有效。
- 全量 104/983、focused 5/299、typecheck/build 0、claims 33/33 green 与 33/33 killed 均通过；隔离构建归一化后与发布 artifact 逐字节相同。
- ORCHESTRATION r61 的 1606 checks、generatedAt、pages 来源与当前数值准确，但“直接来源相等/逐项机判”仍因 F1–F7 不完全成立。

verdict: 不放行。frontier=7（36 个唯一最小反例；39 个 exit 0 探针记录含 3 个重复）。当前发布证据数值正确、产品行为与回归均通过，但必须修复上述门禁绕过并补齐 selftest 后重新独立复审，方可进入 F3 放行或 F4 归档。
