# round-57 独立只读终审报告

verifier: round-57 独立只读终审（≠实施者）。原仓仅写本报告；探针、变异、隔离副本、构建与临时产物均限 `/tmp/bq-r57-independent.DkayMx`。真实 PDF 探针使用独立 headless Chrome 158，脚本结束时关闭该实例；未触碰桌面 profile、用户浏览器或用户窗口。

scope: round-56 类型严格比较修复、五份 runtime JSON 的 canonical composer 直接来源与类型严格重建、75 项单字段/类型/结构变异、pages/capture/fixture/textMask/dump 来源、F5 sparse alpha 正负锚与 14 边界、C24/C29 精确变异、真实 PDF/字体矩阵、像素门与负锚、全量/focused/typecheck/build/claims/runtime-evidence、ORCHESTRATION r61 与 F3/F4 状态。

inputs: `acceptance/verification/round-56.md`、`ORCHESTRATION.md:131` 的 r61 台账、五份 `acceptance/runtime-*-r56.json`、`acceptance/compose-runtime-evidence.py`、`acceptance/verify-runtime-provenance.py`、`acceptance/claims.tsv`、`acceptance/mutations/{C24,C29}.diff`、`tasks.md:21-22`，以及 `/tmp/bq-r61-probe`、`/tmp/bq-r56-probe`、`/tmp/bq-r60-probe/gate-negative-final`、`/tmp/bq-r49-fix`、`/tmp/bq-r45-audit`、`/tmp/bq-r55-independent` 的直接日志、JSON、PDF、PNG、dump、源码快照与隔离依赖。实施者摘要仅作为待核实断言。

not-given: 未调用真实模型；未重译大书；未安装依赖；未覆盖 Windows、全部字体/DPI；未修改原仓 `src`、测试、规格、既有证据 JSON、node_modules、`.git`、桌面 profile 或用户浏览器；未执行归档。隔离构建与变异只发生在 `/tmp`。

commands:
- `python3 /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py` → exit 0，5/5 文件、1612 checks；`--selftest` → exit 0，49 个变异（42 个直接变异＋7 个同内容别名）全部 exit 1，未变异原目录对照 exit 0。
- `python3 /tmp/bq-r57-independent.DkayMx/mutation_probes.py` → 75/75 全部 exit 1、0 绕过；其中 round-56 三个精确类型绕过 `true→1`、`0→false`、`3280→3280.0` 均 exit 1，另 50 项随机单叶、15 项类型矩阵、7 项结构变异全部 exit 1。五份发布 JSON 前后 SHA-256 不变。
- `python3 /tmp/bq-r57-independent.DkayMx/trace_composer.py` → exit 0，42 个必需直接来源全部实际读取，旧 `fullbook-r56-f11.log` 读取 0 次，已发布证据 JSON 读取 0 次；composer 临时输出与发布五份 JSON 逐字节相等，6035 个叶值严格类型比较与 canonical JSON 比较均相等。
- `python3 /tmp/bq-r57-independent.DkayMx/audit_sources.py` → exit 0，1517 项独立回算无失败：127 个 stamp（68 个唯一路径）、10 个 sample capture、30 个 fullbook capture（20 个唯一路径）、26 个 fixture PDF、20 个 textMask/aligned stamp（4 个唯一 PNG）、3 个 dump、pages 与当前日志全部通过。
- `/opt/homebrew/opt/node@26/bin/node /tmp/bq-r57-independent.DkayMx/run_sparse.mjs` → exit 0；sparse alpha 正锚 before=`refuse`、after=`color`、ink=`rgba(0, 0, 0, 0.047058823529411764)`＝12/255，14/14 边界通过。
- 隔离 `/tmp/bq-r57-independent.DkayMx/repo`，Node `v26.3.1`：全量 exit 0（104 文件/983 测试）、focused exit 0（5 文件/299 测试）、`npm run typecheck` exit 0、`npm run build` exit 0。隔离构建仅两处路径前缀不同，归一化后与仓库 `lib/client.js` 逐字节相等。
- 隔离 `validate.sh claims … f` → exit 0，33/33 green、33/33 killed、0 FAIL、210 PASS；C24 failed=5，C29 failed=10。`exact_mutations.py` → C24/C29 的 `git apply --check`、`patch --dry-run`、host/client typecheck 均 0，逐字点名测试均 exit 1，还原后源码 SHA-256 仍为 `fe5df973…`，无 `.orig/.rej` 残留。
- 独立 headless Chrome 158 当前 PDF → exit 0、48 grounds、3 mounts、errors=[]；`gap-space-149` 四档均 refuse/0 补丁，`gap-space-147` q1 color/1 补丁、q1.5+ refuse，control 四档均 color/1 补丁。当前字体 Han 3280/3280、Latin 2000/2000、color 6/6；基线 Han 3280 中 8 拒绝、Latin 2000 中 1 拒绝，errors=[]。8 次重复均为 refuse/0 补丁，raster/mask 各单一 SHA，与发布 repeatStability 相等。
- 像素门复跑：sample 正常门 exit 0，页 1/2 补丁 4/3、patch/outside/chrome 全 0，4/4 负锚 detected 且 fail；`--anchor border` 与 `--anchor interior` 均 exit 1。fullbook 正常门 exit 0，286/500 补丁 2/15，patch/seam/nonMaskChange/outside 全 0；蓝线负锚 exit 1、page500 `nonMaskChange=248`。`compare_gates.py` → 复算行、阈值与规则和发布直接来源逐项相等。
- 隔离 `validate.sh runtime-evidence …` → exit 0，当前 source/artifact/installed 哈希全部绑定；`check_ledger.py` → exit 0，r61 的 1612 checks、49 selftest、三类类型变化描述与 F3/F4 未勾选状态全部核对一致。
- `validate.sh verify … f` → exit 1；round-57 自身结构、frontier/verdict 规则均通过，唯一失败为历史 `round-56.md:15` 的 commands bullet 缺 `exit`，详见 F1。

frontier: 非空（1 项）

### F1 低：历史 round-56 报告有一行命令未记 exit，F3 的 `verify f` 仍为红

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verification/round-56.md:15`。
- 最小反例：`validate.sh verify … f` 当前 exit 1，明确输出 `FAIL verify:r56 commands 条目缺 exit 或为占位符（1 条）`；该行 `trace_composer.py → 24 个必需直接来源…` 没有 `exit`。
- 实际期望：`verify.py:10,62` 要求每轮 `commands` 的每条 bullet 都含 exit；F3 门禁的 `verify f` 应 exit 0。
- 根因：历史报告漏记该命令退出码，而校验器会扫描全部轮次；本轮产品与证据检查均通过，但不能替代这个仍红的强制门禁。
- 建议：由获准修改历史报告的后续执行者只在 round-56.md:15 补 `→ exit 0`，然后重跑 `validate.sh verify … f`；本轮遵守只写 round-57.md 的约束，未改 round-56.md。

正面证据:
- round-56 三个精确反例与本轮 75 项独立变异全部击杀，未发现 exit 0 最小反例；发布五份 JSON 哈希不变。
- canonical composer 实际读取当前 12 源、artifact/installed、r61 capture/gate/log 等 42 个必需直接来源，未读旧 `fullbook-r56-f11.log` 或已发布 JSON；五份输出逐字节相等且类型严格相等。
- 当前 source=`fe5df973d11fcfe0a20a9eb5655b55df77e15adcd3aca79e64f18dc19a6ce00c`、artifact/installed=`a3f8fed82cced8708a88a9d74e98d50d7433554618b597e24e89d08fc982e67a`、HEAD=`708163b3e2234f21365e76eddfb788bc14099580`，审后均未变化。
- `pages` 五页与当前 r61 日志 `translated` 映射严格相等；captureLog path/hash/bytes/mtime 实算一致。sample 10 张、fullbook 30 张 capture、26 个 fixture、20 个 textMask/aligned、3 个 dump 的路径、哈希、尺寸与直接来源全部通过。
- F5 sparse alpha 正锚、14/14 边界、无 glyphBox 异色负锚 8 次稳定拒绝、C24/C29 精确变异、当前/基线真实字体矩阵均通过。
- sample 4/3、fullbook 2/15，正常像素门全 0；sample 负锚 4/4，fullbook 蓝线负锚 248 均有效。
- 全量 104/983、focused 5/299、typecheck/build 0、runtime-evidence 0、claims 33/33 green 与 33/33 killed 均通过；隔离构建归一化后与发布 artifact 相等。
- ORCHESTRATION r61 的 1612 checks、49 selftest 与类型严格拒绝描述准确；F3/F4 在 `tasks.md:21-22` 仍未勾选，本报告不代替用户勾选或归档。

verdict: 放行
