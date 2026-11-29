# round-13
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page（ORCHESTRATION.md、changes/05-acceptance/tasks.md、acceptance/claims.tsv、acceptance/mutations/C4.diff、acceptance/red/C4.log、verification/round-12.md）；src/client/reading/ReadingView.tsx（readingGeometryKey/restoresGeometry 337–361、恢复 effect 787–815）、src/client/reading/reading-store.ts（beginLoad 158–166）；tests/reading-view.client.spec.tsx（restore anchor 1333–1347、switch geometry 1420–1455）；/tmp/r13probe 隔离副本（rsync 副本 + node_modules 软链，不改工作树）。
inputs: round-12 报告的两条 frontier 与实施者修复转述（C4.diff 按现行 kept-cards 跳过块重生成；抽纯函数 readingGeometryKey/restoresGeometry 并补 restore anchor 用例）；现行树全文；claims.tsv 与 C1–C11.diff；claim 门要求（claims f 须 72 PASS 且 11 个变异击杀）。
not-given: 未运行 Desktop 真机；S1 的「jump 300 → 返回会话 → 重开 ×2」与 scrollTop 212386、S9/S10、S2/S7/S8 均未重跑；实现文件全部未跟踪，无 git 基线可 diff；实施者完整 diff 未提供（只有修复转述）。
commands:
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（72 PASS / 0 FAIL；C1–C11 共 11 条「变异击杀 (failed=2)」）
- patch -p1 --dry-run -i openspec/changes/translation-inplace-page/acceptance/mutations/C4.diff → exit 0（patching file 'src/client/reading/ReadingView.tsx'）
- cp src/client/reading/ReadingView.tsx /tmp/r13-ReadingView.bak 后 patch -p1 -i acceptance/mutations/C4.diff 再 npx vitest run tests/reading-view.client.spec.tsx -t "switch geometry" --reporter=verbose → 变异期测试 exit 1（AssertionError: expected -12 to be 300，tests/reading-view.client.spec.tsx:1454；随后 cp 还原，sha256 回基线 034e0cd2…）
- cd /tmp/r13probe 原样副本 npx vitest run tests/reading-view.client.spec.tsx -t "restore anchor" --reporter=verbose → exit 0（1 passed / 82 skipped）
- cd /tmp/r13probe 仅把 readingGeometryKey 的 fitWidth 从键中去掉后 npx vitest run tests/reading-view.client.spec.tsx -t "restore anchor" --reporter=verbose → exit 1（AssertionError: expected '-' not to be '-'）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0（37 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0（写前 73 PASS / 0 FAIL；写后复跑 79 PASS / 0 FAIL，见文末）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0（7 项正反例全过）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review openspec/changes/translation-inplace-page → exit 0（92 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/01-block-geometry → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/02-inplace-render → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/03-layer-switch → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/04-quotes-selection → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/05-acceptance → exit 0（14 PASS / 0 FAIL）
- npx vitest run tests/reading-view.client.spec.tsx → exit 0（83 passed）
- npx vitest run → exit 0（103 文件 / 775 测试全绿）
- npm run typecheck → exit 0（tsconfig.host + tsconfig.client）
- find . -path ./node_modules -prune -o -path ./.git -prune -o \( -name '*.orig' -o -name '*.rej' \) -print → exit 0（无输出）
- grep -rn "console\.\(log\|debug\|warn\|info\)\|debugger" src → exit 1（无匹配，预期）
frontier: 空
verdict: 放行

## 一、冻结证据

- 21:36:35 取基线：603 个文件 sha256（含根 `.DS_Store`）、602 个 mtime（排除 `.DS_Store`）、`git status --porcelain` 116 条。claims f（含 11 次变异应用与还原）跑完于 21:37 复取：603 个哈希、602 个 mtime、116 条 status 与基线 `diff` 全为空——claims.py 的备份/`copy2` 还原（claims.py:176–202）逐字节、逐秒回到基线。
- 随后的一次手工变异重放（`cp` 备份→patch→跑→`cp` 还原）使 `src/client/reading/ReadingView.tsx` 的 mtime 由基线 21:35:08（epoch 1795440908）前进到 21:37:29（1795441049），其 sha256 仍为基线 `034e0cd2f73f315118b9534673f3f44e2331b7bbf73896703df7ff24a1b8a181`（与 `/tmp/r13-ReadingView.bak`、基线三方一致）。这是本次验证自身的写入，非第二写者；全树其余 602 个文件哈希与 mtime 不变，`git status --porcelain` 仍 116 条。
- 本报告是唯一新增文件；全树无 `.orig`/`.rej`；`src` 全树无 `console.log/debug/warn/info`、无 `debugger`（诊断日志确已移除）。

## 二、round-12 第 1 条处置：C4 变异（关闭）

- 变异与现行代码同址：`acceptance/mutations/C4.diff`（21:35:07）唯一 hunk `@@ -797,14 +797,7 @@` 与现行 kept-cards 跳过块（`src/client/reading/ReadingView.tsx:800–807`）逐字符吻合；补丁删除该块并以 `cardsKept.current = false` 取代（C4.diff:7–15），语义正是「in-place 返回不再跳过重放、重寻址记录页」——不再是 round-12 所指的修复前恢复分支。
- 干跑与实跑：`patch -p1 --dry-run` exit 0（1/1 hunk）；实跑后 `-t "switch geometry"` 测试 exit 1，`AssertionError: expected -12 to be 300` 落在 `tests/reading-view.client.spec.tsx:1454`（切回原文层后的 `body.scrollTop` 断言），与 `acceptance/red/C4.log:98/106` 同一断言、同一读数；日志为现行 83 用例模型（`1 failed | 82 skipped`，C4.log:90），非旧 81 条。还原后源码 sha256 回基线，无 `.orig/.rej`。
- `claims f` exit 0：72 PASS / 0 FAIL，11 条「变异击杀 (failed=2)」齐全（C1–C11），C4 的「红日志在档」通过。round-12 frontier 1（claims f 红、C4 补丁应用失败、台账数字失真）已消除。

## 三、round-12 第 2 条处置：S1 恢复锚（关闭）

- 恢复判定已是纯函数并供 effect 使用：`readingGeometryKey`（`ReadingView.tsx:345–347`，键 = `fitWidth:pageSize`）、`restoresGeometry`（`:359–361`，`mounted || applied !== key`）；effect 在 `:799` 取键、`:811` 判是否重锚，kept-cards 分支（`:800–807`）保留。
- 用例在档：`tests/reading-view.client.spec.tsx:1333–1347`，逐条覆盖 round-12 要求——挂载必恢复（:1336）、同键不重跳（:1338）、版心宽度落地改变键并重锚（:1340–1342）、页尺寸落地再重锚后稳定（:1344–1346）；该用例进入 reading-view 83 条并在全量 775 中实跑通过。
- 咬合复核（仓外 `/tmp/r13probe`，rsync 副本 + node_modules 软链）：原样副本 `-t "restore anchor"` exit 0；仅把 `fitWidth` 从键中删去（`:345–347` 一处改动，其余不动）后 exit 1，`AssertionError: expected '-' not to be '-'`——锚随修复被击杀，非空转，实施者「仓外探针删 fitWidth 即红」的转述属实。
- 界线：该锚咬的是恢复决策函数；effect 的调用面由 `:799/:811` 的代码阅读与 83 条 reading-view 用例保证，未用「只改 effect、不改键函数」的第二类变异证明。S1 的真机读数仍只在台账（见未查面），本轮未重跑。

## 四、台账核对

- `ORCHESTRATION.md:54`（M'' round-12）在档且与实况一致：C4.diff 重生成、红日志重录、restore anchor 用例、全量 775 绿、claims f 72 PASS（11 击杀）、typecheck 0，本轮逐项复现。
- `ORCHESTRATION.md:40` 全量回归行「103 文件 / 775 测试全绿；typecheck exit 0」本轮复现（vitest 103/775、typecheck 0）。
- `ORCHESTRATION.md:39` claims 行「72 PASS，exit 0；含 [C11] 行；11 个变异补丁均击杀」本轮复现；「C1 首日红、C2–C10 变异捕获」的来源三分法与档内日志实况一致（C4.log 为变异捕获，失败面与现行变异对应）。
- 5.3 诚实性：`changes/05-acceptance/tasks.md:5` 的 5.3 仍未勾选；`ORCHESTRATION.md:53` 明写「S2/S7/S8 尚未复跑」，S1/S9/S10 标为真机读数；未见把未跑项记成通过，也未见宣称 S1–S10 全部复跑。

## 五、无回归复验

1. 定向：`tests/reading-view.client.spec.tsx` 83 passed；`-t "switch geometry"` 在未变异树绿、变异后被 1454 断言击杀；`restore anchor` 在未变异树绿、删 fitWidth 后红。
2. 全量：`npx vitest run` 103 文件 / 775 passed（round-12 为 774，增量即 restore anchor）；`npm run typecheck` exit 0。
3. 门禁：claims s5 37 PASS / 0 FAIL；claims f 72 PASS / 0 FAIL；verify s5 写前 73 PASS / 0 FAIL；selftest 7 项全过；review 92 PASS / 0 FAIL；五个域 sub 各 14 PASS / 0 FAIL。
4. 卫生：全树无 `.orig/.rej`；`src` 无调试日志；claims f 与手工变异均按字节还原。

## 六、观察（不立 frontier）

- `ORCHESTRATION.md:39` 括注「末次复核随 round-9」已陈旧：C11 行在 round-10 才入表（`:52` round-10 行、`:50` 版式闸门细化行），round-10/12 行与 round-13 均复跑 claims f。数字与击杀面本轮为真，仅 provenance 括注过时；建议下次台账写入（5.3 关闭时）一并刷新，不构成阻断。
- `ORCHESTRATION.md:53` 的「全量 774 绿」是 S1 修复当时的读数；restore anchor 用例加入后为 775（`:40`/`:54`），按行序可辨，不构成矛盾。
- kept-cards 分支在 `cardsKept` 为真而 `mounted` 为假的唯一路径（译文层内直接关文档）不改变行为：换文档时 `beginLoad` 清 location（`reading-store.ts:159`），同文档重开保留 location，分支把记录页留给后续布局步（`ReadingView.tsx:804`）；未发现回跳或漏恢复缺陷。
- 版心键在 pageSize 落地后仅剩历史值（`:814` 清 `unmeasuredPage` 后，`:810` 先返回），对读中 resize 安全；「pageSize 永不落地 + resize」回跳挂载页的窗口与 round-12 观察相同，仍属已知取舍，未扩大。

## 七、未查面

- Desktop 真机未运行：S1「jump 300 → 返回会话 → 重开 ×2」、scrollTop 212386、S9/S10 与 S2/S7/S8 均未重跑；台账的真机证据未独立复核，只能确认与代码行为不矛盾。
- 实现文件全部未跟踪：无法给出相对 git 基线的最小 diff；「修复只动了该 effect 并新增纯函数/用例」依据全文阅读、哈希与 mtime，不是 diff。
- `/tmp/r13probe` 为 jsdom + 纯函数级探针，不能替代浏览器像素/滚动验证。

## 八、写入后复核

- 本文件写入后复跑 `validate.sh verify … s5`：exit 0（79 PASS / 0 FAIL）；复取 603 个基线文件 sha256 与 status，除本文件新增外零差异（`src/client/reading/ReadingView.tsx` 仅 mtime 为本次自身还原所致，哈希等于基线）。
