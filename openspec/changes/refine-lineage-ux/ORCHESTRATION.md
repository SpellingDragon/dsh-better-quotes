# refine-lineage-ux 编排文档

> 勘误（2026-12-05）：本台账中翻译/译文节点（W5 等）相关内容已随翻译功能整体移除，仅作历史记录。

## 一、结论：抵达 DoD 的唯一路径 + 当前最大风险/瓶颈（各一句）

唯一路径：W0 先写四条症状/入口测试并记录红 → W1 三个新文件叶并行（树模型+组件、单行头部、脑图画布）→ W2 编排者单写共享装配面（ReadingView/DiscussionPane/LineagePanel/interaction/index/locale/styles/fixture）并完成 fork 分流 → W3 全量门禁 + 真机四场景 + 独立只读审问 + DoD。

当前最大风险：自动展开、文档 fork 留驻与真实定位已在真机验证；W5 译文节点 v1 已落地，最终构建与 88/581 全绿。剩余边界是原生选择器的真实点击与会话选区 fork 未单独重跑（同一 `openLineageTab` 代码路径已被真机树点击与单测覆盖）；旧协议标题 fork 尚未补名（需显式动作）；译文页的助手文本划线浮层未出现（原生引用文本可用），文档式译文视图未做；独立审 r1–r4 的 P0–P2 已清，r4 仅余 P3 并已修。

## 二、编排四问（MECE）

### 2.1 次序：就绪孙任务表、并发准入、关键路径与本轮做不了什么

基线（2026-11-21）：`npm run typecheck` exit 0；`npm test` 84 文件 / 522 项全绿。真机当前形态截图：`/tmp/bq-current-desktop.png`（三行头部）与 `/tmp/bq-mindmap-current.png`（窄弹窗脑图）。

| 波次 | 孙任务 | 所属域 | 前置 | 触碰集 | 派发单 |
|------|--------|--------|------|--------|--------|
| W0 | 0.1 症状测试（头部单行、视口外子节点入树、fork 不跳转、树头展开入口） | 跨域测试 | 基线绿 | 新增/改 4 个测试文件；fixture 仅编排者 | 编排者亲写 |
| W0 | 0.2 冻结 D10 接口签名与 locale/style 键名 | 共享面 | 0.1 | `interaction.ts` 类型、locale、fixture | 编排者亲写 |
| W1 | 2.1 树模型 + 2.2 树组件 | 02 | 0.2 | `panel/lineage-tree.ts`、`panel/LineageTree.tsx`、`viewport-children.ts` 比较器抽出、2 个新测试 | Y1 |
| W1 | 1.1 单行头部组件 | 01 | 0.2 | `reading/ReadingHeader.tsx`、1 个新测试 | Y2 |
| W1 | 4.1 脑图画布/缩放/当前高亮 | 04 | 0.2 | `mindmap/MindmapPanel.tsx`、`MindmapGraph.tsx`、`styles.ts`、`locales.ts`、相关测试 | Y3 |
| W2 | 2.3–2.4 阅读分栏两页 + 会话标签 + 注入读面 | 02 | W1 02 | `ReadingView.tsx`、`DiscussionPane.tsx`、`LineagePanel.tsx`、`interaction.ts`、locale、styles、fixture、既有测试 | 编排者单写 |
| W2 | 1.2–1.4 头部接入 + PDF 内联 + 既有测试 | 01 | W1 01 | `ReadingView.tsx`、`PdfToolbar.tsx`、locale、styles、既有测试 | 编排者单写（与 02 串行） |
| W2 | 3.1–3.4 fork 分流、toast、自动展开、会话 fork | 03 | 2.3 注入面 | `interaction.ts`、`ReadingView.tsx`、locale、fixture、新测试 | 编排者单写（在 01/02 之后） |
| W2 | 4.2–4.3 summon 返回 + index 接线 + 树头入口 | 04 | W1 04、2.3 树头 | `mindmap/registration.ts`、`index.ts`、`interaction.ts`、测试 | 编排者单写 |
| W3 | 全量门禁 + 真机四场景 + 独立审问 | 收尾 | W2 | 只跑与截图，不改产品 | 编排者 + 只读审者 |

并发准入：W1 三单触碰集不相交；W2 全部共享面单写，不与 W1 同时改同一文件。W2 内部顺序固定为 02 → 01 → 03 → 04，避免 ReadingView/interaction 交叉写。本轮不做：Desktop 原生对话框自动化点击、`harden-lineage-e2e` 归档、任何 git commit/push。

### 2.2 授权：白名单与共享面归属

- 每个 W1 派发单只许写本单列出的新文件与测试；禁改 `src/client/interaction.ts`、`src/client/index.ts`、`src/client/reading/ReadingView.tsx`、`DiscussionPane.tsx`、`LineagePanel.tsx`、locale、styles、fixture、包管理文件。
- 共享面文件（D4 列表）归编排者；W2 每次只推进一个域，写后跑该域定向测试与 `npm run typecheck`。
- 偏离分级：新增本单白名单外文件必须先上报；测试名与任务行冻结项不一致视为验收面漂移，重开该叶。
- 预授权：允许在 `/tmp` 写截图与探针脚本；允许为验证启动/复用已运行的 Desktop（CDP 9222）与 web；不得关闭用户已开的窗口/标签。

### 2.3 凭据：五查落点与必亲验数字

- 每条叶的 verify 正锚/负锚/消费者锚随子变更 tasks 冻结；勾选前逐条复跑并以 exit code 判定，非空转证明为用例数 > 0。
- 必亲验数字：基线 84 文件/522 项；W2 后全量用例数不少于基线 + 新增；`npm run build` exit 0；真机截图四张的路径与时间。
- 完成度五查：勾选真实性、产物盘点（`git status` 对照白名单）、数字溯源、遗漏检测、生产消费者实测（Toast/openTabIn/mindmap summon 的真实调用）。
- 自动展开必须给出：`openTabIn` 调用记录 + 目标会话 adopted 证据 + 真机截图；组件测试绿不算消费者锚。

### 2.4 释放：锁、等待表与补派

| 锁/占用 | 占用者 | 释放条件 | 等待表 |
|---------|--------|----------|--------|
| `ReadingView.tsx` | W2-02 集成 | 02 定向测试绿 | 释放后补派 W2-01 头部接入 |
| `interaction.ts` | W2-03 fork 流 | 03 定向测试绿 + 类型通过 | 释放后补派 W2-04 summon 接线 |
| 桌面 CDP 会话 | 编排者 | 真机截图完成 | 释放后补派独立审问（只读） |

## 三、明细：派发单-孙任务矩阵 / 合单判据 / 预算

| 单号 | 域/叶 | 需读资产 | 产出 | 验证锚（冻结） |
|------|-------|----------|------|----------------|
| Y1 | 02.1–02.2 | bridge 类型、viewport-children、现有面板测试 | 树模型+树组件+测试 | 正锚 `tests/lineage-tree.spec.ts -t "derives the ancestor chain and current subtree with deterministic order"`；负锚同文件 `-t "reports an orphan session instead of inventing a document root"`（组件侧墓碑负例在 2.3）；消费者=W2 阅读分栏与会话标签 |
| Y2 | 01.1 | ReadingView 现有 header、PDF reader、locale | `ReadingHeader`+测试 | 正锚 `tests/reading-header.client.spec.tsx -t "renders one reading chrome row with the document title and menu"`；负锚 `-t "closes the overflow menu with Escape without opening anything"`；消费者=W2 阅读视图（空地址仍开选择器作为边界锚单独保留） |
| Y3 | 04.1 | mindmap store/graph/tidy-tree/styles | 宽画布+缩放/当前高亮+测试 | 正锚 `tests/mindmap-overlay.client.spec.tsx -t "offers zoom and fit controls in the graph header"`；负锚 `-t "keeps a tombstone node non-navigable"`；消费者=W2 树头展开与真机截图 |

合单判据：仅当两叶触碰集与构建闭包都不相交才合单；本计划 W1 三单各 1–2 文件，不合并。预算：W1 每单一次派发；连续两次空返先验工作区再重派；三次不清则编排者亲自完成并记升级原因。

### 3.1 目标-任务覆盖矩阵（5.1）

| 用户确认的草图/要求 | 承载孙任务 |
|---|---|
| 顶部收成一行，路径/浏览/打开/返回进 ⋯ | 1.1–1.5 |
| PDF 翻页/缩放/文本层同行 | 1.4 |
| 右侧文档根→父→当前→子完整树 | 2.1–2.4 |
| 节点关系/讨论两页 | 2.4 |
| fork 后不跳走 + 新节点入树 | 3.1–3.2、3.5 |
| 打开 fork 子会话自动展开血缘标签 | 3.3–3.4 |
| 脑图宽画布、缩放/适应、当前高亮 | 4.1–4.3 |
| 从树头“展开”直达当前文档 | 2.4、4.4 |
| 既有原选择器/拖放/PDF/边注/讨论/嵌套 fork 不回退 | 1.3、1.5、2.6、3.4、4.5 |

### 3.2 DoD 必答（5.11）

**问：本变更全部完成并全绿归档后，用户原话“上方内容太多了……fork 后右侧看不到节点关系”还会发生吗？**

**答：不会。** 证据是 W0 红与最终绿的同名断言：`tests/reading-view.client.spec.tsx -t "keeps the address input out of the initial reading chrome"`；`tests/reading-lineage.client.spec.tsx -t "lists a child whose quote is outside the viewport in the relationship tree"`（及父链/展开入口）；`tests/interaction-registration.client.spec.ts -t "keeps the reading view after a document fork instead of opening the child"`。真机证据：`/tmp/bq-w3-final-doc.png`（最终阅读视图：单行头部、根+真实 fork 新子会话+原会话、无返回提示、标题为文件名）、`/tmp/bq-w3-final-idle.png`（空闲分栏引导+中央打开文件）、`/tmp/bq-w3-child.png`（子会话 + 自动选中的血缘标签）、`/tmp/bq-w3-mindmap.png`（1120×660 画布、缩放/当前高亮）、`/tmp/bq-w3-forked2.png`（真实 PDF 片段 fork 后仍停留阅读、toast）。只有工程测试绿而症状测试红时，以症状测试为准。

### 3.3 跨变更一致性

`harden-lineage-e2e` 保持未归档。其 03-entry-regression 中“脑图真机凭据”与本变更的脑图重构后不再等同；W3 复核时须重拍或标注过期，不得以旧截图充当新证据。本变更不勾选旧变更的 03.6/03.7，也不归档旧变更。

## 四、台账

| 轮次 | 内容 | 凭据 | 结论 |
|------|------|------|------|
| W-1 | 现场审计 | `git status`：插件 UI 重写全部未提交；`openspec list`：harden-lineage-e2e 4/7、add-lineage-web-share 0/6 | 本变更新建，不复用旧账 |
| W0 基线 | typecheck/test | typecheck exit 0；84 文件 522 项通过 | 绿 |
| W0 真机现状 | Desktop CDP 截图 | `/tmp/bq-current-desktop.png`、`/tmp/bq-mindmap-current.png` | 三行头部；右栏平铺空态；脑图窄弹窗 |
| W0 症状红 | 新增 6 条用例 | `reading-view` 断言路径输入常驻失败（收到 `<input aria-label="文档路径">`）；`reading-lineage` 三条失败（视口外子节点、父链、展开入口缺失）；`interaction-registration` 断言 `runtime.opened` 收到 `['child-1']`；`mindmap-overlay` 无 zoomIn/zoomOut/fit 标签 | 红，符合预期；基线 522 绿为加红前时点 |
| W0 共享键 | locale 冻结 | `reading.more/menuAddress/copyPath/copiedPath/copyFailed/forkCreated/viewChild`、`lineage.treeTab/discussionTab/expand/documentRoot/unavailable/current`、`mindmap.action.zoomIn/zoomOut/fit/node.current/selector.label` | 已写入 zh/en；以 typecheck 复验 |
| W1 | 三个新文件叶并行 | Y1 `lineage-tree` 6 + 组件 6 项、Y2 header 11 项、Y3 脑图 31 项；typecheck exit 0 | 绿；消费者锚留 W2 |
| W2 | 共享面单写 + 真机 | `npm run typecheck` exit 0；W2 集成首绿 88/563，审修复后终值 87/569（见 W3）；`npm run build` exit 0；真机 `/tmp/bq-w3-reading4.png`、`/tmp/bq-w3-child.png`、`/tmp/bq-w3-mindmap.png`、`/tmp/bq-w3-selection2.png`、`/tmp/bq-w3-forked2.png` | 绿；文档 fork 留在阅读视图，toast 与新树节点出现；树点击自动选中血缘标签 |
| W3 r1 | 独立只读审问 | 审者报告：P1 树缩进反向、空 seed 使 URL 命令失效、切页丢树状态；P2 目录 seed 被当文档读、文档根返回不可用提示噪声、菜单/标签 a11y、脑图 fit 少减 padding、死 measure/viewport/focused 样式、冻结测试文件缺失、自动展开定时器未清理、文档行 no-op | 已修：披露槽补齐、request seed 身份（含空 seed）、树常挂载、seed-only 读取、根节点隐藏返回、dialog/tabpanel a11y、fit 内容盒、删除 measureTranscript/viewportChildren/死 CSS/locale、定时器随卸载清理、文档行 tooltip/禁用；新增负例与结构测试 |
| W3 r2 | 对 r1 修复的复查 | 审者报告：任务锚空转 3 处、`lineage.empty` 残留、`.bq-reading-browse` 死 CSS、`onSeedConsumed` 无生产消费者、空闲分栏仍显示返回提示、自动展开订阅未随卸载释放、breadcrumb 无生产者 | 已修：锚名按实际回填并探针命中（1/1/1/2/19 passed）；删死 locale/CSS/prop；`placeholder` 视为空闲；`pendingTabWaits` 随卸载释放；删除 breadcrumb 状态与人工测试 |
| W3 r3 | 对 r2 修复的终审 | 审者报告：seed/空请求中断加载会卡在“正在读取”、DoD 截图过时、台账 567 与实际不符、空闲分栏/返回上级缺守卫 | 已修：`showIdle` 收敛加载态 + 中断测试；`reading-launcher` 守卫空闲分栏；返回上级改为真实文档父边测试；最终截图 `/tmp/bq-w3-final-doc.png`、`/tmp/bq-w3-final-idle.png`；全量 87/568 |
| W3 r4 | 对 r3 修复的终验 | 审者报告仅 P3：store 注释与 `showIdle` 清空地址矛盾、seed/空请求在已就绪文档上也会清空、W2 计数为审后值 | 已修：`settleInterruptedLoad` 仅在加载中收敛，ready 文档保留（新增 seed/空请求保留测试）；注释与台账历史数更正；`npm run typecheck`、`npm test` 87/569、`npm run build` 全绿；P0–P2 frontier 空 |
| W4 fork UX | 对照草图 2 的 fork 会话 | 诊断：来源块 175px、协议前言/重复引用、会话标题与树标题泛化；改动：compact 一行来源（片段摘录+来源+文档名+定位）、首条消息投影为卡片+问题、新 fork 以片段为 durable title、树标题用实时标题/文件名；视觉对齐：血缘面板不再重复 tab 标题、当前节点书签化、被引原文用书籍衬线、右侧栏打开时来源行让出源标签/文档名但保留定位，卡片头保持单行；证据：header 76px、首条 `preamble=false`、卡片 93px、真机 `/tmp/bq-child-final3.png`、`/tmp/bq-final-child.png`（307px 来源行、定位可点）、`/tmp/bq-pdf-locate-deep.png`（定位跳到 PDF 第 52 页并选中片段）、`/tmp/bq-fork-new-reading.png`；全量 87/573、typecheck/build 绿 | 已完成；旧 fork 保留原标题（可按需补名） |
| W5 reading translation | 阅读视图译文节点 v1 | 已落地：头部翻译弹层（语言 + 实时模型目录）、文档×内容哈希×语言×模型的真实会话节点、PDF 浏览逐页自动补译（localStorage 单元去重、会话日志持久化）、右栏「译文」标签复用讨论槽、可拖拽分栏；真机 GLM-5.3 译出第 1/2/3 页，重开复用节点并跳过已译页；全量 88/581、typecheck/build 绿。限制：译文页的助手文本上插件划线浮层未出现（任意会话的助手文本同样只有 dsh 原生“引用文本”菜单），节点内的 fork 划线待补；译文页是可交互会话日志，不是草图里的文档式渲染 | v1 完成，剩余两项待裁 |
