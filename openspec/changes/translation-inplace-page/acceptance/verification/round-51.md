# round-51 独立只读终审报告

verifier: round-51 独立只读终审（≠实施者）；未复用实施者结论。原仓仅写本报告，实验与临时产物均限 `/tmp`（主要为 `/tmp/bq-r51-audit` 与 `/tmp/bq-r49-fix`）；真实 PDF 探针使用独立 headless Chrome 并在结束后关闭，未修改桌面 profile、用户浏览器或用户窗口。
scope: round-50 F5/F9、C24/C29、真实 PDF 与字体矩阵、sample/fullbook 像素门、claims f、全量/聚焦/typecheck/build、r61 五份 JSON 与 provenance validator、ORCHESTRATION/tasks 状态。
inputs: round-50.md、ORCHESTRATION.md 第 131 行 r61 台账、orchestration/inplace-render spec、02 design/tasks、claims.tsv、C24/C29.diff、当前源码/测试/产物、r56 五份 JSON、runtime-evidence.tsv、verify-runtime-provenance.py、r61 直接输入与 pre-fix baseline；实施者摘要仅作为待核实断言。
not-given: 未调用真实模型；未重译大书；未覆盖 Windows、全部字体/DPI；未伪造用户裁定；未安装依赖；未修改 src/tests/spec/design/tasks/ORCHESTRATION/claims/mutations/既有 evidence JSON、node_modules、.git、桌面 profile 或用户浏览器。

commands:
- `/opt/homebrew/opt/node@26/bin/node /tmp/bq-r61-probe/sparse-alpha-r61.mjs` → exit 0；12 个黑像素 alpha=1..12 全在主 glyphBox 内，before=`refuse`，after=`color` 且 `ink=rgba(0,0,0,12/255)`。
- 从当前源码与 `/tmp/bq-r60-audit/src/client/reading/inplace-background.ts` 分别独立 esbuild，运行 `/tmp/bq-r51-audit/sparse-alpha-matrix.mjs` → exit 0，14/14；覆盖 total=1 外来单像素、total=2、total=40/41 的 2px/5% 边界、unowned/shared/own-box、主框内单异常与正常多 alpha。
- 隔离 `/tmp/bq-r51-audit/repo`：`node ./node_modules/vitest/vitest.mjs run --no-cache` → exit 0，104 文件/983 测试；五项 focused → exit 0，5 文件/299；`tests/inplace-background.spec.ts` → exit 0，84 测试；三个精确锚 → exit 0，3 passed/81 skipped。
- 隔离 `tsc -p tsconfig.host.json` → exit 0；`tsc -p tsconfig.client.json` → exit 0；`npm run build` → exit 0；归一化 13 处依赖模块注释路径后 `lib/client.js` 与仓库逐字节相同，SHA-256 `a3f8fed82cced8708a88a9d74e98d50d7433554618b597e24e89d08fc982e67a`。
- 隔离 C29.diff：`git apply --check`/apply → exit 0，host/client typecheck 均 exit 0，精确点名 `background: one source pixel per alpha layer keeps the highest source alpha` → exit 1（1 failed/83 skipped），还原 cmp exit 0。
- 隔离 C24.diff：`git apply --check`/apply → exit 0，host/client typecheck 均 exit 0，精确点名 `background: a one-pixel source color outside every glyph box keeps the original words` → exit 1（1 failed/83 skipped），还原 cmp exit 0。
- 隔离 `validate.sh claims … f` → exit 0，33/33 green、33/33 killed、0 FAIL、210 PASS；C24 failed=5，C29 failed=10。
- 从当前与 pre-fix 源码分别构建真实 PDF 探针并运行 `BQ_ONLY=all run.mjs` → 均 exit 0；48 grounds、3 mounts、errors 在 A/B 间逐项相同；当前 Han 3280/3280、Latin 2000/2000、color 6/6，baseline Han 8、Latin 1 拒绝。
- `node /tmp/bq-r61-probe/sample-pixel-gate-r61.mjs` → exit 0；页 1/2 补丁 4/3、patch/outside=0，边框与内部负锚 4/4 detected 且 fail。
- `BQ_GATE_OUT=/tmp/bq-r51-audit/fullbook-gate.json node /tmp/bq-r56-probe/pixel-gate-r56.mjs` → exit 0；286/500 补丁 2/15，patch/seam/nonMaskChange/outside 全 0；同一 gate 的蓝线负锚 → exit 1，page500 `nonMaskChange=248`。
- `python3 acceptance/verify-runtime-provenance.py` → exit 0，5/5、985 checks；`--selftest` → exit 0；`runtime-evidence.sh` → exit 0，14/14。
- 隔离 JSON 篡改：嵌套非 baseline hash、fixture path、dumpPath/hash、过去 generatedAt、harness path、旧 hash 越界、删 sample 页1 capture、baseline 缺 stamp/bundle/command 或冒充当前源 → 均 exit 1；另发现 fullbook capture 双处镜像篡改/删除、未来 generatedAt、gitHead 篡改 → exit 0，构成 F9。

frontier: 非空（1 项：F9）。

### F9 高：r61 仍混入旧 fullbook 直接来源，且 provenance validator 可被绕过

- 文件：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/runtime-fullbook-echo-r56.json:172-268`；生成脚本 `/tmp/bq-r61-probe/write-evidence-r61.py:90,214`；校验器 `/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py:209,334-345,356-383,434-442`；ORCHESTRATION `/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/ORCHESTRATION.md:131`。
- 最小反例一（旧运行重贴）：composer 第 90 行实际加载 `/tmp/bq-r56-probe/fullbook-r56-f11.log`，其 mtime 为 `2026-11-27T19:21:42Z`；当前 `inplace-background.ts` mtime 为 `20:05:34Z`，当前 `lib/client.js` mtime 为 `20:27:17Z`。发布 JSON 的 `pages` 段与该旧日志逐项相同。当前确有 `/tmp/bq-r61-probe/fullbook-r61.log`（mtime `20:24:45Z`）且内容与旧日志相同，但 composer 未使用它，`pages` 段也没有自身 runId/generatedAt/source/artifact/harness stamp。数值未发现分歧，但直接来源仍是修复前运行，违反“fullbook 必须来自当前源码，不得旧运行重贴哈希”的明确验收条件。
- 最小反例二（无路径 hash）：fullbook 三组 provenance 共 30 个 capture stamp 只有 `bytes/mtime/sha256`，没有 `path`。校验器只在对象同时含 `path+sha256` 时回算文件，故这些 capture hash 实际未与任何文件绑定。把 `pixelGateProvenance.captures["286-original"].sha256` 与镜像 `pixelGate["286"].capture.original` 一起改为 `1111…`，validator exit 0；把两处一起删除，仍 exit 0。单改一处 exit 1 只证明镜像一致性，不证明文件真实性。ORCHESTRATION 所称“fullbook capture 均按 path/hash 双向绑定”不成立。
- 最小反例三（时间/版本校验单边）：把顶层 `generatedAt` 改为 `2099-01-01T00:00:00Z`，validator exit 0；把 `pixelGateProvenance.gitHead` 改为 `1111111111111111111111111111111111111111`，仍 exit 0。当前 `gitHead` 恰好等于仓库 HEAD，但校验器只检查 hash 形态，不核对当前 HEAD；时间只拒绝过去，不拒绝未来。
- 实际/期望：实际接受旧 direct source、无路径 capture 和可伪造时间/版本；期望 fullbook `pages` 来自当前 r61 运行并带可回算 stamp，每个 capture 同时含 path/hash，generatedAt 不得晚于校验时刻，gitHead 等于当前仓库 HEAD（或删除该字段）。D5“任一哈希不一致即证据作废”和 r61 台账的“全部当前运行”承诺目前均未闭合。
- 根因：composer 仅对 sample 的 artifact/installed 做前置一致性检查，却对 fullbook `pages` 使用旧 `/tmp/bq-r56-probe/fullbook-r56-f11.log`；validator 的 stamp 收集要求 `path+sha256`，而 fullbook gate 的 `stamp()` 未写 path；domain check 只比较 JSON 镜像；时间检查只有下界；`gitHead` 只进入通用 hash 形态检查。
- 建议：从当前 r61 fullbook 日志重写 `pages` 并为该段增加 runId/generatedAt/source/artifact/harness/command stamp；为全部 30 个 capture 补 path 后逐个回算；拒绝未来 generatedAt；核对 gitHead 与当前 HEAD；selftest 增加“同时改镜像 hash/删除镜像 capture/未来时间/伪造 gitHead”四个反例。不得仅重贴顶层当前哈希。

正面证据:
- F5 已独立修复：修正探针坐标真实落入 glyphBox，current 从 refuse 转 color 且 alpha=12/255；14 例边界矩阵全部通过。total=1 外来单像素不劫持；total=2 仍要求 2 像素；total=40/41 分别保持 2/3 像素门槛；unowned/shared/own-box 少数异色仍拒绝；正常多 alpha 与主框内单异常符合既有契约。
- 新正锚与新负锚均绿；C29/C24 变异均干净 apply、host/client typecheck 0、精确点名用例红、还原后 cmp 0；claims f 33/33 green、33/33 killed、0 FAIL。
- 真实 PDF A/B：`gap-space-149` quality=1/1.5/2/3 全 refuse、0 补丁，挂载 0 补丁/1 waiting 且红点保留；`gap-space-147` q1 的 shared 红点 color/1 补丁，q1.5+ 因红像素归属变化 refuse；`gap-control` 与 `gap-inside-box` 全质量 color/1 补丁。48 grounds 与 3 mounts 在 current/baseline 间完全相同，唯一矩阵差异是 baseline Han 8 + Latin 1 误拒，current Han 3280/3280、Latin 2000/2000。
- 全量 983、focused 299、inplace-background 84、host/client typecheck、build 均通过；隔离构建归一化后与仓库/桌面 installed `a3f8fed8…` 一致。sample 4/3、fullbook 2/15，正常像素门全 0，sample 负锚 4/4、fullbook 蓝线负锚 248 均有效。
- r61 五份 JSON 顶层 source/artifact/installed 均为当前值；sample、text-mask/runtime fixtures、font matrix、color attribution、pointer/lifecycle 的直接输入 mtime 均晚于当前源码；pre-fix baseline hash `5e3eede…` 与当前 `fe5df973…` 不同，源码 diff 仅稀疏 alpha 公式，baseline bundle 内仍是旧公式。
- ORCHESTRATION r61 的测试、真实 PDF、字体矩阵、像素门数字与独立复跑一致；但 F9 相关“全部当前运行/fullbook capture path-hash 绑定”不准确。tasks 中 F3、F4 仍未勾选，与当前不放行状态一致。

verdict: 不放行。F5 已闭合；F9 仍有旧 direct source 与 validator 绕过，frontier 非空，不能进入 F3 放行或归档。
