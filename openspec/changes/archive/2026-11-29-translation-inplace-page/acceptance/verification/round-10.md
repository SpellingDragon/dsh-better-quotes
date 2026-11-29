# round-10
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page 全树（proposal/design/tasks/ORCHESTRATION、specs/orchestration、5 域四件套与 specs、acceptance/claims.tsv、red/C1–C11.log、mutations/C1–C11.diff、verification/round-1..9）；src/client/pdf/{page-blocks.ts,PdfPages.tsx}、src/client/reading/{inplace-fit.ts,InPlaceLayer.tsx}、src/client/styles.interaction.ts、src/lineage/translation.ts；tests/{inplace-geometry.spec.ts,inplace-render.client.spec.tsx,reading-view.client.spec.tsx}；skill 的 claims.py/verify.py/validate.sh；/tmp 合成探针（page-blocks 分类 A–E、inplace-fit 删行对照、空串译文）。
inputs: round-9 报告的 6 项与实施者 round-10 的 6 项修复转述；现行树全文；本轮门禁全部实跑读数；/tmp 合成输入探针（不依赖仓外样书）。
not-given: 未运行 Desktop 应用；5.3 真机步骤未执行；真机截图在仓外 /tmp，仓内只有文字转述；无用户“ok”原话，只有台账引述；实现文件全部未跟踪，无 git 基线可 diff；实施者完整改动清单未提供（只有 6 项转述）。
commands:
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0（37 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（72 PASS / 0 FAIL；C1–C11 共 11 个变异全击杀，每条 failed=2）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0（写本报告前 55 PASS / 0 FAIL；写入后复跑 61 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0（7 项正反例全过）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review openspec/changes/translation-inplace-page → exit 0（92 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/01-block-geometry → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/02-inplace-render → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/03-layer-switch → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/04-quotes-selection → exit 0（14 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/05-acceptance → exit 0（14 PASS / 0 FAIL）
- npx vitest run → exit 0（103 文件 / 773 测试全绿）
- npm run typecheck → exit 0（tsconfig.host + tsconfig.client）
- find src -name '*.orig' -o -name '*.rej' → exit 0（无输出）
- ./node_modules/.bin/esbuild /tmp/r10-pages-probe.ts --bundle --platform=node --format=esm --outfile=/tmp/r10-pages-probe.mjs → exit 0
- node /tmp/r10-pages-probe.mjs → exit 0（A prose/1 块；B complex/0；C complex；D complex；E complex/1 块）
- ./node_modules/.bin/esbuild /tmp/r10-fit-probe.ts --bundle --platform=node --format=esm --outfile=/tmp/r10-fit-probe.mjs → exit 0
- node /tmp/r10-fit-probe.mjs → exit 0（现行 fits=true 35.5/8.875；删去换槽重算行 fits=false，两槽皆空）
- ./node_modules/.bin/esbuild /tmp/r10-empty-probe.ts --bundle --platform=node --format=esm --outfile=/tmp/r10-empty-probe.mjs → exit 0
- node /tmp/r10-empty-probe.mjs → exit 0（空串译 text 得 fits=true、两槽全空）
frontier:
- A F1 未全修：changes/02-inplace-render/proposal.md:7 仍写旧接口面 `InPlaceLayer({ pageNumber, units, blocks })`；实际 props 为 `{t, units, blocks, complex?, scale}`（InPlaceLayer.tsx:53-64）。该文件 mtime 17:05:31，未进本轮修复窗口；转述称“02 proposal 已描述接口面”不实。
- B 版式闸门的页级契约与 unit 级实现不符：01 spec:7 写“复杂版式页 MUST 不出块（[C11]）”、orchestration spec:44 写“非单栏正文的页面…MUST NOT 灌排译文”、02 design:7 写“此类页不出块”、顶层 design.md:54 写“复杂版式页整页保留原文”；而 page-blocks.ts:341-357 逐 unit 判定，`complex` 只是“任一 unit 被拒”的页标志且不清空已生成块（探针 E：同页 prose unit + code unit → layout='complex'、blocks=1），PdfPages.tsx:277 同时把该块与 `complex=true` 交给 InPlaceLayer 绘制；混合页会部分灌排，且该页 ready-无几何的正文段被标“版式复杂”（InPlaceLayer.tsx:82-97）。无测试、无 claims 行覆盖混合页。
verdict: 不放行

## 一、冻结证据

- 20:58:43 取基线：除 node_modules/.git 外 600 个文件 mtime，src/tests/openspec 434 个文件 sha256，`git status --porcelain` 116 条。基线前最后一次写为 20:57:34（`ORCHESTRATION.md`、`changes/05-acceptance/tasks.md`），起跑时树已静止。
- 21:00:07 全部命令（含 claims f 的 11 次变异应用与还原）跑完复取：mtime `diff` 为空、sha256 `diff` 为空、`git status --porcelain` 仍 116 条；`find src` 与 `find src tests` 对 `.orig/.rej` 均零命中。claims f 前后的源/测试/台账文件字节与 mtime 逐一相同，不构成第二写者。
- 本轮只在最后新建本报告；未改任何源码、测试、台账或 skill 脚本。探针只写 /tmp。写盘并复跑 verify s5 后再取一次：mtime 与 sha256 的差异仅为本报告自身一行，`git status --porcelain` 仍 116 条。

## 二、round-9 六项逐条处置

### F1 部分修（立 frontier A）

已改且与代码一致：

- `changes/01-block-geometry/design.md:4` 已写 `UnitLine = {rect, fontSize}`、行字号取该行各 run 字号最大值；`:5` 写“不再导出块级字高/行高”；`:7` 有版式闸门句（多栏/表格“两左缘簇在同行内水平不相交”+“等宽字符占比 ≥35%”+`pageBlocksResult` 三态+`pageBlocks` 旧签名）。round-9 点名的“行高=带内基线差中位数 / 1.2×字号”已不在文内（全树 grep 只剩 `:5` 的否定句与历史台账行）。
- `changes/01-block-geometry/proposal.md:7` 接口面已为 `pageBlocks(input): Map` 的 `{rect, lines:{rect, fontSize}[]}`，并单列 `pageBlocksResult` 的 layout。
- `changes/01-block-geometry/specs/block-geometry/spec.md:7` 已改“逐行行框与行字号”并带 [C11]；`:12` scenario 同。
- `changes/01-block-geometry/tasks.md:4`（1.2）已写“逐行行框（含跨行多矩形与行字号）”。
- 顶层 `design.md:7`（D2 的 01 行）已写“逐行行框与行字号导出、版式闸门、按页缓存”。

未改：

- `changes/02-inplace-render/proposal.md:7` 仍写 `InPlaceLayer({ pageNumber, units, blocks })`；实为 `{t, units, blocks, complex?, scale}`（`InPlaceLayer.tsx:53-64`）。该文件 mtime 17:05:31，是六项修复中唯一未被本轮窗口触碰的被点名文件。

### F2 已改（判据与常量/逻辑一致；主语问题见 frontier B）

- `changes/02-inplace-render/design.md:7` 已写“等宽字体的**字符**占比 ≥35%”与“同行项分属两个左缘簇、且在同行内水平不相交”。
- `page-blocks.ts:65` `CODE_SHARE = 0.35`；`:355-357` 以 `lastChar-firstChar` 字符数求占比；`:179-207` 的 `hasColumns` 以同基线伙伴（`:200`）与 `item.right <= partner.left - COLUMN_CLUSTER_TOLERANCE`（`:201`）实现“同行内水平不相交”。
- 探针 A（含行内代码的正文段：run 占比 40%、字符占比 4.1%）得 prose/1 块，证明 run 级旧判据确会误伤、字符级不会——与台账 `ORCHESTRATION.md:50` 的修因一致。

### F3 已改

- `design.md:46` 写“页角按序标‘未译（版式复杂）’”；`specs/orchestration/spec.md:49` 写“页角标记说出版式复杂”。
- `InPlaceLayer.tsx:95-98` 对 `block === undefined` 的单元用 `top: index * WAITING_MARK_STEP` 堆叠；`styles.interaction.ts:1200-1204` 的 `.bq-inplace-waiting{top:0;left:0}`；`tests/inplace-render.client.spec.tsx:156` 断言 0/12/36。复杂页 blocks 为空（`page-blocks.ts:357` 在加块前 `continue`），故标记按 unit 序堆在页角，文字契约与代码一致。

### F4 已改

- `ORCHESTRATION.md:44` 现写 `.bq-inplace-layer` none、行槽 `.bq-inplace-line` auto、`.bq-inplace-text` 仍 none。
- `styles.interaction.ts:1170`（layer none）、`:1188`（text none）、`:1197`（line auto）；`tests/inplace-render.client.spec.tsx:65-66` 断言的正是 layer none / line auto。

### F5 已改

- `src/client/reading/inplace-fit.ts:52-53` 现写“a blank line starts a new line box, while a single newline (the engine mirroring the original's line breaks) is joined”。
- `paragraphsOf`（`:80-90`）按 `\n{2,}` 分段、单换行合并（拉丁词间补空格、CJK 不补）；`tests/inplace-render.client.spec.tsx:76-81` 按合并/分段分别断言。

### F6 已改（数字重测一致）

- `changes/05-acceptance/tasks.md:4` 为 `[x] 5.2`（验证列记“用户目判‘ok’”）；`:5` 的 5.3 仍为 `[ ]`。
- `ORCHESTRATION.md:49` “5.3 全书取样 | 取样完成；S1–S10 未重跑（叶保持开）”，同格如实记 500 首测 false 与 cardMissing 同因。5.3 确为诚实开项。
- `ORCHESTRATION.md:39` “72 PASS…11 行全 green…11 个变异补丁均击杀”；`:40` “103 文件 / 773 测试”。本轮实跑逐一相同（claims f 72 PASS、11 击杀；vitest 103/773；typecheck 0）。
- 用户“ok”只在 `ORCHESTRATION.md:53` 的引述中，截图在仓外；5.2 的勾选依据是台账，不是仓内产物。

## 三、功能面复验（round-9 已验四项，无回归）

1. C11 契约面：`specs/orchestration/spec.md:42-49` 的 Requirement 带 [C11]；`claims.tsv:12`；`mutations/C11.diff:8` 关闭闸门；`red/C11.log:96-118` 为 `to be null` 断言失败（`tests/reading-view.client.spec.tsx:1615` 命中 `[data-bq-inplace-patch]`），非崩溃；claims f 的 C11 `failed=2`。探针 B（纯代码页）→ complex/0 块；仓内 `tests/inplace-geometry.spec.ts:122-137` 同断言。
2. C8 行为击杀：`mutations/C8.diff:7-9` 以现行 `PlacedUnit` 形状（`block:{rect,lines:[]}` + `layout:{slots:[],fits:true}`）返回猜测块；`red/C8.log:19-34` 为 states 的标记列表深比较缺 `page-1-block-4`，非 TypeError；claims f 击杀。
3. pour 换槽重算：`inplace-fit.ts:117-122` 换槽后按新槽字号重算 `charWidth` 并做空槽首字判断；`tests/inplace-render.client.spec.tsx:92-98` 期望 35.5 / 8.875。仓外副本删去 `:119` 重算行，同输入 `fits=false`（两槽皆空），证该断言咬住此修复。
4. 正文/复杂页分类：探针 A（行内代码正文 → prose/1 块）、C（两列同一 unit → complex）、D（两簇 4 条不相交行外加一条横贯行仍判 complex——与“同行内水平不相交”的行计数一致）；仓内 `tests/inplace-geometry.spec.ts:122-166` 覆盖代码页/两列/单栏正文三态。

## 四、frontier 明细

### A（F1 未全修：旧接口面残留）

`changes/02-inplace-render/proposal.md:7`：“接口面：`InPlaceLayer({ pageNumber, units, blocks })`——在页卡内渲染覆盖与译文。”实现 `InPlaceLayer.tsx:53-64` 的 props 为 `t`、`units`、`blocks`、`complex?`、`scale`，且渲染依赖 `t` 的标记文案与 `scale` 的缩放。该行在 round-9 的 F1 中已被点名，本轮转述称已改，但文件未被触碰（mtime 17:05:31），是全树唯一仍写旧接口面的当前态文档（grep `pageNumber, units` 仅此一处）。

### B（页级闸门契约与 unit 级实现不符）

书面契约（页级）：
- `changes/01-block-geometry/specs/block-geometry/spec.md:7`：“复杂版式页 MUST 不出块（[C11]）”。
- `specs/orchestration/spec.md:44`：“非单栏正文的页面（多栏、表格、代码）MUST NOT 灌排译文：MUST 保留原文与配图，并标记为未译（[C11]）。”
- `changes/02-inplace-render/design.md:7`：“整页灌排只适用于单栏正文…此类页不出块，原文与配图保持原像素。”
- 顶层 `design.md:54`：“复杂版式页整页保留原文。”

实现（unit 级）：
- `page-blocks.ts:341-357` 对每个 unit 单独取 `body`（该 unit 覆盖的 runs），在 `:355-357` 求该 unit 的等宽字符占比与 `hasColumns(body)`，命中即 `complex = true; continue`——只跳过该 unit，其他 unit 照常生成块；`layout` 的 `complex` 是“任一 unit 被拒”的页标志（`:336-380`）。
- `PdfPages.tsx:264-277` 用 `placedUnit` 求 `covered` 并同时把 `result.blocks` 与 `complex={result.layout === 'complex'}` 交给 `InPlaceLayer`；后者对可放 unit 照常铺补丁与译文（`InPlaceLayer.tsx:72-128`）。

探针 E（合成输入）：同一页 = 一个正文段 unit + 两行代码 unit（页等宽字符占比 30/95 ≈ 31.6%，低于 35%），`pageBlocksResult` 返回 `layout='complex'` 且 `blocks.size=1`（内容为 `prose` 单元）。即：页被判 complex，却仍有块可被灌排——与 01 spec 的 MUST 直接相反；同时该页上 ready 但无几何的正文段会拿到“未译（版式复杂）”标记（`InPlaceLayer.tsx:82-97`），而非“待译”。仓内 C11 夹具是整页全等宽的纯代码页（`tests/reading-view.client.spec.tsx:149-165`、`tests/inplace-geometry.spec.ts:122-137`），不触混合页，claims 也没有对应行，故该面既无契约对齐也无断言。

处置二选一（需落盘一致）：把 01 spec / orchestration spec / 02 design / design.md:54 的页级措辞收窄为“该 unit 不出块；页标志表示本页至少一个 unit 被拒”，并补一条混合页断言；或让 `pageBlocksResult` 在 `complex` 时不返回块（整页保留），同步 `complexMark` 的归属。现状（页级 MUST + 逐 unit 实现）不可发布。

## 五、已核实（不立 frontier）

1. 全部结构门：claims s5 37 PASS、claims f 72 PASS（11 变异全击杀，failed=2 各）、verify s5 55 PASS、selftest 7 项、review 92 PASS、五域 sub 各 14 PASS；`npx vitest run` 103/773 全绿、typecheck 0、`src` 无 `.orig/.rej`。
2. claims f 前后 src/tests/openspec 434 个文件 sha256 与 mtime 逐一相同；无变异正文残留（`data-bq-patch-retired`、`{unit.text}` 的 InPlaceLayer 变体、`false && (hasColumns` 均不在树内；`TranslatedPages.tsx:80` 的 `{unit.text}` 是文本文档段落流的正常形态）。
3. F3/F4/F5 的仓内锚均在 green 的 773 中：`tests/inplace-render.client.spec.tsx:65-66,76-81,92-98,156`（cover/fit/states 用例）。
4. F6 的 5.2 勾选有台账依据（`ORCHESTRATION.md:53` 记用户“ok”），5.3 的开项与 S1–S10 未重跑在同一格如实披露；本轮未替它主张完成。
5. 冻结：见第一节；本报告是窗口内唯一新增文件。

## 六、观察（不立 frontier）

- ORCHESTRATION 历史行仍留旧模型/旧计数且未逐行勘误：`:17` 的“含字号/行高”、`:34` 的“允许 lineHeight−fontSize”、`:43` 的“1.2em 行高”、`:48` 的“15% run”（被 `:50` 修正但 `:48` 未加勘误）。按时间顺序可辨，单行摘读会误当现状。
- 顶层 `proposal.md:11` 的“未译/失败段…段首标”对无几何单元不成立（实为页角按序堆叠）；域内 `02 design:6` 的措辞是准确的。
- `01 design:7` 的列判据摘要未写实现阈值（`COLUMN_MAJOR_SHARE 0.15`、`COLUMN_MIN_LINES 3`、容差 8，`page-blocks.ts:62-64,180,191,203`）；代码页判据同样未写“按该 unit 覆盖字符”（见 frontier B）。
- `MIN_SLOT_EM`（`page-blocks.ts:109,372`）会丢弃窄于 0.85em 的行（图注、脚注号），与 `01 design:4` 的“逐行保存”字面不完全一致；该行原像素保留，属既有观察（round-9 第 N2 条），非本轮新引入。
- 空串译文的旧观察未变：`inplace-fit` 对空串返回 `fits=true` 且槽全空（本轮探针实测），配合 `placedUnit` 会画出无行、无标记的补丁；`src/lineage/translation.ts:277-281` 仍接受空串。round-8 的 N1，非本轮新引入。
