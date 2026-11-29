# round-4
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page 全树（proposal/design/tasks/ORCHESTRATION、specs/orchestration、5 域四件套与 specs、claims.tsv、red/C1–C10.log、mutations/C1–C10.diff、verification/round-1..3 与 TEMPLATE）；src/client/pdf/{PdfPages.tsx,page-blocks.ts,use-pdf-reader.ts,pdf-runtime.ts,pdf-text-layer.ts,PdfToolbar.tsx}；src/client/reading/{ReadingView.tsx,InPlaceLayer.tsx,inplace-fit.ts,inplace-projection.ts,TranslatedPages.tsx,translation-scroll.ts,translation.ts}；src/client/selection/{observe-translation-selection.ts,range-text.ts}；src/client/styles.interaction.ts；src/lineage/translation.ts；tests/reading-view.client.spec.tsx、tests/inplace-{geometry,render,pages}.*、tests/{translation-flow,translation-scroll,reading-location,reading-variant,translation-fork}；CHANGELOG.md、README/README.zh；skill 的 claims.py、verify.py、validate.sh、anti-patterns R33/R38。
inputs: proposal/design/tasks/ORCHESTRATION、specs/orchestration、5 域四件套与 specs、acceptance/claims.tsv、acceptance/red 与 mutations、round-1..3 报告、两套 skill 脚本、仓库源码与全量测试。
not-given: 未运行桌面应用、未取得 286/287 真机截图与全书取样（5.2/5.3 未执行）、无 733 页全书实测、无用户原始对话与实施者意图说明、无基线提交（实现文件均未跟踪，无法做基线 diff）、未提供本轮前的缺陷清单。
commands:
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（66 PASS，10 个变异均击杀）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0
- npx vitest run → exit 0（103 文件 / 763 测试全绿）
- npm run typecheck → exit 0（tsconfig.host 与 tsconfig.client）
frontier:
- C1 的登记锚是弱锚：claims.tsv:2 运行 in-place 用例，其页卡集合比较是 toEqual（tests/reading-view.client.spec.tsx:1336），Vitest 对 DOM 节点走 isEqualNode（node_modules/@vitest/expect/dist/index.js:326-328），不是身份；只有第 1 页被捕获为节点（:1329）。真正的全页卡 toBe 身份断言在 switch identity（:1355-1359），但该用例不在 C1 的命令/叶（claims.tsv:2 leaf 为 -，03#3.1 未登记）；只重建第 2 页时 C1 仍绿。
- C2 的覆盖绘制未被断言，变异也不是行为：cover 只查 data-bq-rect（tests/inplace-render.client.spec.tsx:34，CSS 不读该属性）与 patch 相对坐标；.bq-inplace-block 的内联 left/top/width/height/fontSize（InPlaceLayer.tsx:94-101）与 .bq-inplace-patch 的纸色背景（styles.interaction.ts:1175-1178）无断言；C2.diff 只把 data-bq-inplace-patch 改名为 data-bq-patch-retired，视觉覆盖原样，因而“以页面底色覆盖”并无故障证据（R38 自证）。
- C5 的可见标记未被断言：states 只查 data-bq-mark（tests/inplace-render.client.spec.tsx:69-75），可见文本来自 .bq-inplace-waiting::before { content: attr(data-bq-mark) }（styles.interaction.ts:1194-1198），无测试；且所有等待标记 div 固定在 top:0;left:0（styles.interaction.ts:1188-1192，InPlaceLayer.tsx:84），有块的 blocked 段也堆在页角而非段框处，位置无断言。
- C8 的登记锚不含“ready 但无几何”：claims.tsv:7 运行 states，states 的无块单元是 missing/failed（tests/inplace-render.client.spec.tsx:54-79），没有 ready+无框；ready 无几何只在 in-place degradation（tests/reading-view.client.spec.tsx:1574-1594）被断言，且 C8.diff 只改 placedUnit 的 fits 分支，无法击杀 placedUnit 的 block undefined 守卫；行为有测试，但 claim 门与红日志不咬该半句。
- C7 的“译文在原框内”只有真机可证，“字号不大于”的渲染样式也未断言：specs/orchestration/spec.md:17 要求渲染结果在框内；fit（tests/inplace-render.client.spec.tsx:45-52）只断言纯函数 fitInside；02-inplace-render/design.md:4 明确“渲染未越框归真机视觉项”；05-acceptance/tasks.md:4-5 未勾选，ORCHESTRATION.md:42 的 W0 仍待目验，故该 MUST 当前只有计算证据、没有渲染证据。
- 几何对每页无缓存且全量重取：PdfPages.tsx:123-146 为每页挂卡，:385-387 对每张卡渲染 CardInPlace，:186-219 的 effect 对每页调用 pageTextLayer，无 active 门控；ReadingView.tsx:709-733 的 inPlaceSource 随 translationData 变化，每批落定后所有页重取。与 01-block-geometry/design.md:6 的“消费方按 (document,page) 记忆化”冲突；733 页书（PdfPages.tsx:8）打开译文即 733 次文本抽取，且每修订重跑；无测试、5.3 未执行。
- 几何忽略页旋转：CardInPlace 只传 viewport.height（PdfPages.tsx:210），page-blocks.ts:84-111 直接以 transform[4]/[5] 与 height 做 y 翻转，从不使用 viewport.transform/rotation（正常文字层则用 data-main-rotation，见 PdfPages.tsx:321,339）。/Rotate 90/180/270 的页会把译文画到错误坐标；无旋转页用例。
- 文档与注释仍宣称已退场的页流：design.md:25 的 D4 与 proposal.md:13,22 仍称 TranslatedPages、bq-translation-flow、translation-scroll 已移除，而它们仍服务文本文档（TranslatedPages.tsx:52、ReadingView.tsx:1588、translation-scroll.ts:21），仅 03 design 勘误一行收窄；PdfPages.tsx:2,6 仍写 folio badge；CHANGELOG.md:13 的 Unreleased 仍写 folio badges；lineage/translation.ts:35,153 与 reading/translation.ts:79 仍以“place a folio”说明 page 字段。
- 红日志与门完整性：C1 首日红真实（C1.log 保留旧页表 DOM，73 测试），但 C2–C10 日志是事后变异捕获（ORCHESTRATION.md:39 已披露），claims.py:123,135,138 却统一称“首日红日志”；其中 C2 的失败是属性改名，C8 的失败只是 blocked 半句。另 claims.py:182-187 在 finally 中追加还原 FAIL 但不计入 problems，还原不一致时 claims f 仍可 exit 0，round-3 的 cmp restore 修复未成为门。
verdict: 不放行

## 一、命令与现场

- 六个必跑命令全部 exit 0；全量套件 103 文件 763 例全绿，typecheck 0。
- claims f 的 10 个变异均来自工作树外测试文件，未触碰 tests/（逐个检查 diff 的 +++ 路径均为 src）；C1–C10 的 patch 均能应用并被击杀，计数 66 PASS。
- 工作树在变异后由 cmp 复核还原；本次无还原 FAIL（但见 frontier 第 9 条的门缺陷）。

## 二、契约句逐条对账

| id | 契约句要点 | 登记断言 | 实测绑定性 |
|---|---|---|---|
| C1 | 译文层显示原文层同一批页卡；切层不重建 | in-place（claims.tsv:2） | 弱：页卡数组 `toEqual` 为 isEqualNode；仅 page 1 以旧节点捕获证明身份；全页 `toBe` 在 switch identity（未被登记） |
| C4 | 页高、版心、缩放、滚动不变 | switch geometry | 强：card 宽高、surface scale、body.scrollTop 均比对；C4.diff 去掉 cardsKept 后 scrollTop 由 300 变 -12 并被击杀 |
| C2 | 以页面底色覆盖原文字块 | cover | 弱：只验 data-bq-rect（测试专用属性）与 patch 相对坐标；块的内联绘制与纸色背景未验；变异为属性改名 |
| C7 | 原框内排版，字号不大于原字号 | fit | 仅纯函数；渲染样式（block.style.fontSize/left/top）无断言，未越框只能真机 |
| C5 | 未译/失败不覆盖、带标记 | states | 覆盖由“无块无 patch”间接证明；可见标记的 CSS 与位置未验 |
| C8 | 无几何或放不下按未译处理 | states | 放不下半句成立；ready 无几何半句只在 in-place degradation，未进 claim/红日志/变异 |
| C3 | 配图、表格、线条、页眉页脚、自印页码原样 | switch other elements | 强：同一 img 节点、未覆盖页文本逐字保留、层内无重复图；表格线条页眉页脚属于同一栅格 |
| C9 | 每页不出现第二个页码徽标 | switch other elements + header 样式 | 强：ui.container 全局查 badge 为 0，且 .bq-pdf-badge 规则不存在 |
| C6 | 覆盖后原文离开引用投影 | in-place projection | 强：body.textContent 不含 Alpha beta、含一、保留段仍在、标记不进文本 |
| C10 | 覆盖矩形不进投影 | in-place projection / cover | 强：所有 patch 的 textContent 为空；patch 为 aria-hidden 空元素 |

补充：claims.tsv 的 kind 与契约句有互换——spec.md:8 的 [C1] 在“SHALL 显示同一批页卡”句上，[C4] 在“MUST NOT 重建 + MUST 保留”句上；表中 C1 标 MUST-NOT、C4 标 MUST。机判只查枚举，语义面不一致；C7 句内的 MUST NOT 也未单独登记。

## 三、变异真实性

| 变异 | 目标 | 是否行为改变 | 是否击杀 | 判定 |
|---|---|---|---|---|
| C1 | 删除 InPlaceLayer | 是（译文层消失），但不是“重建”语义 | 是 | 粗；证明的是在场，不是身份；C1 首日红才是身份证据 |
| C2 | 把 data-bq-inplace-patch 改名 | 否，patch 仍以 class/CSS 绘制 | 是（测试读属性名） | 不合格：测试改吃标记名，不是纸色覆盖 |
| C3 | 未覆盖页文本置空 | 是 | 是 | 合格 |
| C4 | 删除 cardsKept 分支，返回时 goToPage | 是（滚动重寻址） | 是（-12） | 合格 |
| C5 | 删除 waiting 标记节点 | 是 | 是 | 合格 |
| C6 | uncoveredText 直接 return text | 是 | 是 | 合格 |
| C7 | fits 恒真 | 是（不再缩字号/阻挡） | 是 | 合格 |
| C8 | placedUnit 恒返回 | 是（放不下仍绘制） | 是 | 只覆盖“放不下”，不覆盖 ready 无几何 |
| C9 | 加回 bq-pdf-badge | 是 | 是 | 合格 |
| C10 | patch 内写入译文 | 是 | 是 | 合格 |

所有 10 个 diff 均只改 src，不改 tests；C2 的问题不在路径，而在它没有改变被承诺的行为。C1 的变异是整层删除，若只重建某页，C1 登记命令不会红（见 frontier 第 1 条）。

## 四、红日志来源

- C1：真首日红。C1.log 的 73 个用例、旧 DOM 中仍有 bq-translation-page/bq-translation-folio，失败点是 `[data-bq-inplace]` 为 null（C1.log:81-82），与 05 直译锚一致；条目时间 17:26 早于 C2–C10 的 18:47。
- C2–C10：事后变异捕获，ORCHESTRATION.md:39 如实披露，不是首日红。按 skill 的 R33，首日红只强制于用户原话的症状锚（C1）；按 R38，实现者写的每条需求锚须由故障/变异证明咬得住。C3–C7、C9、C10 的日志是行为故障，可接受为该条的变异证据；C2 的日志是属性改名，C8 的日志只是 blocked 半句，故这两条的“失败+击杀”证据不足。claims.py:123/135/138 把 C2–C10 的日志统一标成“首日红日志”，与事实不符，建议改称“变异红日志”或拆列。

## 五、退场与旧流

- src 中已无 bq-translation-page、bq-translation-folio、bq-pdf-badge 的渲染与样式；译文层 T 开关由 PdfToolbar showTextLayer={!inPlaceActive} 隐藏，inPlaceReader.textLayer 置 false；switch retired 断言了三者与 plain 文本模式。
- 页文档路径：ReadingView.tsx:1584 在 format 为 pdf 且 pages 存在时走 renderBody(PdfPages)，TranslatedPages 只在非 pdf 或 pages 缺失时出现；PDF 译文层不渲染 bq-translation-flow（in-place 用例断言）。
- 文本文档列仍渲染且被 translation-flow.client.spec.tsx（顺序、等待段原文、原位替换不重挂、无源占位）、reading-variant.client.spec.tsx、reading-location.spec.ts（store 与 flow 定位）、translation-scroll.spec.ts（锚与恢复）覆盖；这些测试全绿。
- 遗留的是文档/注释，不是代码路径：见 frontier 第 8 条；另 01-block-geometry/design.md:5 的“字号取众数”与 page-blocks.ts:178 的 median、02-inplace-render/design.md:5 的“二分”与 inplace-fit.ts:18,79-82 的 5 个线性候选，也与实现不完全一致，属低危文档漂移。

## 六、滚动规则

- 代码：ReadingView.tsx:757-779，cardsKept 在进入译文层时置 true；返回原文时 mounted 为 true 且 cardsKept 为 true，不清 scroll、不 goToPage，只记 unmeasuredPage；等 pdfReader.pageSize 落地后按记录页重锚。页卡由同一 PdfPages/Card 组件与相同 key 复用，切层只换覆盖层。
- 测试：switch geometry（:1379-1413）以 card.style.width/height、surface.style.transform、body.scrollTop=300 前后相同；puts the recorded page back again once the page cards take the document's page size（:1631-1678）断言首次返回 cardTop=12、首个栅格后仍 12、再次返回仍 12；C4.diff 去掉 cardsKept 后 switch geometry 在 scrollTop 处以 -12 变红。代码、测试与变异三者一致，本条不构成 frontier。
- 未覆盖：若原文卡从未显示（初始 variant 或从树叶直接打开），cardsKept 仍会在 variant 首次 effect 中置 true，返回时跳过记录页恢复；现有测试均先显示原文，故该分支无证据。属低危边界，若采纳可补一条从树叶直接打开再返回的用例。

## 七、投影与选区

- 同一判据：CardInPlace 的 covered 与 InPlaceLayer 的绘制都调用 placedUnit（PdfPages.tsx:221-223、InPlaceLayer.tsx:42-51,75），uncoveredText 只按该 covered 集合切 ranges（inplace-projection.ts:18-35），无第二套谓词。
- 属性面：patch 为 aria-hidden 空 span（InPlaceLayer.tsx:104-115），waiting 标记为 data-bq-mark 的 div（:84），译文才是 p[data-bq-unit] 的文本；C6/C10 的断言与之一致。
- 选区路由：observeTranslationSelection 对两端都在同一 unit 返回 unit；两端都在 unit 外返回 source；一端在 unit、一端在外或两端不同 unit 且非 collapsed 时 onReject('cross-unit') 并 onChange(null)；caret/空选区静默清空（:68-108）。ReadingView 对 source 设 selectionLayer='original' 并走 confirmQuoteFork，对 unit 设 'translation' 并走 confirmTranslationQuoteFork（:1111-1150、:1268-1271）。in-place quote / in-place source quote 两个 PDF 用例与 translation-fork 的跨段、caret、空选区用例均绿。
- 探测到的缺口不在路由，而在可见面：标记的 CSS 与位置未断言（frontier 第 3 条）；选区在真实排版下的起点若落在 patch 空 span 边界会被判为跨段拒绝，但这是浏览器边界细节，未作为契约条款，未列为 frontier。

## 八、真机口径

- 05-acceptance 的 5.2（286/287 两页原型）与 5.3（全书取样与 S1–S10）是未勾选的验收叶，ORCHESTRATION.md:42 的 W0 也仍“待翻转后”；因此它们不是当前已完成的验收证据。
- 它们是否 gate MUST：是。C7 的“译文出现在原矩形框内、字号不大于原字号”以及 C2 的“以页面底色覆盖”的最终像素表现都只有在浏览器排版下才能完全确认；其中 C2 的纸色与 C5 的标记完全可以先用 CSS 规则测试机判（仓库已有 ruleOf 先例），C7 的“未越框”则是 02 design 明示的真机项。故不能把 5.2/5.3 仅称为“验收层级”；C7 的 MUST 当前无任何证据，必须列为 frontier（第 5 条）。

## 九、其他已核实项与残余

- 已核实：pageBlocks 的对齐校验、逐行矩形、字号/行高、空表退化；CardInPlace 的 pageTextLayer 缺失与 runs 不复现两条空几何路径；getViewport 尺度 PDF_PAGE_SCALE；C4 的 cardsKept 与 C4.diff 的 -12；C9 的全局 badge 与空 CSS 规则；C10 的 patch 空文本；textless 文档的降级。
- 残余（低危，不列 frontier）：静态 PDF（无 IntersectionObserver 或未 claim 到 document）时 inPlaceActive 仍为真，但 PdfPages 只走 static 分支，译文层不绘制、无标记，只有原文；PdfToolbar 的 T 同时被隐藏，读者会以为切层成功。该路径在目标浏览器通常不可达，但设计未声明。
- 残余：waiting 标记的绝对定位使多个待译段在页角重叠；真实原型未跑，无法判断是否可接受；与第 3 条同一处。
- 残余：CardInPlace 对无 unit 的页也请求 pageTextLayer；与第 6 条的缓存/全量问题同源。
- 本次未修改任何源码或测试，仅落盘本报告。
