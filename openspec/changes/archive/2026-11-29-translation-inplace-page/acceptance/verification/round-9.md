# round-9
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page 全树（proposal/design/tasks/ORCHESTRATION、specs/orchestration、5 域四件套与 specs、acceptance/claims.tsv、red/C1–C11.log、mutations/C1–C11.diff、verification/round-1..8）；src/client/pdf/{page-blocks.ts,PdfPages.tsx}、src/client/reading/{inplace-fit.ts,InPlaceLayer.tsx}、src/client/styles.interaction.ts、src/client/locales.interaction.ts、src/lineage/translation.ts；tests/inplace-geometry.spec.ts、tests/inplace-render.client.spec.tsx、tests/reading-view.client.spec.tsx；仓外样书 /Users/pengweiye/Documents/data/Agentic AI漫游者指南.24937（只读，pdfjs-dist 6.3.289 直读页 120/500/733/60/287）与 /tmp/bq-w5-probe/sample-{120,500,733,287}-translation.png（只读看像素）。
inputs: round-8 报告（5 项）；本轮实施者转述的 5 项修复与新增项；六份 spec/design 与 5 域 tasks；claims.tsv 与 11 份变异/红日志；工作树两次全量门禁读数（前后 mtime/哈希对照）；npx vitest run、npm run typecheck、validate.sh 全部子命令实跑；仓外样书的实页闸门探针；真机四张取样截图。
not-given: 未运行桌面应用（按指令）；未执行 5.3 真机步骤，页卡身份与行/补丁计数无仓内复现；真机截图在仓外 /tmp，仓内只有文字转述；无用户 ◉ 原话，只有台账引述；实现文件全部未跟踪，无 git 基线可 diff；未提供实施者完整改动清单（只有本轮 5 项与新项的转述）。
commands:
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0（37 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（72 PASS / 0 FAIL；C1–C11 共 11 个变异全部击杀，每条 failed=2）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0（写本报告前 49 PASS / 0 FAIL，round-1..8 结构全过；写入后复跑 55 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0（7 项正反例全过）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review openspec/changes/translation-inplace-page → exit 0（92 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/01-block-geometry → exit 0（14 PASS）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/02-inplace-render → exit 0（14 PASS）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/03-layer-switch → exit 0（14 PASS）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/04-quotes-selection → exit 0（14 PASS）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/05-acceptance → exit 0（14 PASS）
- npx vitest run → exit 0（103 文件 / 773 测试全绿）
- npm run typecheck → exit 0（tsconfig.host + tsconfig.client）
- find src -name '*.orig' -o -name '*.rej' → exit 0（无输出）
- ./node_modules/.bin/esbuild /tmp/r9-gate-probe.ts --bundle --platform=node --format=esm --outfile=/tmp/r9-gate-probe.bundle.mjs → exit 0
- /opt/homebrew/bin/node /tmp/r9-gate-probe.bundle.mjs → exit 0（120/733 complex、blocks=0；500/60/287 prose、blocks=1）
- /opt/homebrew/bin/node /tmp/r9-fit-old.mjs（删去 inplace-fit.ts:119 换槽重算的对照探针）→ exit 0（fits=false，两槽皆空）
frontier:
- F1 round-8 第 4 项未过：01 域与相邻当前态文档仍按旧导出面，且 01 design 无版式闸门句（changes/01-block-geometry/design.md:5-6、specs/block-geometry/spec.md:7,12、proposal.md:7、tasks.md:4、changes/02-inplace-render/proposal.md:7、design.md:7）。
- F2 02 design 的闸门判据与代码相反：changes/02-inplace-render/design.md:7 写“等宽字体 run ≥15%”，代码按字符占比 ≥35%（page-blocks.ts:65,355-357）；列判据的括号也未写“同行内水平不相交”（page-blocks.ts:193-205）。
- F3 复杂版式页的标记位置书面契约与代码相反：design.md:46 与 specs/orchestration/spec.md:49 写“段首标”，复杂页 blocks 为空，标记按序堆叠在页角（InPlaceLayer.tsx:95-98；states 用例 :156 断言的也是页角）。
- F4 ORCHESTRATION 的 pointer-events 行与代码相反且无勘误：ORCHESTRATION.md:44 写“.bq-inplace-text 置 auto”，代码为 text none、line auto（styles.interaction.ts:1183-1198；tests/inplace-render.client.spec.tsx:65-66）。
- F5 inplace-fit 入参契约句仍假：src/client/reading/inplace-fit.ts:52 写“a newline starts a new line box”，paragraphsOf 合并单换行（:79-89；tests/inplace-render.client.spec.tsx:76-81）。
- F6 转述与树不符：05-acceptance/tasks.md:4 的 5.2、:5 的 5.3 均为 [ ]（转述称 5.2 已勾选），ORCHESTRATION.md:49 的 5.3 行写“完成”；ORCHESTRATION.md:39/:40 仍记 10 行 / 66 PASS 与 763 测试（现 11 行 / 72 PASS、773 测试）。
verdict: 不放行

## 一、冻结证据（round-8 第 1 项）

- 20:48:24 起对所有非 node_modules/.git 文件取 599 条 mtime；末次写为 20:47:54（`src/client/pdf/page-blocks.ts`、`acceptance/red/C11.log`）。20:50:54 再取一次，`diff` 为空（无一文件 mtime 变动）。
- 20:49:44 对 src、tests、openspec 共 433 个文件取 sha256；全部命令跑完后重取，`diff` 为空。`claims f` 的 11 次变异应用与还原为字节相同（claims.py 用 copy2 还原，哈希与 mtime 均复原），不是第二个写者。
- 全程无 `.orig/.rej`；`git status --porcelain` 条目数 116 与开始时相同。
- 结论：本轮命令窗口 20:48:24–20:50:54 内工作树静止，round-8 的并发写者未复现；本报告读数可归属当前树（唯一例外是我按授权在最后新建本文件）。

## 二、round-8 五项逐条处置

1. 已核（冻结）。见第一节。
2. 已核（C11 契约面）：`specs/orchestration/spec.md:42-49` 的 Requirement 版式闸门带 [C11]；`claims.tsv:12` 的 C11 行 test/命令与 02 叶 2.4 一致；`mutations/C11.diff:8` 关闭闸门；`red/C11.log:96-118` 为断言失败（`expected … to be null`，命中 `[data-bq-inplace-patch]`），非崩溃。闭表 `ORCHESTRATION.md:70` 有 C11 行，`:64` 的 C5 行为五态；`design.md:46` 有 D6 行；02 design:7 有闸门段。`claims f` exit 0、C11 击杀（failed=2）。但闸门的书面判据与标记位置仍错（F2、F3）。
3. 已核（pour 换槽重算）：`inplace-fit.ts:119-121` 在换槽后按新槽字号重算 `charWidth` 并做空槽首字判断；`tests/inplace-render.client.spec.tsx:92-98` 的“carried into a smaller box”用例期望 35.5 / 8.875，`fit` 用例在 claims f 与全量中皆绿。对照探针删去 :119 后同输入得 `fits=false`（两槽皆空），证明该用例咬住此修复。
4. 未过：01 design 的第 6 行仍写行高=带内基线差中位数 / 1.2×字号；01 spec、01 proposal、01 tasks、02 proposal、顶层 D2 仍是旧接口面；01 design 无闸门句；02 design 的判据与代码相反；ORCHESTRATION:44 的 pointer-events 与代码相反；inplace-fit:52 的入参句仍假。见 F1–F5。
5. 已核（C8 变异现行形状）：`mutations/C8.diff:7-9` 用现行 `PlacedUnit` 形状返回猜测块（`block:{rect,lines:[]}` + `layout:{slots:[],fits:true}`），`red/C8.log:19-34` 为 `states` 的标记列表深比较失败，不再是 TypeError；`claims f` 击杀。

## 三、新项

- 闸门细化与代码一致：代码页按**字符**占比 ≥35%（`page-blocks.ts:65,355-357`）；多栏按同一基线的两左缘簇且水平不相交（`:193-205`）。我用仓外样书直读五页（整页一个 unit 的探针，pdfjs 6.3.289）：120 = complex（等宽字符 63.2%，1821 字符）、733 = complex（等宽 0，列判据）、500 = prose（等宽 7.3%，2415 字符）、60 = prose、287 = prose。与 5.3 记录的四页判定一致，说明“run 级会误伤 500 页、字符级不会”的修正确有实据。
- 5.3 真机记录：四张截图在 `/tmp/bq-w5-probe`（20:41–20:46），120/733 的截图可见整页原文与左上“未译（版式复杂）”标记，500/287 可见中文逐行落在原页；台账 `ORCHESTRATION.md:49` 明写 S1–S10 未在槽位模型后重跑、面板重挂导致 500 首测 false 与后三页 cardMissing 的同因，属如实披露，不构成夸大。但 5.2/5.3 复选框仍未勾选、claims-f 计数行未更新（F6）。
- 5.2 的用户“ok”只见于台账 `ORCHESTRATION.md:53`，树内任务未勾；若转述的“ticked”指复选框，则未落盘。

## 四、frontier 明细

### F1（round-8 第 4 项未过：旧导出面与闸门缺句）

- `changes/01-block-geometry/design.md:6`：“行高取所有带内相邻基线差的中位数；整段没有任何带内基线差时取 1.2×字号”。现 `page-blocks.ts` 无 `lineHeight`/`gaps`/1.2×：分带在 :263-275（3×字号），行框由字体度量在 :226-249 求出，相邻行只在 :286-300 按 0.6×字号中线相接，`median`（:303-306）只用于 :373 的零字号回退；同文件 :5 自己已写“不再导出块级字高/行高”。
- `changes/01-block-geometry/specs/block-geometry/spec.md:7,12` 仍要求导出“字号与行高”；`changes/01-block-geometry/proposal.md:7` 仍写 `{ rect, rects?: Rect[], fontSize, lineHeight }` 的 `pageBlocks` 接口；`changes/01-block-geometry/tasks.md:4` 仍写“字号/行高”；`changes/02-inplace-render/proposal.md:7` 仍写 `InPlaceLayer({ pageNumber, units, blocks })`，实为 `{ t, units, blocks, complex?, scale }`（`InPlaceLayer.tsx:53-64`）；顶层 `design.md:7`（D2）仍写“含字号/行高”。
- `changes/01-block-geometry/design.md` 全篇无“版式闸门”，而闸门（`COLUMN_*`/`CODE_SHARE`/`hasColumns`/`pageBlocksResult`）就在该域 `page-blocks.ts:55-65,172-207,308-380`。转述的“01 design 记录了 layout gate”未在树内。

### F2（02 design 闸门判据陈旧）

`changes/02-inplace-render/design.md:7` 写“代码页（等宽字体 run ≥15%）”；代码是字符占比 ≥35%（`page-blocks.ts:65,355-357`），`ORCHESTRATION.md:50` 自己记“由 run ≥15% 改为字符 ≥35%”。同一行的“同行项分属两个左缘簇且基线交错”也未写代码的实质条件（同一基线的两簇须水平不相交，`:193-205`；台账 :50 写对了）。

### F3（复杂页标记位置的书面契约与代码相反）

`design.md:46` 的 D6 行与 `specs/orchestration/spec.md:49` 的场景都写“段首标/段首标记”。复杂页 `blocks` 为空（`page-blocks.ts:357` 在加块前 `continue`），`InPlaceLayer.tsx:95-98` 对 `block === undefined` 的单元用 `top: index * 12` 在页角堆叠，`states` 用例 :156 断言的也是 `0/12/36px` 页角序列；120 截图只见左上角一枚标记。该位置既非任何“段首”，也无位置断言把契约与代码对齐。

### F4（ORCHESTRATION pointer-events 行陈旧，round-8 F4 已点名）

`ORCHESTRATION.md:44` 写“`.bq-inplace-text` 置 `auto`”。现行 `styles.interaction.ts:1183-1187` 的 `.bq-inplace-text` 是 `pointer-events: none`，`:1193-1198` 的 `.bq-inplace-line` 才是 `auto`；`tests/inplace-render.client.spec.tsx:65-66` 断言的也是 line。该历史行没有勘误。

### F5（inplace-fit 入参契约句仍假，round-8 F2 缺口三）

`src/client/reading/inplace-fit.ts:52` 写“a newline starts a new line box”。`paragraphsOf`（:79-89）把单换行合并、只有两个以上换行才分段；`tests/inplace-render.client.spec.tsx:76-81` 按合并断言（`第一\n第二段` 落在同一槽）。模块头 :4-8 的“one translated line per box”只对放置结果成立，不能支撑入参“单换行即新行框”。

### F6（转述与树不符：勾选与计数）

`changes/05-acceptance/tasks.md:4` 的 5.2 与 :5 的 5.3 均为 `- [ ]`；转述称 5.2 已按用户“ok”勾选。`ORCHESTRATION.md:49` 的 5.3 行标题写“完成（4 页 + 闸门复验）”，正文如实写 S1–S10 未重跑；叶 5.3 仍开。`ORCHESTRATION.md:39` 仍记“10 行…66 PASS”、`:40` 仍记“763 测试”，现行是 11 行 / 72 PASS、773 测试，没有行更新该读数。

## 五、已核实（不立 frontier）

1. C11 变异以断言击杀：`red/C11.log:96-118` 的失败是 `expected <span …> to be null`（`tests/reading-view.client.spec.tsx:1615`），无策略性崩溃；`claims f` 的 C11 条目 `failed=2`。
2. C8 变异与红日志见第二节 5；C2/C7 等其余九条在本轮 `claims f` 全部击杀。
3. C5 的五态：`states` 用例覆盖 missing / failed / blocked / unplaced / complex 五次渲染（`tests/inplace-render.client.spec.tsx:128-175`），闭表 `:64` 与之一致。
4. 顶层 design 的术语“一致”（:54）已按逐行槽位与复杂页保留原文改写；D6 有版式闸门行（:46，位置措辞见 F3）；ORCHESTRATION 的 ⑩ 勘误（:30）与 W0/01 勘误（:33）均在档。
5. 01 design 已落的部分与代码一致：逐行 `fontSize = max(run em)`（:4；`page-blocks.ts:240`）、不再导出块级字高/行高（:5）、字体度量行框与中线相接（:4；`:226-249,286-300`）、页边距带 5%/7%（:6；`:97-98,346-348`）、按 document/page 缓存与旋转退化（:7；`PdfPages.tsx:179-230,195`）。
6. 闸门代码与取样判定：见第三节的仓外五页探针；120/733 与 500/60/287 的判定和台账、截图一致。
7. 门禁：claims s5 37 PASS、claims f 72 PASS（11 变异全击杀）、verify s5 49 PASS、selftest 7 项、review 92 PASS、五域 sub 各 14 PASS、vitest 103 文件 / 773 测试、typecheck 0、src 无 `.orig/.rej`。

## 六、观察（不立 frontier）

- ORCHESTRATION 的历史行仍带旧模型/旧计数且无勘误标记：`:34` 的“允许 lineHeight−fontSize”（单框模型）、`:43` 的“1.2em 行高”、`:48` 的“15% run”（被 :50 修正但 :48 未加勘误）、`:39`/`:40` 的 66 PASS/763 测试。若按时间顺序读可辨，但单行摘读会误当现状。
- `specs/orchestration/spec.md:49` 与 `design.md:46` 的“段首”见 F3；`proposal.md:11` 的“段首标”对无框单元同样不成立（02 design:6 已写“无几何段落的标记按序堆叠在页角”）。
- 细化的判据没有仓内回归：C11 的 `complex page` 用整页等宽夹具，`layout: two columns` 夹具未触到“水平不相交”守卫，也没有“含行内代码的正文页仍为 prose”的 jsdom 用例；本轮只能用仓外探针补证。
- round-8 的观察 N1 未变：`src/lineage/translation.ts:277-278` 仍接受空串译文，`layoutInSlots` 对空串返回 `fits=true` 且全槽空，`placedUnit` 因而会画补丁、无行、无标记；N2（`MIN_SLOT_EM`，`page-blocks.ts:372`）亦未变。两者不是本轮新引入。

本轮未改任何源码、测试、台账或 skill 脚本；仓内只新建本报告。探针脚本与打包产物只写在 /tmp（pdfjs 直读样书、esbuild 打包、对照删除 :119 的副本），对仓库、样书与 /tmp 截图均为只读；未在仓库产生 `.orig/.rej`。收尾复核：除本报告的 mtime 与哈希新增外，599 条 mtime 与 433 个源/测试/台账文件哈希与开跑前逐一相同。
