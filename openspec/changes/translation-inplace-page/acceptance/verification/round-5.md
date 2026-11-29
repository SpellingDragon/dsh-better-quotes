# round-5
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page 全树（proposal/design/tasks/ORCHESTRATION、specs/orchestration、5 域四件套与 specs、claims.tsv、red/C1–C10.log、mutations/C1–C10.diff、verification/round-1..4 与 TEMPLATE）；src/client/pdf/{PdfPages.tsx,page-blocks.ts,pdf-runtime.ts,use-pdf-reader.ts,pdf-text-layer.ts,pdf-live-document.ts}；src/client/reading/{ReadingView.tsx,InPlaceLayer.tsx,inplace-fit.ts,inplace-projection.ts,TranslatedPages.tsx,translation.ts,reading-store.ts}；src/client/selection/observe-translation-selection.ts；src/client/styles.interaction.ts；src/lineage/translation.ts；tests/reading-view.client.spec.tsx、tests/inplace-{geometry,render,pages}.*；CHANGELOG.md、README/README.zh；skill 的 claims.py、verify.py、validate.sh、anti-patterns。
inputs: round-4 报告；ORCHESTRATION.md 第四节的逐条处置（:39、:41、:42、:43）与第五节对账；specs/orchestration 与 6 份域 spec/design；acceptance/claims.tsv、red 与 mutations；仓库源码、tests 与全量门禁；为可证伪性在 /tmp 复制的仓外工作副本（r5probe、r5probe2–5）。
not-given: 未运行桌面应用；未取得 /tmp/bq-w5-probe 截图与 286/287 真机现场（真机行只能核台账文字）；无 733 页全书实测（5.3 未执行）；用户目判（◉）未翻转；无基线提交（实现文件均未跟踪，无法做基线 diff）；实施者意图与构建时刻说明未提供。
commands:
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（66 PASS，10 个变异均击杀，还原 cmp 通过）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0（正例/反例/claims 正反例/verify 三例全过）
- npx vitest run → exit 0（103 文件 / 768 测试全绿）
- npm run typecheck → exit 0（tsconfig.host + tsconfig.client）
- 仓外 r5probe：把 PdfPages 页卡 key 改为随层变化（重建页卡）后 npx vitest run tests/reading-view.client.spec.tsx -t "in-place: keeps the same page card" → exit 1（:1339 的 toBe 身份断言报错，证明 C1 锚已可咬“重建”）
- 仓外 r5probe2：删除 readPageBlocks 的缓存命中后 npx vitest run tests/inplace-pages.client.spec.tsx → exit 1（reads 2≠1，证明缓存用例可咬）
- 仓外 r5probe3：去掉 viewport.rotation 非零守卫后同上 → exit 1（旋转页用例报 block 不应存在）
- 仓外 r5probe4：把块内联 fontSize 改为 placed.size×1.2 后 npx vitest run tests/inplace-render.client.spec.tsx → exit 1（cover:48 与 fit render:88 报超原字号）
- 仓外 r5probe5：BAND_GAP_RATIO 3→1000 后 npx vitest run tests/inplace-geometry.spec.ts → exit 0（7 例全绿：分带无失败断言）
- 仓外 r5probe5：MARGIN_TOP_RATIO/MARGIN_BOTTOM_RATIO→0 后同上 → exit 1（仅 folio 一例；上边距常量无用例）
- 仓外 r5probe5：LINE_TILE_RATIO 0.6→0 后同上 → exit 1（descender/相接一例）
frontier:
- round-4 第 9 条的措辞处置不实：claims.py 仍把 C2–C10 的变异捕获称“首日红日志”（scripts/claims.py:123,126,135,138；本轮 claims f 的 PASS 行逐条打印“首日红日志在档”），而 ORCHESTRATION.md:41 写“红日志措辞不再称‘首日’”。
- ORCHESTRATION.md:41 称“静态 PDF（无 IO）时译文层不绘制也未声明——记入 D6 边界”，但 design.md D6（:35-45）无此条，全档无“静态/IntersectionObserver”字样；该残余仍在代码（PdfPages.tsx:426 仅在 live 下画层，PdfToolbar 隐藏 T），且未记录。
- 新几何的两条机制没有失败断言：BAND_GAP_RATIO（page-blocks.ts:83,197-209）改 1000 时 inplace-geometry 全绿；MARGIN_TOP_RATIO（:79,259-261）无任何用例（上下边距同置 0 只有底边距一例变红）。二者是 ORCHESTRATION.md:42 对 286 的修复凭据；01-block-geometry/design.md:5 还把字号范数写成“a/b”，实现取 transform[2],[3]（PdfPages.tsx:201）。
- 边距带与 unit 文本不一致：边距 run 被排除出块（page-blocks.ts:259-262），但译文本仍是整个 unit（InPlaceLayer.tsx:131；translation.ts:83-107 只按空行切块），故吞入页脚/页眉的 unit 要么把该行译进段内（与原像素重复），要么永远“未译（放不下）”；只有 286 一例被记录（ORCHESTRATION.md:42），无用例、无一般性限制声明，01 design:6 的“边距内的 run 是书自印页码/页眉”未加限定。
verdict: 不放行

## 一、命令与现场

- 六个必跑命令全部 exit 0；全量套件 103 文件 768 例全绿（round-4 为 763，本轮新增 5 例：inplace-render 4、geometry 7、pages 4），typecheck 0。
- claims f：C1–C10 全绿、命令与叶一致（C4–C10）、C1 的 require 进断言、10 个变异均击杀；本轮为还原 cmp 通过、无 `.rej` 残留，工作树文件 mtime 与命令前一致（19:09/19:13），gate 未改源码。
- 所有变异 diff 的 `+++` 目标均为 src（逐份 dry-run 均 OK），未触碰 tests/。
- 另在 /tmp 用仓外副本做了 7 次可证伪性探针（见 commands）：C1 身份、缓存、旋转、字号上限、tiling 均可咬；分带与上边距不可咬。

## 二、round-4 逐条处置

| # | 处置 | 核实 |
|---|---|---|
| 1 | C1 弱锚 | 已修。tests/reading-view.client.spec.tsx:1337-1339 先取全部页卡再逐节点 `toBe`（不再是 toEqual/isEqualNode），断言注释写明“element identity”；仓外探针把页卡 key 改为随层变化即可击杀该用例（exit 1）。 |
| 2 | C2 覆盖未断言 | 已修。tests/inplace-render.client.spec.tsx:46-48 断言块内联 left/top/width/height/fontSize（20/200/240/80px、16px），:52-53 逐线补丁矩形，:55 断言 `.bq-inplace-patch` 的 `background: var(--bq-pdf-paper)`（styles.interaction.ts:1175-1178）；C2.diff 删掉补丁渲染（行为改变，非改名），dry-run 可应用、仅改 src，claims f 击杀；C2.log（Start at 19:09:01）为改后实跑，失败点为补丁数 0（:51）。 |
| 3 | C5 可见标记与位置 | 已修。tests/inplace-render.client.spec.tsx:122 断言 blocked 标记在自身段框（30,40），:123 断言无几何标记按 index×12 堆叠（0/12/36），:125 断言 `.bq-inplace-waiting::before` 为 `content: attr(data-bq-mark)`；styles.interaction.ts:1188-1198 与 InPlaceLayer.tsx:95-98 一致。 |
| 4 | C8 ready 无几何 | 已修。states 增 `page-1-block-4`（ready 无块）期望 pendingMark（tests/inplace-render.client.spec.tsx:102,115-120）；C8.diff 令 placedUnit 为该情形返回猜测块（src/client/reading/InPlaceLayer.tsx），C8.log 的失败正是该行从等待列表消失。 |
| 5 | C7 无渲染证据 | 已修到渲染内联样式层。tests/inplace-render.client.spec.tsx:71-94 断言块内联框等于段框（20/200/90/90px）、字号在 [FIT_FLOOR×原字号, 原字号]×scale（13.6–16px）内、lineHeight 随字号缩放、补丁在 0,0；仓外探针把字号乘 1.2 即红。像素级“未越框”仍无仓库内证据：02 design:4 明示归真机，05-acceptance/tasks.md:4 的 5.2 未勾选，ORCHESTRATION.md:43 为“待用户目判（◉）”。但 ORCHESTRATION.md:42 同时写“真机复验：287 页正文全为译文…”，其证据只在 /tmp（仓外），仓库无法证实，且 5.2 的文字要求含“故事板逐格”；结论：MUST 的框/字号已有机判，像素项如实留待 5.2，但台账的“已复验”是仓外自述、不可核。 |
| 6 | 几何缓存/每修订重取 | 已修。PdfPages.tsx:179-229 的 `pageBlocksCache: WeakMap(document) → Map(page) → Promise(blocks)` 由 CardInPlace 的 effect（:247-260）取用；tests/inplace-pages.client.spec.tsx:98-108 以新 source 对象触发重渲染并断言 `document.reads===1`，仓外去掉缓存命中即 reads=2 变红。修订面（translationData）不再重取；首次开译文仍对全部页面同时取：CardInPlace 对每张卡无条件挂载（:426-428），无 active/可见门控，733 页会一次发起 733 次 `pageTextLayer`（pdf-runtime.ts:167-173 每次 `getTextContent`）。该一次性成本仍存在、未记录、5.3 未执行；属每文档一次性开销，非每修订开销。 |
| 7 | 页旋转 | 已修。PdfPages.tsx:193-195 `(viewport.rotation ?? 0) % 360 !== 0` 返回空块表；tests/inplace-pages.client.spec.tsx:110-120 断言旋转页有 waiting、无 block、原文完整；仓外去掉守卫即红。 |
| 8 | 过期文案 | 主体已修。design.md:25（D4 收窄为页文档退场、文本文档保留单栏）、proposal.md:13,22、PdfPages.tsx:1-19（folio 在页像素中，无徽标）、CHANGELOG.md:18（原位替换）、src/lineage/translation.ts:36,148 与 src/client/reading/translation.ts:74-82（page 字段/plan 说明已无 folio 措辞）均与代码一致；src 与 README 再无 bq-translation-page/folio/badge 的现存断言。残余低危漂移：01-block-geometry/design.md:5 的“transform 的 a/b 范数”与 PdfPages.tsx:201 的 `hypot(transform[2],transform[3])` 不符；changes/05-acceptance/specs/inplace-acceptance/spec.md:12 的“当前为页表重排”靠 WHEN“实现开始前”限定，尚可；ORCHESTRATION.md:32 称“域 spec 的 MUST 全部引用 [Cn]”，实际仅 02 spec:17 有 [C8]，01/03/04 的 MUST 无 id、无登记（有测试，但不在 claims 面）。 |
| 9 | 红日志/门完整性 | 部分修，措辞未修。还原 cmp 不一致已计入失败（claims.py:186-194，`restored=False` 返回 fail，problems+1）；selftest 通过；台账 provenance（ORCHESTRATION.md:39：C1 首日红，C2–C10 变异捕获）与 C1.log 的 Start at 17:05:58/旧页表 DOM 一致。但 claims.py:123,126,135,138 仍写“首日红日志缺失/在档/缺首日红日志”，本轮 claims f 的 PASS 行逐条打印“首日红日志在档”，与 ORCHESTRATION.md:41 的“措辞不再称首日”相反。 |

## 三、新面核对（几何度量、分带、边距）

- 行框改字体度量：page-blocks.ts:160-183 以 ascent/descent 成框、:220-234 在 LINE_TILE_RATIO 内两框在中线相接；tests/inplace-geometry.spec.ts:51-75 断言 93..102/105.5..114.5、相接至 103.75、降部越基线；仓外 LINE_TILE_RATIO=0 即红。零度量回退在 PdfPages.tsx:210-212（style 缺失或 ascent=descent=0 不传），无独立用例（fallback 路径由 geometry 的无度量 items 覆盖）。
- 底边距 folio：tests/inplace-geometry.spec.ts:77-101 断言 folio（基线 280/300，越过 93%）不进块、块止于 127；仓外把上下边距同置 0 即红。但该用例的“不拉大行高”半句对边距常量不敏感（置 0 后 folio 只是另起一带，lineHeight 仍 25），真正被测的是矩形集合。
- 分带（BAND_GAP_RATIO）：无任何用例（仓外改 1000 全绿）。它决定“段内远行是否拉大 lineHeight”，进而决定该段是绘制还是 blocked，属行为面；ORCHESTRATION.md:42 把它列为 286 修复项，却无失败断言。
- 上边距（MARGIN_TOP_RATIO）：无任何用例（仅底边距被咬）。上边距的页眉若被并入 unit，会被排除出块，后果同下条。
- 边距排除的一般性：page-blocks.ts:259-262 按基线过滤 run，01 design:6 断言“边距内的 run 是书自印页码/页眉”。若正文/脚注落在带内（版心很满的页、脚注紧贴底边、幻灯片式排版），该行被排除出块但仍在 unit 文本里：译文的行数因此多一行，按 fitInside 的几何（inplace-fit.ts:85-90）通常只能在低于地板时容纳而 blocked；若模型把该行并进末行而恰好容纳，则页脚/页眉文字被写进段内，与原像素重复。两条后果都无测试、无限制声明；台账只记 286 一例（“该单位译文含页脚码一行，放不下即按 C8 退化”）。这与 C2（覆盖原文字块）与 C3（保留自印页码）的交界定义相关：实现选择 C3，01/02 design 有说明，但“边距内必属页面装饰”的断言未证伪。
- 与 C7 的框/适配：块矩形只由正文行决定（02 design:7），适配仍以整个 unit 文本计算，故上述多出的行直接消耗框高；语义自洽，但“unit 文本 = 块内文本”这一前提不成立于含边距行的 unit。

## 四、投影与选区（未变项）

- inplace-projection.ts:18-35 仍按 covered id 切 ranges；CardInPlace 的 covered 与 InPlaceLayer 的绘制仍同用 placedUnit（PdfPages.tsx:262-264、InPlaceLayer.tsx:45-55）；C6/C10 用例（tests/reading-view.client.spec.tsx:1548-1575）与选区路由（observe-translation-selection.ts）内容与 round-4 一致，全绿。
- 无新回归：切层、滚动、页高（C4）、其余元素（C3）、徽标（C9）、引用（C6/C10）的用例未改且全绿；C4.diff、C3.diff、C6.diff、C9.diff、C10.diff 仍击杀。

## 五、其他新发现与残余

- 仓内残留：src/client/pdf/PdfPages.tsx.orig 与 src/client/reading/InPlaceLayer.tsx.orig，均与现文件逐字节相同（diff 空），未跟踪且未被 gitignore（check-ignore rc=1）；`git add src/client/pdf src/client/reading` 会把它们带入提交，属 patch 备份残留，应删除。
- 首次开译文的 733 次抽取（见处置 6）未记录、未测；5.3 未执行，无法判断可接受性。
- 无几何的 ready 单元（如仅有页眉/页脚的 unit）显示“待译”而不是“已译但无处安放”：states 用例与 C8 的“按未译处理”一致（tests/inplace-render.client.spec.tsx:119），但与索引里的 ready 状态语义相反；若某书的页眉/页脚被切成独立 unit，会在页角长期显示“待译”。未被任何真机/全书取样覆盖。
- ORCHESTRATION.md:29（S5 自审行）称“扫描件/彩底页退化为保留原文”，与 design.md:45 相反（彩底页仍以纸色覆盖并声明为限制）；为旧行漂移，低危。
- 真机行（ORCHESTRATION.md:42）声明的截图与复验结果均在仓外 /tmp，仓库只存文字；05 tasks 的 5.2/5.3 仍未勾选。若按“仓库可核”口径，该行只能算“自述已复验、待用户目判”，不能算验收完成。
- 本次未修改任何源码、测试、台账或 skill 脚本；仅在 /tmp 建了 5 个仓外副本作探针，仓内只落盘本报告。
