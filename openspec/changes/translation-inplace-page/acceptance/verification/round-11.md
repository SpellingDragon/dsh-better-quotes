# round-11
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page 全树（proposal/design/tasks/ORCHESTRATION、specs/orchestration、5 域四件套与 specs、acceptance/claims.tsv、red/C1–C11.log、mutations/C1–C11.diff、verification/round-1..10）；src/client/pdf/{page-blocks.ts,PdfPages.tsx}、src/client/reading/{InPlaceLayer.tsx,inplace-fit.ts,inplace-projection.ts,ReadingView.tsx}、src/client/styles.interaction.ts；tests/{inplace-geometry.spec.ts,inplace-render.client.spec.tsx,inplace-pages.client.spec.tsx,reading-view.client.spec.tsx}；skill 的 claims.py/verify.py/validate.sh；/tmp 合成探针（页级 vs 逐 unit 闸门对照、含行内代码正文、两栏、单栏、C11 变异重放）。
inputs: round-10 报告的两项 frontier（A 接口面、B 页级闸门）与实施者 round-11 的修复转述；现行树全文；本轮门禁全部实跑读数；/tmp 探针与 C11 变异重放（不依赖仓外样书）。
not-given: 未运行 Desktop 应用；5.2/5.3 真机步骤未执行；真机截图与 120/500/733 页取样在仓外，未重采样；无用户“ok”原话，只有台账引述；实现文件全部未跟踪，无 git 基线可 diff；实施者完整改动清单未提供（只有两项转述）。
commands:
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0（37 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（72 PASS / 0 FAIL；C1–C11 共 11 条“变异击杀 (failed=2)”）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0（写本报告前 61 PASS / 0 FAIL；写入后复跑 67 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0（7 项正反例全过）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review openspec/changes/translation-inplace-page → exit 0（92 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/01-block-geometry → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/02-inplace-render → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/03-layer-switch → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/04-quotes-selection → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/05-acceptance → exit 0（14 PASS / 0 FAIL）
- npx vitest run → exit 0（103 文件 / 774 测试全绿）
- npm run typecheck → exit 0（tsconfig.host + tsconfig.client）
- find src -name '*.orig' -o -name '*.rej' → exit 0（无输出）
- C11 变异重放：patch -p1 -i acceptance/mutations/C11.diff 后 npx vitest run tests/reading-view.client.spec.tsx -t "complex page" --reporter=verbose → 测试 exit 1（AssertionError，与在档 red/C11.log 同一断言与同一 DOM 载荷；随后 cp 还原、cmp 与 shasum -c 均 exit 0）
- ./node_modules/.bin/esbuild /tmp/r11/probe.ts --bundle --platform=node --format=esm --outfile=/tmp/r11/probe.mjs → exit 0；node /tmp/r11/probe.mjs → exit 0（混合页 current=complex/0、逐 unit 旧实现 complex/1；行内代码正文 prose/1；两栏 complex/0；单栏 prose/1）
- npx vitest run tests/inplace-geometry.spec.ts --reporter=verbose → exit 0（12 测试，含混合页用例）
- npx vitest run tests/reading-view.client.spec.tsx -t "complex page" --reporter=verbose → exit 0（1 passed / 81 skipped）
frontier: 空
verdict: 放行

## 一、冻结证据

- 21:06 取基线：openspec/src/tests/script 下 424 个文件 sha256、`git status --porcelain` 116 条；起跑前 `find -newermt '2026-11-23 21:06'` 零命中，树已静止（最后一次写为 21:05:34 的 `ORCHESTRATION.md`）。
- 全部命令（含 claims f 的 11 次变异应用与还原、C11 变异手工重放）跑完复取：424 个文件 sha256 `diff` 为空、`git status --porcelain` 仍 116 条、`find -newermt 21:06` 零命中、`find src` 与全树 `.orig/.rej` 零命中。C11 重放以 `cp -p` 备份、`cmp` 与 `shasum -c` 复核，源文件字节与 mtime 均回到 21:04:58 原值，不构成第二写者。
- 本轮只在最后新建本报告；未改任何源码、测试、台账或 skill 脚本。探针只写 /tmp。写盘并复跑 verify s5 后，424 个 sha256 仍相同。

## 二、round-10 两项逐条处置

### A 已修（接口面与实现一致）

- `changes/02-inplace-render/proposal.md:7` 现写 `InPlaceLayer({ t, units, blocks, complex?, scale })`，并写“`complex` 页按未译处理”。
- 实现 `src/client/reading/InPlaceLayer.tsx:53-64` 的 `InPlaceLayerProps` 正是 `t`、`units`、`blocks`、`complex?`、`scale`；`:72` 解构同名（顺序不同不构成接口面差异）。渲染确实依赖 `t`（标记文案 `:83-86`）与 `scale`（块/行/字号缩放 `:107-144`），也依赖 `complex`（`:85`）。
- 全树 grep `pageNumber, units` 只剩 round-8/9/10 报告与 `ORCHESTRATION.md:52` 的历史引述，当前态文档无旧接口面。

### B 已修（闸门为页级一次判定，且无 unit 级复杂分支）

- `src/client/pdf/page-blocks.ts:336-346`：`placeItems` 之后先对**全页** `placed` 求 `totalChars` 与 `monospaceChars`，`hasColumns(placed)` 或等宽字符占比 ≥ `CODE_SHARE`（`:65` 为 0.35）即 `return { blocks, layout: 'complex' }`；此时 `blocks` 是 `:338` 刚建的空 Map，未处理任何 unit。
- `:347-377` 的逐 unit 循环只剩边距带过滤、行分组、分带、行槽与并集，**没有** `complex` 判定或 `continue` 分支；`layout` 只在 `:378` 以 `'prose'` 返回。页级契约（`changes/01-block-geometry/specs/block-geometry/spec.md:7`、`specs/orchestration/spec.md:44`、`changes/02-inplace-render/design.md:7`、顶层 `design.md:54`）与实现主语一致：页被判复杂时整页无块。
- `src/client/pdf/PdfPages.tsx:277` 把 `result.blocks`（空）与 `complex={result.layout === 'complex'}` 交给层；`src/client/reading/InPlaceLayer.tsx:81-86` 对无块的 ready 段在 `complex` 页取 `translation.complexMark`，在 prose 页取 `pendingMark`——混合页不再出现“正文段被标版式复杂而整页只灌一半”。
- 混合页用例在 `tests/inplace-geometry.spec.ts:157-176`：同页 prose unit（0–15）+ code unit（16–52），断言 `layout === 'complex'` 且 `blocks.size === 0`。其咬合性用 /tmp 探针实测：同一输入在现行页级实现为 `complex/0`，把闸门还原为逐 unit（round-10 描述的旧实现）为 `complex/1`；同时 `tests/inplace-geometry.spec.ts:122-137` 纯代码页仍 `complex/0`、`:139-155` 两栏仍 `complex`、`:178-187` 单栏正文仍 `prose/1`，含行内代码的正文（run 占 40%、字符占约 4%）两种实现都为 `prose/1`（500 页形态不回归）。
- C11 变异按页级闸门重生成：`acceptance/mutations/C11.diff:7-9` 把 `:344` 的页级 `if (hasColumns(placed) || ...)` 改为 `if (false && (...))`。claims f 的 C11 行实跑为“变异击杀 (failed=2)”；本轮手工重放得到 AssertionError（非崩溃），失败在 `tests/reading-view.client.spec.tsx:1615` 的 `[data-bq-inplace-patch]` 期望 null，DOM 载荷（宽 79.99999999999999px、高 1.2000000000000028px）与 `acceptance/red/C11.log:96-118` 逐项相同。
- 红日志确为修复后重录：`C11.log` mtime 21:04:58、`C11.diff` 21:04:57，晚于 `changes/02-inplace-render/proposal.md` 与混合页用例的 21:04:46、round-10 报告 21:04:14；重放（21:09:44）产出同断言同载荷，可排除旧日志沿用。

### M'' round-10 台账行核对（`ORCHESTRATION.md:52`）

- “A：02 proposal 的接口面未随实现改 → 改为 `{t, units, blocks, complex?, scale}`”：与 `proposal.md:7`、`InPlaceLayer.tsx:53-64` 一致。
- “B：…闸门改为页级一次判定：先对全页 runs 判定多栏/等宽字符占比，命中即整页返回空块（`layout:'complex'`），正文段也保留原文”：与 `page-blocks.ts:342-346`、`PdfPages.tsx:277`、`InPlaceLayer.tsx:81-86` 一致。
- “补混合页用例（prose+code 两 unit → complex 且 blocks=0）”：与 `tests/inplace-geometry.spec.ts:157-176` 一致。
- “C11 变异按页级判定重生成，红日志重录，断言击杀”：与 `C11.diff`、`C11.log` 及重放一致。
- “全量 774 绿、claims f 72 PASS、typecheck 0”：本轮逐一实跑相同（774、72、exit 0）。

## 三、无回归复验

1. C1 身份：`tests/reading-view.client.spec.tsx:1332-1370` 以逐节点 `toBe` 保页卡身份与顺序，`:1372-1402` 三向往返仍同一批节点；claims C1 绿且变异击杀 (failed=2)。
2. C2 覆盖样式：`tests/inplace-render.client.spec.tsx:37-68` 断言逐行补丁、纸色规则 `background: var(--bq-pdf-paper)`（`styles.interaction.ts:1178-1181`）与 `bq-inplace-layer` none（`:1164-1171`）/ `bq-inplace-line` auto（`:1193-1199`）；claims C2 击杀。
3. C5/C8 标记：`tests/inplace-render.client.spec.tsx:129-190` 四态标记、无框 ready 取 `pendingMark`、页角按 12px 堆叠；`:178-188` 复杂页取 `complexMark`；`tests/reading-view.client.spec.tsx:1621-1645` 无文字层退化取 `pendingMark`；claims C5/C8 击杀。
4. C7 槽位与地板：`tests/inplace-render.client.spec.tsx:70-99` 断言行槽分配、`FIT_FLOOR`（`src/client/reading/inplace-fit.ts:16`）与“放不下”；`:101-128` 断言行槽框与行字号渲染；claims C7 击杀。
5. 几何缓存/旋转：`tests/inplace-pages.client.spec.tsx:98-108` 断言修订重渲染仍只读一次（`document.reads === 1`），`:110-120` 旋转 90 度按无几何退化；实现 `src/client/pdf/PdfPages.tsx:179-195`。
6. 引用投影/选区 pointer-events：`tests/reading-view.client.spec.tsx:1570-1597` 断言被覆盖词离开 `body.textContent`、补丁与标记不入投影；`src/client/reading/inplace-projection.ts` 的 `uncoveredText` 在空 covered 时原样返回整页文本；层 none / 行 auto 规则仍在。
7. C11 复杂页标记：`tests/reading-view.client.spec.tsx:1599-1619` 断言无补丁、`data-bq-mark` 为 `translation.complexMark`、原文完整；claims C11 绿且击杀；本轮定向运行绿（1 passed）。
8. pour 换槽字宽修复：`src/client/reading/inplace-fit.ts:110-122` 换槽后按新槽字号重算 `size`/`charWidth` 并做空槽首字判断；`tests/inplace-render.client.spec.tsx:90-98` 期望 35.5 / 8.875；全量绿。
9. 正文/复杂页分类：仓内代码页、两栏、混合、单栏四态（`tests/inplace-geometry.spec.ts:122-187`）全绿；/tmp 探针补证行内代码正文不误伤、混合页整页为空块；120/733/500 真机取样本轮未重跑（见未查面），分类判据本身与 round-10 探针 A/C/D 的结论一致。

## 四、观察（不立 frontier）

- `tests/reading-view.client.spec.tsx:1614` 的 `pageOne.querySelector('[data-bq-inplace-line]')` 选的是**属性**选择器，而 `src/client/reading/InPlaceLayer.tsx:136` 的行槽只有 `class="bq-inplace-line"`、无 `data-bq-inplace-line` 属性（全树 grep 仅此一处使用该属性选择器）。该断言因此恒为 null、永不会失败；C11 的变异击杀完全由 `:1615` 的补丁断言承担（本轮重放证实）。当前渲染器里“有行必有补丁”，契约的可见面仍由补丁、标记与原文三条断言覆盖，故不阻断；建议后续把该选择器改为 `.bq-inplace-line`，使“无译文行”的意图真正可失败。
- `ORCHESTRATION.md:48` 仍留“等宽 run 占比 ≥15%”的旧阈值，`ORCHESTRATION.md:17/34/43` 等历史行亦为旧模型；按时间顺序可辨、`ORCHESTRATION.md:50/52` 已修正，属历史证据而非当前契约（round-10 已记同类观察，非本轮新引入）。
- `ORCHESTRATION.md:39` 的“末次复核随 round-9”措辞未随 round-10 的 C11 重录更新，但同格的 72 PASS 与该行 `:52` 的 round-10 读数一致，不构成假数字。
- 空串译文的旧观察未变：`src/client/reading/inplace-fit.ts:57-64` 对空串返回 `fits=true` 且槽全空（`paragraphsOf` 过滤空段），配合 `placedUnit` 会画出无行、无文字的补丁；`src/lineage/translation.ts:277-281` 仍接受空串。round-8 N1，非本轮新引入。
- `MIN_SLOT_EM`（`src/client/pdf/page-blocks.ts:109,372`）仍会丢弃窄于 0.85em 的行，与 `changes/01-block-geometry/design.md:4` 的“逐行保存”字面不完全一致；该行原像素保留，round-9/10 既有观察。

## 五、未查面

- 未运行 Desktop 真机：5.2 的 286/287 目判与 5.3 的 120/500/733 取样未重跑；真机截图在仓外 `/tmp/bq-w5-probe/`，本轮未再核对像素。
- 无用户“ok”原话，只有 `ORCHESTRATION.md:54` 的引述；5.2 勾选依据是台账，不是仓内产物。
- 实现文件全部未跟踪，无法给出相对 git 基线的 diff；本报告的“无回归”以现行树全文、门禁读数与探针为准，不含历史提交级归因。
- 本轮未验证真机上的多栏/表格逐页判定与复杂页标记的实际视觉效果，只验证了几何函数与 DOM 断言面。
