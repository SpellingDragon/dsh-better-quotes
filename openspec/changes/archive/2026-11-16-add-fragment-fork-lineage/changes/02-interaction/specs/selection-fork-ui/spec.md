## ADDED Requirements

### Requirement: 每次 quote-fork 恰一连续选区
selection-fork-ui SHALL 只接受单个连续选区作为一次 fragment quote。选区 MUST 恰含一个 range、MUST NOT collapsed、MUST NOT 为纯空白，且 MUST 完整落在观察根内。多段选区 MUST 被拒绝（多段靠多次 quote-fork），MUST NOT 合并为一次 quote-fork。偏移测量 MUST NOT 依赖布局矩形。

#### Scenario: 连续选区产生 fragment quote
- **WHEN** 用户在 reading view 内选中一段连续非空文本
- **THEN** 测量产出该段原文与其在渲染投影中的起止偏移，并据此调 01-data `captureDocumentAnchor`

#### Scenario: 多段选区被拒绝
- **WHEN** 选区含多个 range
- **THEN** 不产生 fragment quote、不出浮层，不调用创建路径

#### Scenario: 空或纯空白选区不出浮层
- **WHEN** 选区 collapsed 或选中内容仅含空白
- **THEN** 不出浮层，不产生 fragment quote

#### Scenario: 跨界选区被拒绝
- **WHEN** 选区起点或终点落在观察根之外
- **THEN** 测量返回空结果，不出浮层

### Requirement: 选区浮层带可选问题
selection-fork-ui SHALL 在有效选区后呈现浮层，显示 fragment quote 原文预览与一个**可选**问题输入，并提供确定与取消。问题为空 SHALL 仍可创建 quote-fork。浮层组件 MUST 只经 props 取数据与回调，MUST NOT 拿 ctx，文案 MUST 全走 `t`。

#### Scenario: 浮层显示引用与问题输入
- **WHEN** 有效选区产生
- **THEN** 浮层呈现 fragment quote 原文、问题输入、确定与取消

#### Scenario: 无问题也可创建
- **WHEN** 用户不填问题直接确定
- **THEN** 创建请求的 question 为空，quote-fork 仍被创建并发起

#### Scenario: 取消清除选区不创建
- **WHEN** 用户取消浮层
- **THEN** 选区草稿与划线被清除，创建路径未被调用

### Requirement: 确定即 client 创建并立即发起 quote-fork
selection-fork-ui 的确定 SHALL 是一次「创建并发起」操作（D14）：client 经 `ctx.sessions.create` 建空子会话、首条消息 = 01-data `formatLineageMetadata` 的 `<quote_fork_source>` envelope（内含 fragment quote 与 lineage metadata）+ 可选问题、经 `sessions.using(...).prompt(...,'queue')` 立即发起，随后 SHALL 经 `ctx.uiWorkspace.openSession(childSessionId)` 进入子会话。本片 MUST NOT 调用 native `ctx.sessions.fork`（D6 轻量）。`recordFork` 归 01-data Host（监听首条消息 metadata），本片 MUST NOT 调写方法。`parentChain` MUST 由 01-data `buildParentChain` 构建，envelope 格式 MUST 消费 01-data `formatLineageMetadata`（不自建）。创建失败 MUST 保留选区与问题、可见报告（`role="alert"`）、MUST NOT 导航、MUST NOT 发布 partial 状态。一次创建未 settle 前重复确定 MUST NOT 产生第二个 quote-fork。

#### Scenario: 确定创建子会话并进入
- **WHEN** 用户在浮层确定
- **THEN** `ctx.sessions.create` 被调用一次且首条消息经 prompt 发起，成功后 `ctx.uiWorkspace.openSession` 收到返回的 childSessionId，选区/问题/划线被清除

#### Scenario: 经 sessions.create 而非 native fork
- **WHEN** 一次 quote-fork 确定被处理
- **THEN** 子会话经 `ctx.sessions.create` 建立，`ctx.sessions.fork` 未被调用

#### Scenario: 创建失败保留选区并报告
- **WHEN** `ctx.sessions.create` 或首条消息发起返回失败
- **THEN** 浮层保留 fragment quote 与问题、呈现 locale-owned 失败提示，不导航、不清划线

#### Scenario: 进行中重复确定不产生第二个 quote-fork
- **WHEN** 一次创建尚未 settle 时用户再次确定
- **THEN** 创建路径只被调用一次，进入会话只发生一次

### Requirement: Highlight 用 CSS Custom Highlight API 且可卸净
selection-fork-ui SHALL 用 CSS Custom Highlight API 呈现 fragment quote 的 Highlight（命名 highlight + `::highlight()` 规则，颜色只用 `--dsw-*` token）。disposer MUST 只删除自己创建的 highlight key，MUST NOT 清空整个注册表。API 不可用时 SHALL 明示降级（locale-owned 提示），且 MUST NOT 影响 quote-fork 创建与 lineage 关系。

#### Scenario: 选区划线
- **WHEN** 有效选区产生且浏览器支持该 API
- **THEN** 一个命名 highlight 被写入 `CSS.highlights`，覆盖该选区 range

#### Scenario: 卸载只清除自己的划线
- **WHEN** 浮层关闭或插件 dispose
- **THEN** 只有本片创建的 highlight key 被删除，其他 key 保留

#### Scenario: 不支持时明示降级
- **WHEN** 浏览器不提供 `Highlight` 或 `CSS.highlights`
- **THEN** reading view 呈现 locale-owned 降级提示，不抛错，quote-fork 仍可创建

### Requirement: 会话转录片段选区产出 session anchor
selection-fork-ui SHALL 支持会话转录内的 fragment quote：选区 MUST 完整落在一个已渲染消息元素（`[data-chat-node-key]`）内，消息身份 SHALL 经现有 `collectCandidates` 投影取 `messageId` 与 `seq`，anchor SHALL 由 01-data `captureSessionAnchor` 产出。元素或候选缺失 MUST fail closed（不出浮层、不抛错），MUST NOT 猜测消息身份。

#### Scenario: 消息内选区产出 session anchor
- **WHEN** 用户在一条已渲染消息内选中连续文本
- **THEN** 产出含 `messageId`、`seq`、`exact`、`offsetHint` 的 session anchor，浮层可确定创建 quote-fork

#### Scenario: 消息未渲染时 fail closed
- **WHEN** 选区不在任何 `[data-chat-node-key]` 元素内，或该元素无对应候选
- **THEN** 不出浮层、不抛错、不产生 anchor

### Requirement: 选区观察可卸净且不引入订阅机械
selection-fork-ui SHALL 以自有 DOM 观察（`selectionchange` / `pointerup` / `keyup`）驱动选区，并 SHALL 返回卸净全部监听器的 disposer。MUST NOT import 或复制 ui-chat 内部未导出的 `useTextInteraction`。MUST NOT 引入 `useSyncExternalStore`、手工 subscribe 接线，或把外部快照镜像进 local state 或第二个 store。

#### Scenario: 观察根内选区变化触发回调
- **WHEN** 观察根内发生选区变化
- **THEN** 回调收到该选区的测量结果

#### Scenario: dispose 卸净监听器
- **WHEN** 观察被 dispose
- **THEN** 后续选区变化不再触发回调，无残留监听器

#### Scenario: 观察根外选区不触发
- **WHEN** 选区发生在观察根之外
- **THEN** 回调不被触发

### Requirement: quote-fork 首条消息转录卡片
selection-fork-ui SHALL 为 quote-fork 子会话首条消息的 `<quote_fork_source>` envelope 提供转录卡片：经 `ctx.uiConversation.userText.register` 注册识别规则（消费 01-data `parseLineageMetadata`），并经 `conversation.user.text.node` keyed slot 渲染 fragment quote 原文与来源链接（document 来源打开 reading view，session 来源经 `openSession` 打开父会话）。规则与卡片 MUST 镜像既有 bundle 卡片范式且 MUST 与既有 `betterQuoteBundle` 规则并存（id/key 不同）。无 envelope 的普通用户文本 MUST NOT 被本规则改变。卡片文案 MUST 走 `t`，颜色 MUST 只用 `--dsw-*` token。

#### Scenario: 转录卡片渲染 quote 与来源链接
- **WHEN** 一条 quote-fork 子会话首条消息含 `<quote_fork_source>` envelope
- **THEN** 转录呈现卡片，含 fragment quote 原文与可点击的来源链接

#### Scenario: 无 envelope 普通用户文本不变
- **WHEN** 一条普通用户消息不含 `<quote_fork_source>` envelope
- **THEN** 本规则不匹配，该消息按既有路径渲染，不被卡片接管

#### Scenario: 卡片与规则经公共面注册
- **WHEN** 本片注册生效
- **THEN** `uiConversation.userText` 含本片规则、`conversation.user.text.node` 含本片 keyed 卡片，既有 bundle 卡片注册不变

### Requirement: 与既有 message quote 并存
selection-fork-ui MUST NOT 改变现有 message quote、转发、bundle 卡片与 assistant action 的行为。移除本片注册后，既有路径 SHALL 与基线零 diff。

#### Scenario: 既有引用与转发路径不变
- **WHEN** 本片注册生效
- **THEN** 既有 quotes tab、bundle 卡片、assistant action 与转发 verb 的注册与行为断言全部保持通过

### Requirement: 子会话来源段钉住
selection-fork-ui SHALL 为 quote-fork 子会话提供来源段钉住（D16.3）：子会话顶部呈现来源片段（fragment quote）+ 文档出处，并可一键回文档 / 定位原文。来源数据 SHALL 经 `parentOf(sessionId)` 取创建边（`quote` / `anchor` / `parentNode` / `rootDocumentId`），显示路径经 `treeOf(rootDocumentId).root.path`。全屏子会话 SHALL 经 `conversation.session.header.actions` slot（list，逐项叠加）贡献紧凑 pin，与内建 ui-subagent 注册在 `conversation.session.header.lineage` 的 subagent 面包屑并存（勘误：原定 `conversation.session.header.lineage` 为 single slot 且已被该面包屑占用，同 priority 0 二次注册使整个插件激活失败）；嵌入子会话 SHALL 由讨论 pane 顶部 plugin-owned banner 承载（embedded factory 不含 session header）。`parentOf` 返回 undefined（非 quote-fork 子会话）时 MUST NOT 渲染 pin。一键回文档 SHALL 经 `openDocument` + `selectPanel`，定位原文 SHALL 复用既有 locate 路径；session 来源 SHALL 经 `openSession(parentSessionId)` 返回。全屏与嵌入 SHALL 共用同一展示组件（compact / banner 两 variant）。

#### Scenario: 子会话顶部钉住来源段与出处
- **WHEN** 用户打开一个 quote-fork 子会话（全屏或嵌入）
- **THEN** 顶部呈现来源 fragment quote 与文档出处，并提供一键回文档 / 定位原文

#### Scenario: 非 quote-fork 会话不渲染 pin
- **WHEN** 一个会话的 `parentOf` 返回 undefined
- **THEN** 不渲染来源 pin，不猜测来源

#### Scenario: 一键回文档并定位原文
- **WHEN** 用户点击来源 pin 的回文档 / 定位动作
- **THEN** reading view 打开来源文档并滚动到该 fragment 的 anchor 位置

#### Scenario: 来源 pin 经真实注册面
- **WHEN** 本片注册生效
- **THEN** `conversation.session.header.actions` 含本片 compact pin 贡献，`conversation.session.header.lineage` 仍只含内建 subagent 面包屑贡献，嵌入讨论 pane 含 banner，二者共用同一展示组件