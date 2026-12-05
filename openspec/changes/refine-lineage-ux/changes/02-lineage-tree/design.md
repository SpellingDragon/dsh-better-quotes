# Design — 02-lineage-tree

## Context

`LineagePanel` 当前接收 `ViewportChildRow[]`，由 `viewportChildren()` 用 DOM 测量结果与视口相交过滤；`LineageTab` 与阅读视图都用这一条路径。`LineageBridgeView` 已有 `childrenOf/treeOf/parentOf`，足以派生完整森林。边注 `Marginalia` 与定位动作确实需要视口测量，必须保留。

## Goals / Non-Goals

**Goals:** 完整关系树；阅读分栏两页；会话标签共享树；墓碑/stale 保留；确定性排序；不从视口决定行集合。

**Non-Goals:** 不改桥格式；不做树编辑；不为无根普通会话编造文档根；不把边注改成全量标记；不在树里渲染完整对话。

## Decisions

- **T1 纯模型。** `lineageTree(input)` 输出扁平的、已按深度排序的节点数组；输入为 rootDocumentId、currentNodeId、context（`document` | `session`）、三个 bridge 读面、标题回退与文档标题。模型不做 DOM 读取、不订阅、不写 store。
- **T2 链与子树。** 从当前节点沿 `parentOf` 上溯到文档根得到祖先链；`document` 上下文展示文档根及其全部后代，`session` 上下文展示“祖先链 + 当前会话子树”，不展开兄弟分支。上溯遇环或找不到文档根时返回具名不可用原因，UI 显示提示而不是空树。
- **T3 排序。** 子节点按锚点位置排序：session anchor 先 `seq` 再 `offsetHint`，document anchor 用 `offsetHint`；再按 bridge 写入顺序与 child id 稳定排序。比较器从 `viewport-children.ts` 抽到共享纯模块，边注与树共用，禁止复制第二份公式。
- **T4 不可用节点。** 墓碑保留标题与摘录、不可打开；stale 保留关系、不可定位；两者都显示具名提示。当前节点以 `aria-current` 标记；focus 的片段摘录可额外高亮。
- **T5 折叠。** 模型标出每个节点的默认折叠状态：当前链默认展开，当前节点的深层分支默认折叠，其他分支折叠；UI 维护展开集合。会话标签只渲染当前链与当前子树，避免一次铺开整片森林。
- **T6 阅读分栏两页。** `DiscussionPane` 负责“节点关系 / 讨论”标签状态；关系页渲染 `LineagePanel`，讨论页保留既有 `SessionProvider` + embedded conversation。点击行的“讨论”动作切到讨论页；切页不丢失树状态。
- **T7 注入读面。** `rootOf(nodeId)` 上溯并检测环；`titleOf(nodeId)` 先读桥节点标题再回退 session displayTitle；`openDocument(path)` 复用阅读 request；`openMindmap(rootDocumentId?)` 由 04 提供实现。阅读视图的 `measure` 只服务边注与直接子行定位；会话标签不测量转录，故不消费 `measure`。
- **T9 标题优先级。** 节点标题优先当前 `displayTitle`（会话）或文件名（文档），桥快照标题只在无实时标题（墓碑/离线）时兜底；`titleOf` 无生产消费者，已删除。
- **T8 会话标签。** `LineageTab` 用 `context: 'session'` 派生树，当前会话为 currentNodeId；文档根行点击调用 `openDocument` 回到阅读视图；无父链的普通会话显示“无血缘关系”的有界提示。

## Risks / Trade-offs

- [树很大] → 会话上下文只铺当前链+子树，深层默认折叠；不做性能承诺。
- [信息重复] 祖先链中的父会话与当前子树的节点可能都显示摘录。→ 这是关系语义的一部分；摘录只显示一行并截断。
- [视口定位语义] 树不再视口过滤，但“定位”只对当前节点的直接子行可用；其他行点击进入会话。→ UI 明确禁用并给出 stale/不可定位提示。
- [既有测试重写] `ViewportChildRow` 仍被边注和讨论使用，不能整体删除。→ 保留类型与模块，`LineagePanel` 改吃树；相关测试按新契约重写。

## Migration Plan

纯读模型切换。回滚恢复 `LineagePanel` 的行数组与 `viewportChildren` 过滤；桥与数据不变。
