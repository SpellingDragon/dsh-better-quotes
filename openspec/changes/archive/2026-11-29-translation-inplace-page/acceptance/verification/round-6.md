# round-6
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page 全树（proposal/design/tasks/ORCHESTRATION、specs/orchestration、5 域四件套与 specs、claims.tsv、red/C1–C10.log、mutations/C1–C10.diff、verification/round-1..5 与 TEMPLATE）；src/client/pdf/{PdfPages.tsx,page-blocks.ts,use-pdf-reader.ts,pdf-runtime.ts,pdf-content.ts,pdf-live-document.ts,PdfToolbar.tsx}；src/client/reading/{ReadingView.tsx,InPlaceLayer.tsx,inplace-fit.ts,inplace-projection.ts,translation.ts}；src/client/selection/observe-translation-selection.ts；src/client/styles.interaction.ts；src/lineage/translation.ts；tests/inplace-geometry.spec.ts、tests/inplace-render.client.spec.tsx、tests/inplace-pages.client.spec.tsx、tests/reading-view.client.spec.tsx；CHANGELOG/README；skill 的 claims.py/verify.py/validate.sh；仓外 /tmp/r6probe（几何常量探针）与 /tmp/r6-layer*.html（headless Chromium 指针/选区探针）。
inputs: round-5 报告；ORCHESTRATION.md 第四、五节；6 份 spec/design 与 5 域 tasks；acceptance/claims.tsv、red/C1–C10.log、mutations/C1–C10.diff；仓库源码、测试与全量门禁；/tmp/bq-w5-probe 的 286/287 截图。
not-given: 未运行桌面应用（按指令）；05#5.2/5.3 未执行；无用户目判与实施者意图；无基线提交；无 733 页全书实测；ORCHESTRATION:42 所列 final-original-287.png 不存在；指针探针是仓外最小 DOM 复刻而非应用本体；应用内浏览器视口为 0x0，未用其做视觉验证。
commands:
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（66 PASS；“红日志在档”10 行、“首日”0 行）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0（正例/反例/claims 正反/verify 三例全过）
- npx vitest run → exit 0（103 文件 / 769 测试全绿）
- npm run typecheck → exit 0（tsconfig.host + tsconfig.client）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review openspec/changes/translation-inplace-page → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/01-block-geometry → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/02-inplace-render → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/03-layer-switch → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/04-quotes-selection → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/05-acceptance → exit 0
- npx vitest run tests/inplace-geometry.spec.ts tests/inplace-render.client.spec.tsx tests/inplace-pages.client.spec.tsx ×10 连跑 → 全部 exit 0（每次 16 passed）
- /tmp/r6probe 基线（仓外副本）→ exit 0（8 passed）
- /tmp/r6probe 把 MARGIN_TOP_RATIO 0.05 改 0 → exit 1（folio 用例红）
- /tmp/r6probe 把 MARGIN_BOTTOM_RATIO 0.07 改 0 → exit 1（folio 用例红）
- /tmp/r6probe 把 BAND_GAP_RATIO 3 改 1000 → exit 1（远距行用例红）
- /tmp/r6probe 把 LINE_TILE_RATIO 0.6 改 0 → exit 1（降部/相接用例红）
- node /tmp/r6-layer2-probe.mjs、node /tmp/r6-layer3-probe.mjs（headless Chromium，层叠结构复刻）→ exit 0（结果见 F1）
frontier:
- F1 译文层的整页覆盖 div（.bq-inplace-layer，inset:0、无 pointer-events 规则）拦截指针，未译/失败/放不下的原文字形在真实浏览器里无法用鼠标选中；04-quotes-selection 的“未译段引用 SHALL 视为原文层”场景只在 jsdom 里以程序化 Range 成立。仓外 headless Chromium 同构探针：层存在时在保留下来的原文行上拖动得到空选区；层置 pointer-events:none 后同一拖动选中原文；层内译文块仍可选。修法：层根 pointer-events:none、块 auto（标记可 none），并补一条 DOM/命中测试或在 5.2 复验。
- F2 src 下 .orig 残留仍在（src/client/pdf/PdfPages.tsx.orig、src/client/reading/InPlaceLayer.tsx.orig，与现文件逐字节相同、未跟踪、未被忽略），而 ORCHESTRATION.md:43 称“另清理 `src` 下 `.orig` 残留”——round-5 第五节记下的残余处置不实；`git add src/client/pdf src/client/reading` 会把它们带入提交。
verdict: 不放行

## 一、round-5 四条处置核实

| # | round-5 断言 | 处置 | 核实（证据） | 判定 |
|---|---|---|---|---|
| 1 | claims.py 仍把变异捕获称“首日红日志”；ORCHESTRATION.md:41 的“措辞不再称首日”不实 | claims.py 改称“红日志”，头部记录来源可为首日或变异捕获 | `scripts/claims.py:15` 写明“红日志是实现前首日捕获、或该行变异应用后的捕获（由 ORCHESTRATION 台账如实标注来源）”；`:125-140` 的 PASS 文为“红日志在档”；本轮 claims f 输出 0 处“首日”、10 处“红日志”；ORCHESTRATION.md:39 记 C1 为首日红（17:06）、C2–C10 为变异捕获，:43 记 66 PASS。red/C1.log 为 73 测试、含 bq-translation-page/bq-translation-folio 旧 DOM；C2–C10 均 Start at 19:09、81 测试 | 实 |
| 2 | 静态 PDF 未在 D6 声明 | design.md D6 增静态 PDF 决策行 | `design.md:41` 的“静态 PDF”行：无 IntersectionObserver 或文档未认领时不绘制原位层、不置标记、两层同貌、T 隐藏。代码一致：`ReadingView.tsx:708` inPlaceActive、`:1337` inPlaceReader(textLayer:false)、`:1501` showTextLayer={!inPlaceActive}；`PdfPages.tsx:426` 只在 live 下挂 CardInPlace，`:419` 静态走原文块；`PdfToolbar.tsx:135` 以 showTextLayer 隐藏 T。`use-pdf-reader.ts:139` 在无文档/无 IO 时 mode=static | 实 |
| 3 | BAND_GAP_RATIO、MARGIN_TOP_RATIO 无失败断言；01 design 字号来源写错 | 补远距行与页眉/页脚用例，改 01 design 字号来源 | `tests/inplace-geometry.spec.ts:105-125` 断言远距两行 lineHeight=12（1.2em）且不取 150；`:77-103` 断言页眉（基线 5）与 folio（基线 280）均不进 rects、lineHeight=25；仓外副本改四个常量各得 exit 1（top/bottom 均击 folio 用例，band 击远距用例，tile 击相接用例）；`page-blocks.ts:79-83,160-183,197-209,220-234,259-262` 与 `changes/01-block-geometry/design.md:4-7` 一致，`:5` 已写 `transform[2]/[3]` 范数，`PdfPages.tsx:201` 用 Math.hypot | 实（但见 N6：边距用例的“行高”半句不被边距常量咬） |
| 4 | 页码并入 unit 的通用限制未记录 | 02 design 记录计划端分段边界 | `changes/02-inplace-render/design.md:7` 写明：引擎把页脚页码/页眉并入 unit 时译文会带上该行，或整段“未译（放不下）”（286 标题页），页层不覆盖边距文字、不改译文内容。代码：`page-blocks.ts:259-262` 按边距过滤 run，`InPlaceLayer.tsx:131` 原样画 unit.text，`translation.ts:83-107` 只按空行切块 | 实 |

## 二、此前已修项未回归

- C1 身份锚：`tests/reading-view.client.spec.tsx:1337-1339` 逐节点 `toBe`；`switch identity`（:1350-1380）三方向复用同一批页卡节点。
- C2 覆盖：`:46-55` 断言块内联 left/top/width/height/fontSize、逐线补丁矩形与 `.bq-inplace-patch` 的 `background: var(--bq-pdf-paper)`（`styles.interaction.ts:1175-1178`）；C2.diff 删补丁渲染（行为改变），C2.log 失败为“expected +0 to be 2”。
- C5 标记：`:113-129` 断言四态标记、blocked 标记在段框（30,40）、无几何按序堆叠、`.bq-inplace-waiting::before` 的 `content: attr(data-bq-mark)`（`styles.interaction.ts:1188-1198`）；C5.log 失败为 waiting 列表空。
- C8 ready 无几何：`:97-120` 的 block-4 期望 pendingMark；C8.diff 为 ready 无块返回猜测块，C8.log 显示该行从等待列表消失（3 vs 4）。
- C7 fit render：`:71-94` 断言块框（20/200/90/90px）、字号在 [0.85,1]×原字号×scale、lineHeight 随字号缩放、补丁在 0,0。
- 几何缓存：`PdfPages.tsx:179-229` 的 WeakMap(document)→Map(page)→Promise 与 `:247-260` 的 effect；`tests/inplace-pages.client.spec.tsx:98-108` 以新 source 重渲染后 `document.reads===1`。
- 页旋转：`PdfPages.tsx:195` 非 0 旋转返回空块表；`tests/inplace-pages.client.spec.tsx:110-120` 断言 waiting 标记、无 block、原文保留。
- 投影与选区：`inplace-projection.ts:18-35` 按 covered 切 range；`observe-translation-selection.ts:68-108` 的 unit/source/cross-unit 路由；`:1480-1575` 的 in-place quote/source quote/projection 用例全绿——但 source 路径仅在 jsdom 程序化 Range 下成立，见 F1。
- 文案：`PdfPages.tsx:1-19`、`translation.ts:74-82`、`src/lineage/translation.ts:36,148`、CHANGELOG、D4 勘误均无页表/folio 徽标的现存断言；01 design 字号来源已修。ORCHESTRATION:29/:32 见 N3/N4。
- 真机行：ORCHESTRATION.md:42 的 286/287 三张截图（`final-original-286.png`、`final-translation-286.png`、`final-translation-287.png`）在 /tmp 存在且与文字相符（286 保留原文并显示“未译（放不下）”、287 正文为中文、书印 287 可见、T 隐藏）；05#5.2/5.3 仍未勾选，行文为“待用户目判 ◉”，未把 W0 说成验收完成——诚实，但引用的 `final-original-287.png` 不存在（同类基线在 /tmp 以 `w0-original-287.png` 存在）。

## 三、新发现与残余

### frontier

**F1（新，功能）译文层的整页 div 阻断保留原文的鼠标选区。**
- 结构：`styles.interaction.ts:1164-1168` `.bq-inplace-layer{position:absolute;inset:0;z-index:2}`，全文件无该选择器的 pointer-events 规则；`PdfPages.tsx:266-275` 的 CardInPlace 先渲染 `.bq-pdf-text`（无 z-index）再渲染层；`styles.interaction.ts:1218-1233` 的 `.bq-pdf-text` 只承载近似布局的透明 pre；`InPlaceLayer.tsx:74-99` 只有已绘制段落在层内有文本，未译/失败/放不下/无几何段只有空标记 div。
- 真实路径：`tests/reading-view.client.spec.tsx:493-504` 的 `selectFragment` 用 `document.createRange()` 直接建选区，jsdom 无命中测试；`:1513-1546` 的 in-place source quote 因此绕过了覆盖层，C5/C8 的“原文可见可引用”在浏览器里并未被证明。
- 仓外 headless Chromium 同构探针（`/tmp/r6-layer2.html`，同样的透明 pre + 全页 z-index 2 层）：在层存在时于保留下来的原文行上拖动，`window.getSelection()` 为空；把层置 `pointer-events:none` 后同一拖动得到原文选区；层内译文块（p）始终可选（“译文一”）。
- 规格：`changes/04-quotes-selection/specs/page-quotes/spec.md:7`（未译段引用 SHALL 视为原文层）与 `:14-17` 场景；ORCHESTRATION.md:37 已把“单位外保留源文选区挂原文层”记为完成。真实浏览器中该场景不可达（起点落在层根，caretRangeFromPoint 归入层内译文文本；起点在层内 unit 再拖到原文则被 cross-unit 拒绝）。修法：层根 `pointer-events:none`、`.bq-inplace-block` 与译文 p `auto`，并补命中/选区路径或 5.2 复验。

**F2（round-5 残余处置不实）`.orig` 残留仍在，台账称已清理。**
- `src/client/pdf/PdfPages.tsx.orig`、`src/client/reading/InPlaceLayer.tsx.orig` 与现文件逐字节相同（diff 空），`git status --porcelain --untracked-files=all` 为 `??`，`git check-ignore` rc=1；`git add src/client/pdf src/client/reading` 会带入提交。
- ORCHESTRATION.md:43 的 round-5 行写“另清理 `src` 下 `.orig` 残留”；round-5.md:64 已指出同样两文件。清理未发生。

### 非 frontier（应按 disposition 写实或择机修）

- N1（新）`changes/02-inplace-render/design.md:6` 写“可放段落在其段框左上角标记”，与实现相反：块内标记只给“ready 且放不下”的段落（`InPlaceLayer.tsx:80-99` 的 blocked 分支；`tests/inplace-render.client.spec.tsx:122`），无几何段落叠在页角。应为“放不下段落”。
- N2（新）ORCHESTRATION.md:55 的 C7 行仍写“二分缩放且不低于 0.85”；`inplace-fit.ts:18,79-82` 是 0.85–1× 的 5 个线性候选（4 档），无二分。02 design:5 已按“4 个等距档”改对，此处漏改。
- N3（round-5 已记，未修）ORCHESTRATION.md:32 称“域 spec 的 MUST 全部引用 [Cn]”，实际仅 `changes/02-inplace-render/specs/inplace-render/spec.md:17` 有 [C8]；`changes/01-block-geometry/specs/block-geometry/spec.md:7` 的“MUST 返回空表”与 `changes/03-layer-switch/specs/layer-switch/spec.md:7` 的两条 MUST 既无 [Cn] 也不引用，而 05#5.5 已勾选。
- N4（round-5 已记，未修）ORCHESTRATION.md:29 称“扫描件/彩底页退化为保留原文”，与 design.md:46（彩底页仍以纸色覆盖并声明为限制）相反。
- N5（新）ORCHESTRATION.md:42 的证据清单含 `final-original-287.png`，该文件不存在；同目录有 `w0-original-287.png`。同行“被覆盖的原文字区留下纸色空白带（D6 已声明）”在 design.md 无对应声明（D6 只有底色取纸色变量与彩底页限制）。
- N6（round-5 观察仍成立）`tests/inplace-geometry.spec.ts:77-103` 的 lineHeight=25 对边距常量不敏感：页眉/folio 与正文相距 95/155 单位，即便不过滤边距也会被 BAND_GAP_RATIO 分带，行高仍 25；真正咬住 MARGIN_TOP/BOTTOM 的是 rects 断言（仓外置 0 后失败在 rects）。用例名中的“and its leading”半句名不副实。
- N7（观察）`changes/01-block-geometry/design.md:6` 的“单行带取 1.2×字号”只在整段没有任何带内基线差时成立（`page-blocks.ts:277` 的 fallback）；含多行带与单行带混合时统一取带内基线差中位数，单行带并不单独取 1.2×。
- N8（观察，5.2 待判）/tmp 的 `final-translation-286.png` 显示“未译（放不下）”标记压在标题 “Part III” 上（块左上角重合），可读性受损；设计只说“段框左上角标记”，未约定避让，真机目判时需一并看。
- N9（已知）首开成本：CardInPlace 对每张挂载卡无条件取几何（`PdfPages.tsx:426-428`、`:247-260`），733 页首开即 733 次 pageTextLayer；ORCHESTRATION.md:44 已记为“已知并留观”，5.3 未执行，无法量化。属已记录，不另立 frontier。

本轮未修改任何源码、测试、台账或 skill 脚本；仓外探针只落在 /tmp/r6probe、/tmp/r6-layer*.html 与 /tmp/r6-*.log，仓库内只落盘本报告。
