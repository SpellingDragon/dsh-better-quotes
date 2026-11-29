# Design — refine-lineage-ux

## Context

当前状态（2026-11-21 实测）：

- 阅读视图顶部三行：`阅读视图 + 路径 + 返回会话` / `路径输入 + 浏览文件 + 打开` / PDF `‹ 1/733 › · − 100% + · T 划词文本层`。
- 右栏 `LineagePanel` 只消费 `viewportChildren()`：子会话的片段锚点必须与视口相交才列出；文档根、父会话和视口外的子会话都不显示。
- 会话右栏已有 `better-quotes-lineage` 标签类型，但 fork 后不会自动展开；该标签同样只列视口内子会话。
- 脑图 overlay 已存在，实测是约 600px 宽的窄弹窗：左侧文档列表、右侧极简树，无缩放/适应控件；与草图 4 的宽画布图形差距明显。
- `createChild()` 创建并 prompt 后无条件 `ctx.uiWorkspace.openSession(childSessionId)`，文档 fork 也直接把读者带离子会话。

## Goals / Non-Goals

**Goals:** 让用户在阅读时顶部只看到一行；让 fork 后的节点关系在右侧一眼可见并可导航；让脑图成为关系树的全局视图；保留所有既有获取、选择、讨论与错误路径。

**Non-Goals:** 不改 Host、session 格式、registry truth、桥文件格式或 quote-fork 首消息协议；不新增内容源；不做图片区域选择；不做多文档合并视图；不做树编辑（重命名/删除/移动）；不引入新的持久化；不在本变更归档 `harden-lineage-e2e`。

## Decisions

- **D1 症状优先。** 验收第一行是用户原话的两个场景：阅读视图顶部只有一行；文档 fork 后不离开文档即可在右侧看到新节点及其父子关系。两条症状测试在 W0 写入并红，修复后转绿；工程目标只能追加。
- **D2 子域表。**

| # | 子域 | spec 能力 | 一句话边界 | 外部依赖 |
|---|------|-----------|------------|----------|
| 01 | slim-reading-header | reading-chrome | 只改阅读视图顶部 chrome；不改内容读取 | 既有 PDF reader、原生选择器、clipboard |
| 02 | lineage-tree | lineage-tree | 树模型与两处分栏展示；只读派生，不写桥 | lineage bridge、session catalog、Right Sidebar 标签 |
| 03 | fork-flow | quote-fork-flow | 创建后的导航与提示；不改首消息 truth | `sessions.create/using`、`sidebarRight.openTabIn`、`Toast` |
| 04 | mindmap-overlay | lineage-mindmap | 既有 overlay 的图形化与入口；复用既有 store/分析 | mindmap store、tidy-tree、`shell.overlay` |

- **D3 波次表（仅汇报；解锁以依赖落地并通过验证为准）。**

| 波次 | 内容 | 解锁条件 |
|------|------|----------|
| W0 | 四条症状/入口测试先写先红；共享接口冻结 | 基线 522 全绿已记录 |
| W1 | 三个不相交叶并行：树模型+组件、单行头部组件、脑图画布 | W0 红证据入账；叶触碰集不相交 |
| W2 | 编排者单写共享面：ReadingView、DiscussionPane、LineagePanel、interaction、index、locale、styles、fixture | W1 产物可 import 且各自测试绿 |
| W3 | 全量门禁、真机 E2E、独立只读审问、DoD | W2 集成绿 |

- **D4 合并规则。** 共享文件由编排者单写：`src/client/interaction.ts`、`src/client/index.ts`、`src/client/reading/ReadingView.tsx`、`src/client/reading/DiscussionPane.tsx`、`src/client/panel/LineagePanel.tsx`、`src/client/locales.interaction.ts`、`src/client/styles.interaction.ts`、`tests/interaction-fixture.client.ts`。可并行的新文件叶：`panel/lineage-tree.ts`、`panel/LineageTree.tsx`、`reading/ReadingHeader.tsx`、脑图域文件。代理禁 commit/checkout/改包管理；过程截图落 `/tmp`，不入库。
- **D5 三级验收。** 叶=冻结的正锚、负锚、消费者锚均复跑且 exit 0（非空转）；域=子变更 spec 的全部场景映射到测试或真机证据；变更=症状红转绿、全量 `npm test`/`typecheck`/`build` 绿、独立审者 frontier 空。
- **D6 树模型单一真相。** 树只从 `LineageBridgeView` 的 `childrenOf/treeOf/parentOf` 派生，不建第二份节点 store、不写回桥。排序复用既有锚点位置键：session anchor 先 `seq` 再 `offsetHint`，document anchor 用 `offsetHint`，再按 bridge 写入顺序与 child id 稳定排序。阅读视图显示文档根 + 全部后代；会话标签显示“文档根→…→当前会话”链 + 当前会话子树（兄弟分支不展开），深层默认折叠，仅展开当前链。墓碑与 stale 行保留并标注，不因不可打开而消失。
- **D7 单行头部。** `ReadingHeader` 是纯展示组件；标题取地址的 basename/URL host，完整地址在菜单与 tooltip；路径/URL 输入只在溢出菜单内出现。PDF 控件作为 `pdfControls` 插槽放进同一行，不再渲染第二行 bar。`pathInput` 的 seed 到达时自动打开菜单并聚焦输入。原生选择器、拖放、返回与复制路径能力不变。
- **D8 fork 导航分流。** 文档 fork：创建成功后不 `openSession`，显示 `Toast`（含“查看”），新节点由桥 watch 自动入树；`查看` 调用 `openChild`（打开会话 + 展开血缘标签）。会话 fork：保持进入子会话，并在目标会话可用后自动展开血缘标签。自动展开使用 `ctx.sidebarRight.openTabIn(childSessionId, LINEAGE_TAB_ID)`；该 API 对未 adopted 的会话静默无效，因此实现要在 `uiSession.adapter.current` 切到目标后触发（有界重试），失败只记诊断、不阻塞创建。被拒绝方案：fork 后一律不跳转（会话 fork 失去上下文）、用定时轮询桥来“假装”即时入树。
- **D9 脑图图形化。** 复用既有 `MindmapStore`、`MindmapGraph`、`tidy-tree` 与 `openAnalysis`；把“文档列表+窄树”改为宽画布：头部有文档选择（多根时）、缩放/适应/关闭、分析/刷新；画布节点显示标题与片段摘录，当前会话高亮，stale 边保持虚线；点击节点进入会话并关闭 overlay。缩放/适应用容器 transform，大图用滚动平移；不新写布局算法。入口：关系树头部“展开”调用 `summon(rootDocumentId)`，与侧栏入口、快捷键共用同一 store 与命令。
- **D10 共享接口冻结（W0）。** `ReadingViewInjected` 新增 `openChild(childId)`、`openMindmap(rootId?)`、`confirmQuoteFork(): Promise<ChildForkResult>`；`LineagePanelInjected` 新增 `rootOf(nodeId)`、`titleOf(nodeId)`、`openDocument(path)`、`openMindmap(rootId?)`；`registerMindmap` 返回 `{ dispose, summon }`。子叶只依赖这些签名，不互相 import 实现。

## Risks / Trade-offs

- [`openTabIn` 时机] 子会话 store 未 adopted 时静默 no-op。→ W1 先做时序探针（单测 mock + 真机），实现“切到目标后触发 + 有界等待”，失败不阻塞 fork。
- [共享文件并发冲突] ReadingView/interaction/locale/styles 被四个域同时需要。→ D4 单写；W1 只做新文件，W2 才动共享面。
- [树规模] 一个文档可能有大量子会话。→ 会话标签只渲染当前链+子树；深层默认折叠；不做“全森林一次铺开”的性能承诺。
- [头部窄宽溢出] 单行放下标题+PDF 控件。→ 标题可截断、控件 `flex:none`、菜单收纳次级操作；真机 1280/1440 宽度各验一次。
- [脑图视觉升级扩大面积] → 只改表现层与入口，store/导航/分析语义不变；行为测试先红后绿，视觉以真机截图对照草图 4。

## Migration Plan

纯客户端 UI 演进，无持久化迁移。回滚只移除新组件与自动展开接线，保留既有树/桥/脑图 store；旧标签、桥文件与 quote-fork 消息继续可读。阅读视图的既有边注、讨论与 PDF 渲染路径不变。
