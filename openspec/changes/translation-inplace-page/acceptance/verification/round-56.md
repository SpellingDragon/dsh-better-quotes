# round-56 独立只读终审报告

verifier: round-56 独立只读终审（≠实施者）。原仓仅写本报告；探针、变异、隔离副本、构建与临时产物均限 `/tmp/bq-r56-independent.IXZZxk`，并复用 `/tmp/bq-r55-independent` 的隔离仓库与 PDF 探针。真实 PDF 探针使用独立 headless Chrome 158，脚本结束时关闭该实例；未触碰桌面 profile、用户浏览器或用户窗口。

scope: round-55 七类代表绕过、五份 runtime JSON 的随机单字段与类型变异、canonical composer 的直接来源与重建输出、30 fullbook capture/10 sample capture/26 fixture/textMask/aligned/captureLog/dump/raster/mask/pages、F5 sparse alpha 正负锚与 14 边界、C24/C29 精确变异、真实 PDF/字体矩阵、像素门与负锚、全量/focused/typecheck/build/claims、ORCHESTRATION r61 与 F3/F4 状态。

inputs: `acceptance/verification/round-55.md`、`ORCHESTRATION.md:131` 的 r61 台账、五份 `acceptance/runtime-*-r56.json`、`acceptance/compose-runtime-evidence.py`、`acceptance/verify-runtime-provenance.py`，以及 `/tmp/bq-r61-probe`、`/tmp/bq-r56-probe`、`/tmp/bq-r60-probe/gate-negative-final`、`/tmp/bq-r49-fix`、`/tmp/bq-r45-audit`、`/tmp/bq-r55-independent` 的直接日志、JSON、PDF、PNG、dump、源码快照与隔离依赖。实施者摘要仅作为待核实断言。

not-given: 未调用真实模型；未重译大书；未安装依赖；未覆盖 Windows、全部字体/DPI；未修改原仓 `src`、测试、规格、既有证据 JSON、node_modules、`.git`、桌面 profile 或用户浏览器；未执行归档。隔离构建与变异只发生在 `/tmp`。

commands:
- `python3 /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py` → exit 0，5/5 文件、1612 checks；`--selftest` → exit 0，46 个变异（39 个直接变异＋7 个同内容别名）全部 exit 1，未变异原目录对照 exit 0。
- `python3 /tmp/bq-r56-independent.IXZZxk/mutation_probes.py` → 82 项中 65 项 exit 1、17 项 exit 0。round-55 代表绕过 39/39 全部 exit 1；随机单叶变异 40 项中 26 项 exit 1、14 项 exit 0；定向类型等价探针 3/3 exit 0。五份发布 JSON 前后 SHA-256 不变。
- `python3 .../verify-runtime-provenance.py --dir /tmp/bq-r56-independent.IXZZxk/bypasses/{080,081,082}-type-equality` → 三个最小反例均 exit 0、1612 checks。
- `python3 /tmp/bq-r56-independent.IXZZxk/trace_composer.py` → 24 个必需直接来源全部实际读取，旧 `fullbook-r56-f11.log` 读取 0 次；composer 临时输出与发布五份 JSON 逐字节相等，6035 个叶值严格 canonical JSON 相等。
- `python3 /tmp/bq-r56-independent.IXZZxk/audit_evidence.py` → exit 0，1547 项独立回算无失败：127 个 stamp（68 个唯一路径）、30 个 fullbook capture（20 个唯一路径）、10 个 sample capture、26 个唯一 fixture PDF、20 个 textMask/aligned stamp（4 个唯一 PNG）、3 个 dump、pages 与当前日志全部通过。
- `/opt/homebrew/opt/node@26/bin/node /tmp/bq-r56-independent.IXZZxk/run_sparse.mjs` → exit 0；sparse alpha 正锚 before=`refuse`、after=`color`、ink=`rgba(0, 0, 0, 0.047058823529411764)`，14/14 边界通过。
- 隔离 `/tmp/bq-r55-independent/repo`，Node `v26.3.1`：全量 exit 0（104 文件/983 测试）、focused exit 0（5 文件/299 测试）、`npm run typecheck` exit 0、`npm run build` exit 0。隔离构建仅两处路径前缀不同，最长路径优先归一化后与仓库 `lib/client.js` 逐字节相等。
- 隔离 `validate.sh claims … f` → exit 0，33/33 green、33/33 killed、0 FAIL、210 PASS；C24 failed=5，C29 failed=10。`exact_mutations.py` → C24/C29 的 `git apply --check`、`patch --dry-run`、host/client typecheck 均 0，逐字点名测试均 exit 1，还原后源码 SHA-256 仍为 `fe5df973…`。
- 独立 headless Chrome 158 当前 PDF → exit 0、48 grounds、3 mounts、errors=[]；`gap-space-149` 四档均 refuse/0 补丁并保留红点，`gap-space-147` q1 color/1 补丁、q1.5+ refuse，两个 control 四档均 color/1 补丁。当前字体 Han 3280/3280、Latin 2000/2000、color 6/6；基线 Han 3280 中 8 拒绝、Latin 2000 中 1 拒绝，errors=[]。
- 像素门复跑：sample 正常门 exit 0，页 1/2 补丁 4/3、patch/outside/chrome 全 0，4/4 负锚 detected 且 fail；`--anchor border` 与 `--anchor interior` 均 exit 1。fullbook 正常门 exit 0，286/500 补丁 2/15，patch/seam/nonMaskChange/outside 全 0；蓝线负锚 exit 1、page500 `nonMaskChange=248`。`compare_gates.py` → 复算行、阈值与规则和发布直接来源逐项相等。

frontier: 非空（2 项）。round-55 七类代表绕过已全部修复，但 canonical 整对象比较仍接受布尔值/整数/浮点数的类型变化；ORCHESTRATION r61 的校验计数也未随新门禁更新。不能进入 F3 放行或 F4 归档。

### F1 高：Python 对象相等比较接受证据字段类型变化

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:878-896`，关键为 `:893` 的 `actual == expected`。
- 最小反例：只把 `runtime-sample-r56.json:before.identity` 从布尔值 `true` 改为整数 `1`，validator 仍 exit 0、1612 checks。另两个独立最小反例为 `pixelGate[0].patchDifference` 的 `0 -> false`，以及 `fontMatrix.cohorts.driver.han` 的 `3280 -> 3280.0`，均 exit 0。随机 40 项中另有 14 个同根因 exit 0，合计 17 个。
- 实际期望：发布对象与 canonical composer 重建对象应做保留 JSON 类型的严格相等；任何单字段值或类型变化都应 exit 1。
- 根因：Python 的 `True == 1`、`False == 0`、`3280 == 3280.0` 均为真，domain 分支中的数值检查也沿用相同相等语义。当前比较不是类型严格的整对象相等。
- 建议：改为类型感知递归比较，或对两边使用 `json.dumps(..., ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)` 后比较字符串；selftest 增加 `true -> 1`、`0 -> false`、整数 -> 同值浮点数三类变异，并要求 exit 1。

### F2 低：ORCHESTRATION r61 的 validator 计数过期

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/ORCHESTRATION.md:131`。
- 最小反例：原样运行当前 validator，输出为 `PASS runtime provenance: 5/5 files, 1612 checks`；r61 行仍写“共 1606 项”。
- 实际期望：当前状态台账记录 1612 checks；46 个 selftest 变异的描述准确。
- 根因：canonical composer 门禁新增 composer 成功检查与五份对象比较，共增加 6 项，但 r61 台账未同步。
- 建议：只更新当前 ORCHESTRATION r61 行的计数为 1612；历史 round 报告保留原时点数值。F1 修复后再复核“逐项相等”的门禁语义。

正面证据:
- round-55 代表绕过 39/39 独立击杀：嵌套 source map 缺键/别名 8 项、command `/bin/true` 19 项、claims.log 伪造/别名 2 项、sample mode/rule/PDF 别名 4 项、fullbook mode 1 项、unsupportedPolicy 1 项、environment helper/note 2 项、generatedAt 相邻变化 2 项。
- canonical composer 实际读取当前 `/tmp/bq-r61-probe/fullbook-r61.log`，未读取旧 `fullbook-r56-f11.log`；发布五份 JSON 与 composer 临时输出逐字节相等。当前 source=`fe5df973d11fcfe0a20a9eb5655b55df77e15adcd3aca79e64f18dc19a6ce00c`、artifact/installed=`a3f8fed82cced8708a88a9d74e98d50d7433554618b597e24e89d08fc982e67a`、HEAD=`708163b3e2234f21365e76eddfb788bc14099580`，审后均未变化。
- `pages` 五页与当前 r61 日志 `translated` 映射严格相等；captureLog path/hash/bytes/mtime 实算一致。30 个 fullbook capture、10 个 sample capture、26 个 fixture、20 个 textMask/aligned、3 个 dump 的 raster/mask base64 SHA 与 pages/log 全部通过。
- F5 sparse alpha 正负锚、14/14 边界、C24/C29 精确变异、当前/基线真实字体矩阵均通过。sample 4/3、fullbook 2/15，正常像素门全 0，sample 负锚 4/4，fullbook 蓝线负锚 248 均有效。
- 全量 104/983、focused 5/299、typecheck/build 0、claims 33/33 green 与 33/33 killed 均通过；隔离构建归一化后与发布 artifact 相等。
- ORCHESTRATION r61 的 46 个 selftest 变异与 canonical composer 直接来源描述准确；F3/F4 在 `tasks.md:21-22` 仍未勾选，与当前 frontier 非空状态一致。

verdict: 不放行。frontier=2。发布证据数值、产品行为与回归均通过，但 F1 门禁类型旁路与 F2 台账计数失真未闭合；修复并重新独立复审前，不进入 F3 放行或 F4 归档。
