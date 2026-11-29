# round-8
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page 全树（proposal/design/tasks/ORCHESTRATION、specs/orchestration、5 域四件套与 specs、acceptance/claims.tsv、red/C1–C10.log、mutations/C1–C10.diff、verification/round-1..7 与 TEMPLATE）；src/client/pdf/{page-blocks.ts,PdfPages.tsx}、src/client/reading/{inplace-fit.ts,InPlaceLayer.tsx,inplace-projection.ts,translation-scroll.ts}、src/client/selection/{observe-translation-selection.ts,range-text.ts,text-range.ts}、src/client/styles.interaction.ts、src/client/locales.interaction.ts；tests/inplace-geometry.spec.ts、tests/inplace-render.client.spec.tsx、tests/inplace-pages.client.spec.tsx、tests/reading-view.client.spec.tsx；skill 的 claims.py/verify.py/validate.sh；仓外 /tmp/bq-w5-probe 的 slots-translation-287.png、banner-crop.png、final-original-287.png（前两者存在性 + 三者像素行带实测）；桌外译文仓 tr-14117fdb 的 index.json 与 body 目录（只读）。
inputs: round-7 报告；ORCHESTRATION 第四、五节（20:16:05 快照与 20:26:14 快照两次读取）；六份 spec/design 与 5 域 tasks；claims.tsv/red/mutations；工作树源码两次全绿快照（A=20:17、B=20:24）与之后的三次快照（C/D/E/F）；npx vitest run、npm run typecheck 实跑输出；/tmp/bq-w5-probe 截图的逐行像素测量（folio 锚点对齐）；layoutInSlots 纯函数的 Node 实跑探针；claims.py 变异应用/还原逻辑与 patch 干跑。
not-given: 未运行桌面应用（按指令）；无用户 ◉ 目判；实现文件全部未跟踪，无 git 基线可 diff，只能以 mtime/哈希/实跑取证；verify f 未跑（本轮 frontier 非空，f 门要求末轮 frontier 空且放行）；05#5.2/5.3 未由我执行；真机截图的取数面今日不可复现（见观察 N5）；20:20–20:28 期间工作树被并发改写，末次 claims f/vitest 读数不可归属（见 F1）。
commands:
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0（20:16:45，快照 A，34 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（20:17:04，快照 A，66 PASS / 0 FAIL，10 个变异全部击杀）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0（20:17:07，7 轮结构全过）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0（20:17:08，7 项正反例全过）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review openspec/changes/translation-inplace-page → exit 0（20:17:10，92 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/01-block-geometry → exit 0（20:17:10，0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/02-inplace-render → exit 0（20:17:10，0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/03-layer-switch → exit 0（20:17:10，0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/04-quotes-selection → exit 0（20:17:10，0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/05-acceptance → exit 0（20:17:10，0 FAIL）
- npx vitest run → exit 0（20:17:13，快照 A：103 文件 / 769 测试全绿）
- npm run typecheck → exit 0（20:17:20，快照 A：tsconfig.host + tsconfig.client）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0（20:23:37，快照 B，34 PASS）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（20:24:06，快照 B，66 PASS）
- npx vitest run → exit 0（20:24:09，快照 B：103 文件 / 769 测试全绿）
- npm run typecheck → exit 0（20:24:15，快照 B）
- npm run typecheck → exit 2（20:24:59，快照 C：PdfPages.tsx:223,275 两处 TS 错误，版式复杂重构半成品）
- npm run typecheck → exit 0（20:25:40，快照 D）
- npx vitest run → exit 1（20:25:55，快照 D：1 failed | 771 passed，新用例 layout: two columns 期望 complex 实得 unaligned）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 1（20:26:36，快照 E：C1 变异补丁应用失败；C6 声明 green 却红，树内已带 C10 变异正文，读数不可归属）
- npx vitest run tests/inplace-geometry.spec.ts → exit 0（20:27:31，快照 F：11 条全绿，含三条 layout 用例）
frontier:
- F1 工作树未冻结，门禁读数不可归属（阻塞项）：20:20:51–20:28:03 期间 src 与 acceptance 被并发改写并注入过变异补丁；同一批文件在我跑 claims f 的窗口内被第二个写者改动，末次 claims f/vitest 的红不能归给产物。
- F2 版式闸门（多栏/代码页整页拒绝）改写了契约面却无 spec 句与 [Cn]：02 spec 仍写“已译且可放 SHALL 覆盖”，代码对 complex 页整页不出块；claims.tsv（20:15:25）与闭合表 C5 行仍只有四态；D6 无该决策行。
- F3 layoutInSlots 换槽后不按新字号重算字宽：可把宽度为 1em 的字放进 0.9em 的槽仍报 fits，字被 overflow 裁掉，与“每个字都找到槽”的契约相反。
- F4 01 域导出契约与 design/proposal/spec/台账不符（median vs max、lineHeight/1.2× 已不存在、旧接口面、术语“一致”仍称行排布不承诺、⑩ 裁决被反转未标勘误、pointer-events 的 auto 记在旧元素）。
- F5 C8 变异陈旧且以崩溃击杀，台账称其“画猜测框”与产物不符。
verdict: 不放行

## 一、快照与并发（F1 的证据）

源代码与 acceptance 的 mtime（本机，20:28:16 采集）：

| 文件 | mtime |
|---|---|
| src/client/pdf/page-blocks.ts | 20:20:51 → 20:24:33 → 20:24:49 → 20:26:01 |
| src/client/reading/inplace-fit.ts | 20:21:14 |
| src/client/reading/InPlaceLayer.tsx | 20:13:22 → 20:24:59 → 20:26:34 |
| src/client/pdf/PdfPages.tsx | 20:25:23 |
| src/client/locales.interaction.ts | 20:24:59 |
| tests/inplace-render.client.spec.tsx | 20:21:35 → 20:25:40 |
| tests/inplace-geometry.spec.ts | 20:25:50 |
| acceptance/mutations/C1,C2,C10.diff | 20:27:59–20:28:03 |
| ORCHESTRATION.md / changes/02-inplace-render/design.md | 20:26:14 |
| acceptance/claims.tsv | 20:15:25（未随时间更新） |

- 我的 claims f 在 20:26:11–20:26:36 跑，exit 1（C1 补丁应用失败、C6 green 却红）。20:26:56、20:27:31、20:28:11 三次读到 `src/client/reading/InPlaceLayer.tsx:127` 为 `>{unit.text}</span>`，即 `acceptance/mutations/C10.diff` 的插入正文；该文件 mtime 20:26:34 落在我的窗口内，20:26:56 已无 claims/patch 进程残留。结论：同一文件被第二个写者/门禁循环改动或还原被覆盖，我的 20:26 读数不能作为产物判定（C6 的“红”正是该残留造成的补丁文本断言失败，见 `red/C10.log:95-106` 同一断言）。
- C1 的“补丁应用失败”另有独立成因：20:12 我读到的 `mutations/C1.diff` 指向旧行（`blocks !== undefined` 的 InPlaceLayer 渲染），20:28:03（mtime）它被改写成 `result !== undefined` 版；PdfPages 在 20:25:23 重写。20:26 的失败与两个版本在那一刻的错位一致（该时刻的 diff 内容未留档，只能从前后两版与 PdfPages 的 mtime 推断）。
- 快照 C（20:24:59）typecheck exit 2，报 `PdfPages.tsx:223,275`；快照 D（20:25:40）转 0。同一小时内的退出码 0/2/0/1/0 说明规格面在移动，任何单一门禁数字都不能作为完成凭据。
- 本报告只对快照 A（20:17）与 B（20:24）的全绿读数负责；其后源码已不属于 round-7 放行时审过的形态。

## 二、frontier

### F1 工作树未冻结

见上节。要求：冻结（源码、tests、claims/red/mutations、截图与两次全量门禁）后重跑；`claims f`、`vitest run`、`typecheck` 三项在同一冻结快照上连续两次全绿，且期间 `find src tests -newermt` 无输出。另注：claims.py 的还原在不正常终止（被 kill/超时）时不会执行，且其 `.orig/.rej` 清理不检测“变异正文仍在树内”，本轮已实测到该形态（`InPlaceLayer.tsx:127`）；重跑前应先确认树内无变异残留。

### F2 版式闸门改写契约面，spec 与 claims 未跟上

- 代码：`page-blocks.ts:62-65`（COLUMN_*/CODE_SHARE）、`:176-200`（hasColumns）、`:320-329`（pageBlocksResult）、`:346-347`（complex 整页拒绝）、`:362`（MIN_SLOT_EM 过滤）；`InPlaceLayer.tsx:18,71,85-92`（第五态 `translation.complexMark`）；`locales.interaction.ts:45,187`；`PdfPages.tsx:213,223,277`。
- 已补的文档：`changes/02-inplace-render/design.md:6,7`（20:26:14 新增“第五态”与“版式闸门”两条）、`ORCHESTRATION.md:48`（20:26:14 新增行）。这两处与代码一致。
- 缺口一（spec）：`changes/02-inplace-render/specs/inplace-render/spec.md:7` 仍只有“已译且可放的段落 SHALL 覆盖原文字形…”，未授权“整页不出块”。实现里一个自身可放的 unit 落在 complex 页上时不再覆盖（`page-blocks.ts:347` + `InPlaceLayer.tsx:88`），与“可放即覆盖”的现存场景直接冲突；`:17` 的“放不下”场景也不覆盖该拒绝规则。
- 缺口二（claims）：`acceptance/claims.tsv`（20:15:25）没有第五态的登记，`ORCHESTRATION.md:61` 的 C5 行仍写“四态无块无补丁”，`design.md` D6（20:13:31）无“版式复杂页整页保留”决策行。按本变更自己的判定（5.5：域 spec 的 MUST 须登记或显式降级为对 [Cn] 的引用），这是一条未登记的用户可见 MUST。
- 缺口三（叙述）：`layoutInSlots` 的 `@param text` 仍写“a newline starts a new line box”（`inplace-fit.ts:52`），而 `:79-89` 的 `paragraphsOf` 把单换行合并、只有两个以上换行才分段；`tests/inplace-render.client.spec.tsx:76-81` 已按合并断言。ORCHESTRATION:46 的“每个行框一行”只对放置成立，未写“引擎逐行作答的单换行会被重新流转”。
- 见证：几何三条新用例（`tests/inplace-geometry.spec.ts:122,139,157`）在快照 F 全绿；但 20:25:55 的同名用例曾红（期望 complex 实得 unaligned），说明该闸门在 20:26:01 的 page-blocks 改动前并无稳定证据。

### F3 `pour` 换槽后沿用旧字宽

`inplace-fit.ts:107-121`：`charWidth` 在本轮开始时按当时的 `size` 算出；换槽后 `size = current.fontSize * factor`、`used = 0`，但字符仍以旧 `charWidth` 追加，`charWidth > current.width` 的检查要到下一个字符才生效。实测（Node 直跑当前文件）：

```
lines = [{width:100,fontSize:10},{width:36,fontSize:40}], text = '中'×11
→ {slots:[{text:'中'×10,size:10},{text:'中',size:40}], fits:true}
```

第二槽宽 36，字宽 40，`fits` 仍为 true；`styles.interaction.ts:1193-1198` 的 `overflow:hidden` 会把该字裁掉。这与 `inplace-fit.ts:45-46`（fits 表示“每个字都在地板及以上找到了槽”）和 `:109-110`（空槽也放不下更宽字符）自相矛盾，也与 02 design“0.85× 仍放不下→不覆盖”的取舍不一致（这类单元不会得到“未译”标记，而是静默少字）。修复：换槽后按新 `size` 重算 `charWidth` 并重新检查（含 `used + charWidth > current.width` 的首字判断）。

### F4 01 域导出契约的文档与代码不符

- `changes/01-block-geometry/design.md:4`：“字号取该行 run 字号的中位数”——代码 `page-blocks.ts:226-239` 同基线合并取 `Math.max(line.em, item.em)`；`median` 只在 `:296-298,342` 作为零字号回退的块级典型值使用。
- `changes/01-block-geometry/design.md:5`：“行高取相邻行基线差的中位数”；`:6`：“行高取所有带内相邻基线差的中位数；整段没有任何带内基线差时取 1.2×字号”。当前 `page-blocks.ts:279-299` 只产逐行矩形（字体度量 + `tiledBoxes` 中线相接），已无 `gaps`/`lineHeight`/`1.2×`；`UnitLine` 只有 `{rect, fontSize}`（`:37-51`）。round-7 的 N7 引用的 `page-blocks.ts:275-277`（gaps.length==0 → fontSize*1.2）在现文件中不存在。
- 接口面：`changes/01-block-geometry/proposal.md:7` 仍写 `rects?: Rect[], fontSize: number, lineHeight: number`；`changes/02-inplace-render/proposal.md:7` 写 `InPlaceLayer({ pageNumber, units, blocks })`，实为 `{t, units, blocks, complex?, scale}`（`InPlaceLayer.tsx:52-71`）。
- 规格/任务面：`changes/01-block-geometry/specs/block-geometry/spec.md:7,12`、`design.md:7`、`changes/01-block-geometry/tasks.md:4` 与 `ORCHESTRATION.md:33`（“字号中位数、行高=基线距”）均以旧导出面描述；`design.md:53` 的术语“一致”仍写“块内行排布与字体族不承诺一致”，与 D6 字号行和本轮逐行槽位的核心承诺相反。
- 裁决反转未标勘误：`ORCHESTRATION.md:30` ⑩“多栏并集→逐矩形各铺一块”的裁定被 F2 的整页拒绝反转，`:48` 只说取样发现，未把 ⑩ 标为被取代。
- pointer-events：`ORCHESTRATION.md:44` 与 round-7 F1 记“`.bq-inplace-text` 置 auto”；现 `styles.interaction.ts:1183-1189` 为 none、`:1193-1198` 为 `.bq-inplace-line` auto，`tests/inplace-render.client.spec.tsx:65-66` 断言的也是后者。代码与新断言一致，台账与 round-7 引用过期元素。

### F5 C8 变异陈旧，以崩溃击杀

`acceptance/mutations/C8.diff:6-8` 插入的返回值仍是槽位模型之前的形状（`block:{rect, rects:[], fontSize:10, lineHeight:12}` 加 `size`，缺 `layout`）；`acceptance/red/C8.log:15,25-26` 的击杀是 `TypeError: Cannot read properties of undefined (reading 'map')`（`InPlaceLayer.tsx:114`），不是 `states` 的断言。`ORCHESTRATION.md:41` ④ 称该变异“无框也画猜测框”，与实际产物不符；claims.py 只计 failed>0，故仍记为击杀。应按现行 `PlacedUnit` 形状（含 `layout` 与 `block.lines`）重写为“画一个形状合法的猜测框”，使 `states` 的“无块/无补丁/标记”断言直接咬住。C2、C7 两个变异已核实为行为性并真击杀：`red/C2.log:24-33`（补丁 0 vs 2）、`red/C7.log:26-34`（禁用缩字即 fits=false）；C7 命令 `-t fit` 同时命中 `fit render`（其日志显示后者通过），与闭合表 C7 用两锚一致。

## 三、已核实（不立 frontier）

1. 槽位模型读通：`layoutInSlots`（`inplace-fit.ts:56-64`）按 `FIT_FLOOR=0.85`、`FIT_STEPS=4` 试 `1/0.9625/0.925/0.8875/0.85` 五个全局因子；失败时 `:63` 返回全 `undefined`（无部分放置）；每槽用自身 `fontSize`（`:104,116`）；段间空行被跳过并消耗一个槽边界（`paragraphsOf` + `:123-124`）。
2. `placedUnit` 与投影判据同源：`PdfPages.tsx:262-265` 的 `covered` 与 `InPlaceLayer.tsx:76-96` 的绘制都调用同一纯函数 `placedUnit`（`InPlaceLayer.tsx:46-50`）；几何未就绪时 `uncoveredText` 不参与（`PdfPages.tsx:270`），原文整段保留。
3. C6/C10 在多行 span 下成立：一个 `p[data-bq-unit]` 内多个 `.bq-inplace-line` 的 `textContent` 按文档序拼接（`InPlaceLayer.tsx:125-146`），`range-text.ts:55-63` 以文本节点遍历求偏移、`:69-81` 用 Range 文本长度，跨两行的选区与 `body.textContent` 同坐标；补丁 `aria-hidden` 且空（`:111-124`），标记为 `attr(data-bq-mark)` 生成内容（`styles.interaction.ts:1206-1210`）。
4. pointer-events 现行代码自洽：层 `none`、`p` `none`、行 span `auto`（`styles.interaction.ts:1164-1198`）；未覆盖处事件穿透到原文字层。
5. 真机证据存在且逐行对齐：`slots-translation-287.png`（2560x1640，20:14）与 `banner-crop.png`（20:15）均在 /tmp/bq-w5-probe。以页脚“287”（两图同为 1078-1102 x）为锚，译图整体下移 61 设备像素后：章题、副题、正文五行、横幅标题与横幅正文（23 行，含末尾“287”）的墨迹行带顶与原件逐行相差 0–2 设备像素（正文第 1 行 -857 对 -857，横幅正文第 1 行 -698 对 -698）；横幅尾部约 6 个原行位留空（译文更短）。台账“31 行各落原行框”与截图相符；台账未声称用户已接受（`ORCHESTRATION.md:46` 写“待目判的残余”，`:50` 仍为待 ◉）。20:29:30 复核：树内的 C10 变异正文已不在（InPlaceLayer 20:28:25 重写），PdfPages 20:28:23 又改；改写仍在继续，故 F1 不因该残留消失而解除。

## 四、观察（不立 frontier）

- N1 空译文：`translation.ts:274-280` 接受空字符串，`translation-store.ts:412-420` 仍记 ready；`layoutInSlots` 对空串返回 fits=true、全槽 `undefined`（实测）。此时段被纸色覆盖、原文字离开投影且无任何标记，与 C5/C8 的“保留原文+标记”相反。现有四态/五态用例都不覆盖空 body。
- N2 可见但不可引用：`inplace-projection.ts:23-34` 按 unit 整段剔除；被边距带排除的书印页脚、被 `MIN_SLOT_EM` 排除的窄行仍留在纸面，却已离开投影。02 design 的“页边距页码/页眉不覆盖”已声明，但“其文字仍不可引用”未声明；`MIN_SLOT_EM` 的窄行同理且是 20:24 新增。
- N3 多行选区无锚：C6/C10 的用例只选单字（`reading-view.spec.tsx:1498,1532`），跨两个 `.bq-inplace-line` 的选区只靠结构推断（第三节 3），没有直接用例。
- N4 截图的取数面今日不可复现：桌外译文仓 tr-14117fdb 的 index.json 对 286/287 两页都记 ready，但目录只剩 page-172/page-671 两个 body，页 287 的 body 缺失；截图时的译文数据已不在盘上，重放需重译或换全译小样。
- N5 `MIN_SLOT_EM` 的取值谓词是“槽宽 ≥ 0.85×字号”，恰好只保证地板字号下一个全角字能放进；介于 0.85em 与 1em 的槽会让整段落进“放不下”，这是新闸门的副作用，未在 02 design 的“版式闸门”段落写明。

本轮未修改任何源码、测试、台账或 skill 脚本；仓库内只落盘本报告。所有探针只读运行（Node 直跑 `layoutInSlots`、`patch -o -` 干跑、PIL 读图），未在仓库内产生 `.orig/.rej`；`/tmp/bq-w5-probe` 的文件未被改写。
