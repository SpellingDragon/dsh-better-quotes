# round-12
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page（ORCHESTRATION.md、changes/05-acceptance/tasks.md、acceptance/claims.tsv、acceptance/mutations/C1–C11.diff、acceptance/red/C4.log、verification/round-1..11）；src/client/reading/ReadingView.tsx（恢复 effect 747–790 与 refs 754–760）、src/client/pdf/use-pdf-reader.ts、src/client/pdf/PdfPages.tsx；tests/reading-view.client.spec.tsx；/tmp/round12 隔离副本探针（rsync 副本 + node_modules 软链，不改工作树）。
inputs: ORCHESTRATION.md:53 的 S1 修复转述与真机读数（jump 300 → 返回会话 → 重开 ×2：pager/可见页 300、scrollTop 212386）；round-11 报告；现行树全文；claims.tsv 与 C1–C11.diff；claim 门要求（claims f 须 72 PASS 且 11 个变异击杀）。
not-given: 未运行 Desktop 真机；S1 真机步骤、截图与 scrollTop 212386 只在台账，未重跑；S9/S10 与 S2/S7/S8 无新证据；实现文件全部未跟踪，无 git 基线可 diff；实施者只提供修复转述，未提供完整 diff。
commands:
- npx vitest run tests/reading-view.client.spec.tsx → exit 0（82 passed）
- npx vitest run → exit 0（103 文件 / 774 passed）
- npm run typecheck → exit 0（tsconfig.host + tsconfig.client）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0（37 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 1（71 PASS / 1 FAIL：C4 变异补丁应用失败；变异击杀 10 条）
- patch -p1 --dry-run -i openspec/changes/translation-inplace-page/acceptance/mutations/C4.diff → exit 1（1 out of 1 hunks failed）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0（67 PASS / 0 FAIL，写入本报告前）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0（7 项正反例全过）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review openspec/changes/translation-inplace-page → exit 0（92 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/01-block-geometry → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/02-inplace-render → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/03-layer-switch → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/04-quotes-selection → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/05-acceptance → exit 0（14 PASS / 0 FAIL）
- /tmp 探针（副本 src/client/reading/ReadingView.tsx:773 的几何键去掉 fitWidth）：npx vitest run tests/reading-view.client.spec.tsx → exit 0（82 passed）
- /tmp 探针（副本把 1763 用例的 stubPageLayout 换 stubCardLayout、末断言换 toBeCloseTo）：现行修复版 → exit 0（1 passed）；去掉 fitWidth 键版 → exit 1（cardTop(2) = -836.9411764705883，期望 12）
- find src -name '*.orig' -o -name '*.rej' → exit 0（无输出）
frontier:
- claims f 红：acceptance/mutations/C4.diff 仍按 S1 修复前的恢复 effect 生成（C4.diff mtime 18:47:02，ReadingView.tsx mtime 21:25:09），patch 应用失败；claims f exit 1（71 PASS / 1 FAIL，11 个变异只击杀 10 个），ORCHESTRATION.md:39 的“72 PASS、11 个变异补丁均击杀”已失真。须按现行 ReadingView.tsx:774–789 重生成 C4.diff（并重捕 red/C4.log），回到 72 PASS / 11 击杀。
- S1 修复无测试咬合：把 fitWidth 从几何键（ReadingView.tsx:773）移除后 reading-view 82 条仍全绿；现有重开用例（tests/reading-view.client.spec.tsx:1763–1782）用 stubPageLayout（:220–227，与卡高无关），咬不住“挂载后宽度步重锚”。/tmp 探针证明可咬合：同一用例换 stubCardLayout（:248–257）后，修复版 cardTop(2)=12、去掉 fitWidth 键版 cardTop(2)=-836.94。须补一条覆盖宽度步的锚（或按 5.3 台账明确登记 S1 为仅真机证据）。
verdict: 不放行

## 一、冻结证据

- 21:26:59 取基线：602 个文件 sha256（含根 `.DS_Store`）、601 个 mtime（排除 `.DS_Store`）、`git status --porcelain` 116 条；全部命令（含 claims f 的变异应用与还原、/tmp 探针）跑完于 21:29:54 复取，三份 `diff` 均为空：文件内容与 mtime 逐字节、逐秒不变，未出现第二写者。
- claims f 在 21:28 应用了 10 个变异并逐一还原：`ReadingView.tsx` 收尾 sha256 仍为 `1cfd160e…`（= 基线），`use-pdf-reader.ts` 仍为 `e8817c2e…`；claims.py 的 `copy2` 还原 + 字节复核（claims.py:176-203）通过；`src` 与全树无 `.orig`/`.rej`。
- 本报告是唯一写入；写后复跑 verify s5 并复取 sha256，除本文件外的差异应为零（见文末）。
- 树内既有产物（`lib/`、`dsh-better-quotes-0.6.1.tgz` 为 21:25 构建、ORCHESTRATION.md 为 21:26:44）与本轮命令无关，mtime/哈希均未变。

## 二、恢复 effect 审查（ReadingView.tsx:754–790）

### 逻辑与几何键

- refs：`cardsShown`（754）、`cardsKept`（757）、`unmeasuredPage`（758）、`appliedGeometry`（760）；effect 依赖 `[inPlaceActive, pdfReader, variant]`（790），`pdfReader` 每次渲染是新对象（use-pdf-reader.ts:244–261），故 effect 每渲染重跑，全靠内部守卫收敛。
- 键：`fitWidth:pageSize`（773）。`fitWidth` 初值 0（use-pdf-reader.ts:109），在 layout effect 里按 body 宽度量出（:149–156）；`pageSize` 由首栅格 `reportPageSize` 一次性写入（:239–241，`previous ?? size`），换文档时重置（:141–146）。
- 挂载：`mounted` 由 `shown && !cardsShown.current` 判定（762–765）；挂载时记住 `locationRef.current.page`（782），且即使键未变也必然 `goToPage`（786 的返回条件只在“非挂载且未变”时成立）。
- 键变重锚：`changed = appliedGeometry.current !== key`（785）；`goToPage(page)` 后记录键（787–788）；`pageSize` 已落地则清空 `unmeasuredPage`（789）。
- 卡高确实随这两步变化：卡宽=`fitWidth*zoom`，高=`base.height * 显示宽/基宽`（PdfPages.tsx:119、296–299），基宽在无栅格时取 `DEFAULT_PAGE`=816×1056（use-pdf-reader.ts:23、PdfPages.tsx:92）。故“首次 live 提交 goToPage 用的是 fitWidth=0 的默认布局、随后的宽度步会整体改卡高”与台账根因一致；键含 fitWidth 后，宽度步落地即重锚。量宽 effect 声明在恢复 effect 之前（use-pdf-reader.ts:149–160 vs ReadingView.tsx:761），其 `setFitWidth` 在 paint 前同步重渲染，重锚发生在同帧内，错位中间态不落屏。
- pageSize 落地路径保留：`unmeasuredPage` 在挂载时保留到首栅格把页高落地（789），键再次变化 → 再重锚；`tests/reading-view.client.spec.tsx:1678–1725` 的“puts the recorded page back again once the page cards take the document's page size”正是这一路径，本轮 82 条全绿。
- in-place kept 返回：译文层期间 `shown=false`（762）→ `cardsShown=false`；返回时 `mounted=true`，kept 分支消费 `cardsKept`（774–781），不重放，只记键；若此刻 `pageSize` 仍未知，则把记录页留给后续布局步（778）。译文层同一批卡不卸载，滚动已是读者的，跳过重放正确。

### 是否可能渲染环/重复跳

- 不构成环：重锚后 `unmeasuredPage` 在 pageSize 已知时清空（789），其余渲染在 `page===undefined`（784）或 `!mounted && !changed`（786）处返回；`goToPage` 的 `setCurrentPage`（use-pdf-reader.ts:236）最多触发一次额外渲染，位置 effect（ReadingView.tsx:740–745）见页相等即不写 store。本轮 82/774 全绿，无 React 更新深度报错。
- 重复跳的窗口被限制在“挂载→首栅格”之间：之后 `unmeasuredPage` 已清空，窗口宽度（resize）变化只改键、不重锚（783–784 先返回），不会把已手动翻页的读者拉回挂载页。
- 残余边界（观察级）：若首栅格永不报 `pageSize`（`reportPageSize` 不触发），`unmeasuredPage` 会长期保留；此后一次 fitWidth 变化（窗口 resize）会把读者重锚回挂载时的记录页。该窗口在真实阅读里通常只有一两帧；修复前代码根本不响应宽度步，这是为 S1 付出的已知取舍，建议在 5.3 runbook 登记，不立 frontier。

## 三、台账 5.3 行核对（ORCHESTRATION.md:53）

- 根因转述与代码一致：默认页高 1056（DEFAULT_PAGE，use-pdf-reader.ts:23）、首提交未量宽、旧校正只挂 pageSize（C4.diff 删除的旧分支是“仅挂载时 `locationRef.current.page`，否则沿用 `unmeasuredPage`”）。
- 修复转述与代码一致：“几何键（fitWidth:pageSize）变化重锚”= ReadingView.tsx:773/785–788；“挂载时记住记录页”= 782；“in-place 返回同步记下当前键”= 779。
- “诊断用的临时日志已移除”属实：`src` 全树 grep 无 `console.log/debug/warn/info`、`debugger`、`probe`；`use-pdf-reader.ts` 的 `console.error` 计数为 0，`ReadingView.tsx` 仅剩 4 处错误路径 `console.error`（658、698、908、1012）。
- 测试数字属实：reading-view 82、全量 774、typecheck 0 均本轮实跑复现。
- “S2/S7/S8 未跑、叶保持开”属实：`changes/05-acceptance/tasks.md:5` 的 5.3 仍未勾选，台账行自述“进行中”，未冒充完成。
- 界线：jump 300 → 重开 ×2、scrollTop 212386 是台账记录的真机证据，本轮未重跑（见未查面）；只能确认它与代码行为不矛盾，不能确认读数本身。
- 同表 `ORCHESTRATION.md:39` 的 claims f 行已失真（72 PASS / 11 击杀 vs 实际 71/1、10 击杀），见 frontier 1；`:35` 的“仅页高落地时按记录页重锚”是 W0 历史行，已被 `:53` 取代，按时间顺序可辨，不另立。

## 四、无回归复验

1. 定向：`tests/reading-view.client.spec.tsx` 82 passed；含 1678（pageSize 落地重锚）、1763（重开恢复）、1404（切层几何/滚动）与全部 in-place 锚。
2. 全量：103 文件 / 774 passed；`npm run typecheck` exit 0。
3. claims s5：37 PASS / 0 FAIL；verify s5（写前）：67 PASS / 0 FAIL；selftest 7 项全过；review 92 PASS / 0 FAIL；五个域 sub 各 14 PASS / 0 FAIL。
4. 无 `.orig`/`.rej`，变异无残留签名（哈希与基线一致）。
5. claims f 唯一红项为 C4 变异应用失败（frontier 1），其余 10 个变异均击杀（failed=2）。

## 五、观察（不立 frontier）

- 几何键在 pageSize 落地后实际只剩历史值：`unmeasuredPage` 已清空（789），此后 fitWidth 变化不再重锚（784 先返回）。对“读中 resize”是安全的；对“pageSize 永不落地 + resize”会回跳挂载页（见二·残余边界）。
- `appliedGeometry` 在 `!shown` 时不重置（766–769），但任何真正挂载都会无条件重放（786），故不会被历史键压住；in-place 返回的跳过来自 `cardsKept` 而非键相等，语义分离清楚。
- 现有 1763 用例若直接换 `stubCardLayout` 且保留 `toBe(12)` 会因浮点（12.000000000000057）失败；补锚时须用 `toBeCloseTo`（/tmp 探针已证）。
- 重生成 C4.diff 后，`acceptance/red/C4.log` 是 81 条用例时捕获的（断言 `expected -12 to be 300`）；若新变异失败面不同，应按 new mutation 重捕，避免红日志与变异对不上号。

## 六、未查面

- 未运行 Desktop 真机：S1 的“返回会话→重开 ×2”与 scrollTop 212386、S9/S10、S2/S7/S8 均未重跑；台账真机证据未独立复核。
- 实现文件全部未跟踪：无法给出相对 git 基线的最小 diff，“修复只动了该 effect 与删日志”依据的是 mtime（ReadingView 21:25:09、use-pdf-reader 21:25:17、tests 21:14:22）与全文阅读，不是 diff。
- /tmp 探针是 jsdom + stub 布局的合成复现，不能替代浏览器像素/滚动验证；S1 真机修复仅由台账背书。
