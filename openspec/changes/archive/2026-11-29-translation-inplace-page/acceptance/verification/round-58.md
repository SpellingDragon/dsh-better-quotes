# round-58 独立终审

verifier: 独立只读终审（≠实施者；仅写 /tmp/bq-r58-audit.KgcWgq 探针、隔离副本与本报告）
scope: 只审 openspec/changes/translation-inplace-page 的 round-58 包络：五份 runtime-*-r56.json、canonical composer、runtime provenance、r61 台账、F5/C24/C29、真实 PDF/字体矩阵、sample/fullbook 像素门与末轮报告结构。
inputs: ORCHESTRATION.md 的 round-58 包络与 r61 行、五份 runtime JSON、acceptance/compose-runtime-evidence.py、acceptance/verify-runtime-provenance.py、changes/05-acceptance/tasks.md、claims.tsv、mutations/C24.diff、mutations/C29.diff，以及 /tmp/bq-r61-probe、/tmp/bq-r56-probe、/tmp/bq-r60-probe/gate-negative-final、/tmp/bq-r49-fix、/tmp/bq-r45-audit、/tmp/bq-r60-audit 的直接日志、JSON、PDF、PNG、dump、源码快照与既有隔离依赖。
not-given: 未调用模型、未重译大书、未安装依赖、未覆盖 Windows/全部字体/DPI、未改原仓 src/tests/specs/既有证据 JSON/node_modules/.git/桌面 profile/用户浏览器、未执行归档；round-57 的 verdict 未作为本轮凭据。
audit-envelope: changed=verify-runtime-provenance.py、compose-runtime-evidence.py、五份 runtime-*-r56.json、ORCHESTRATION r61/round-58、05 tasks 5.10、技能 verify.py/validate.sh;invariants=I1 叶值/类型/键集合/来源身份变化即拒绝，I2 五份对象精确等于 canonical 重建，I3 path/hash/bytes/mtime/source/artifact/installed/HEAD 精确绑定，I4 补丁外与交互不变且正常像素门为0/负锚可检，I5 sparse-alpha 与 C24/C29 有效，I6 末轮结构完整且历史缺exit不阻断;exclusions=不新增证据字段或威胁模型、不重审无关产品模块、不重译、不覆盖 Windows/全部字体/DPI;probe-budget=3个精确类型反例+最多9个随机变异、1次composer追踪重建、1次sparse/C24/C29回归、1次sample/fullbook像素门与负锚、机判门全套各1次;stop=覆盖矩阵完成、frontier空、两类根因关闭、observations处置完毕。
commands:
- `python3 acceptance/verify-runtime-provenance.py` → exit 0，5/5 文件、1612 checks；`--selftest` → exit 0，42 个直接变异+7 个别名共 49 个均 exit 1，发布目录对照 exit 0。
- `bash $SKILL/scripts/validate.sh selftest` → exit 0，31 项全过，包含历史 round-56 缺 exit 不阻断、末轮缺 exit/缺审核包络/未收敛必须拒绝。
- `python3 /tmp/bq-r58-audit.KgcWgq/type-mutation-probe.py` → exit 0；true→1、0→false、3280→3280.0 及 9 个随机单叶/类型变异共 12/12 被 validator exit 1，0 个 exit 0。
- `python3 /tmp/bq-r58-audit.KgcWgq/compose-audited.py` → exit 0；`compare-composer.py` → exit 0，177 次实际读取中旧 fullbook-r56-f11.log 读取0、已发布 runtime JSON 读取0，/tmp 重建 5/5 与发布件递归类型严格相等。
- `python3 /tmp/bq-r58-audit.KgcWgq/provenance-audit.py` → exit 0，15408 项独立回算通过，127 个 stamp、26 个 fixture、4 个 dump 行、pages/capture/textMask/aligned/captureLog 全部绑定。
- `/opt/homebrew/opt/node@26/bin/node /tmp/bq-r58-audit.KgcWgq/run-sparse.mjs` → exit 0，sparse-alpha before=refuse、after=color、ink=rgba(0,0,0,0.047058823529411764)=12/255，14/14 边界通过。
- 隔离 PDF 探针 current build/run → exit 0，48 grounds、3 mounts、errors=[]；baseline build/run → exit 0；`pdf-compare` 校核 → exit 0，当前 Han 3280/3280、Latin 2000/2000，基线 Han 8/Latin 1 拒绝，gap-space-149 四档 refuse/0，control 四档 color/1。
- sample 像素门正常 → exit 0，4/3 补丁、patch/outside/chrome 全0、4/4 负锚检出；border → exit 1（预期），interior → exit 1（预期）；fullbook 正常 → exit 0，2/15、patch/seam/nonMask/outside 全0；蓝线负锚 → exit 1（预期），page500 nonMaskChange=248；gate compare → exit 0。
- 原仓 `validate.sh runtime-evidence` → exit 0；`validate.sh review` → exit 0；`validate.sh closure` → exit 0；`verify.py … f` 落盘前 → exit 1（预期，round-57 为末轮且未收敛）。
- /tmp 隔离副本 full suite → exit 0，104 文件/983 测试；focused → exit 0，5 文件/299 测试；host/client typecheck → exit 0；`npm run build` → exit 0，归一化构建路径后 artifact SHA-256=`a3f8fed8…`，与原仓逐字节相等。
- 隔离 `validate.sh claims … f` → exit 0，210 PASS、0 FAIL、33/33 green、33/33 killed，C24 failed=5、C29 failed=10；`exact-mutations.py` → exit 0，C24/C29 preflight/apply/双 typecheck 均0、逐字点名测试均 exit 1，还原源码 SHA-256=`fe5df973…`，无 .orig/.rej。
- r61 台账关键字与 F3/F4 状态核对 → exit 0；原仓最终身份核对 → exit 0，HEAD/source/artifact/installed/round-57 均未漂移。
- `python3 $SKILL/scripts/verify.py openspec/changes/translation-inplace-page f` 在本报告落盘后重跑 → exit 0。
frontier: 空
observations: 已处置：隔离 build 的原始哈希仅因 /private/tmp 绝对路径嵌入而不同，归一化后精确等于 a3f8fed8；实体依赖复制首次导致 .bin/tsc 断链，修复 /tmp 内 .bin 后 build 通过；fullbook page500 crossLoadChromeDifference=1 按规则只报告不门禁，同载 outsideDifference=0；verify f 落盘前红是 round57 末轮缺新结构且未收敛，落盘后转绿；round57 SHA-256 保持 cdbf6eca…，其 verdict 未采信。
convergence: envelope-covered=yes;prior-root-causes=closed;frontier=empty;observations=disposed
verdict: 放行

## blockers

无。

## 关键证据

- 身份：HEAD=`708163b3e2234f21365e76eddfb788bc14099580`，source=`fe5df973d11fcfe0a20a9eb5655b55df77e15adcd3aca79e64f18dc19a6ce00c`，artifact=installed=`a3f8fed82cced8708a88a9d74e98d50d7433554618b597e24e89d08fc982e67a`；artifact mtime=`2026-11-29T10:37:23Z`，五份 generatedAt=`2026-11-29T10:41:21.280Z`。
- 类型根因关闭：三类精确反例与 9 个随机变异全部 exit 1；canonical composer 不读旧 log/发布 JSON，重建对象类型严格相等。
- mtime/来源根因关闭：127 个 stamp 的 path/hash/bytes/mtime 与 source/artifact/installed/HEAD 回算通过；pages 来自 `/tmp/bq-r61-probe/fullbook-r61.log`，capture/fixture/textMask/dump 均回到直接文件。
- 产品与像素：F5 正锚 12/255、14/14 边界、C24/C29 精确变异、真实 PDF 与字体矩阵均通过；sample 4/3、fullbook 2/15，正常门全 0，sample 负锚 4/4、fullbook 蓝线 248。
- 工程门：full 104/983、focused 5/299、typecheck/build 0、claims 33/33/0；build 原始路径差异归一化后逐字节复现。
- 历史保全：round-57.md SHA-256=`cdbf6eca72e44fc64114ad553087d0efe09ef04bd35a429251aa2a3d91323d2e`，未修改；F3/F4 仍未勾选，本轮不代替用户真机验收或归档授权。
