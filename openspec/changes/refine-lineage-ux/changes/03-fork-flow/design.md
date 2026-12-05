# Design — 03-fork-flow

## Context

`confirmQuoteFork` 解析文档源与锚点后调用 `createChild`；`createChild` 创建会话、写入首消息并 `ctx.uiWorkspace.openSession(childSessionId)`。`confirmSessionFork` 走同一路径。桥由 Host 写入，客户端通过 `createLineageBridgeSource` 的 watch/reload 响应；因此“新节点入树”不需要客户端伪造数据，只需在创建后触发一次重读并等待 Host 落盘。

## Goals / Non-Goals

**Goals:** 文档 fork 留在阅读视图；成功提示可查看；打开 fork 子会话时血缘标签自动出现；失败/busy 不谎报；会话 fork 仍进入子会话。

**Non-Goals:** 不改变首消息 envelope；不新增 fork 类型；不把新节点直接写进桥；不在会话 fork 时额外弹 toast（会话本身已是反馈）；不做多级撤销。

## Decisions

- **F1 创建结果。** `createChild` 返回 `childSessionId`，不再导航。`confirmQuoteFork` 返回 `{ childSessionId }`；`confirmSessionFork` 在创建后自行导航。
- **F2 文档 fork 留驻。** 阅读视图的 `confirm` 成功后：清草稿、`void bridge?.source.reload()`、显示 toast。toast 用 `Toast` 原语：`tone="success"`，文案 `reading.forkCreated` 带引号摘录（取片段前 32 字符并压缩空白），动作 `reading.viewChild` 调用 `openChild`，`holdMs` 不低于 6000；toast 状态以递增 key 区分连续创建。
- **F3 openChild。** `openChild(childSessionId)` = `ctx.uiWorkspace.openSession(childSessionId)` + `openLineageTab(childSessionId)`。树节点点击与 toast 共用它；树内点击仍直接进入会话，不额外弹 toast。
- **F4 自动展开标签。** `openTabIn` 对尚未 adopted 的会话静默 no-op。实现先做时序探针：在 `openSession` 后同一微任务调用一次；若真机/测试证明 no-op，则订阅 `ctx.uiSession.adapter.current`，在目标 id 出现后调用 `openTabIn`，并设有界超时（例如 2 秒）与一次性清理。失败只 `console.error` 诊断，不阻塞导航或创建。探针结论写入 ORCHESTRATION。
- **F5 会话 fork。** `confirmSessionFork` 成功后进入子会话（既有行为），随后自动展开血缘标签；不显示阅读视图 toast。失败由选区浮层原样报错。
- **F6 桥刷新。** 创建成功后触发一次 bridge source 重读；Host 尚未落盘时 watch 会在写入后再次触发。客户端不插入本地假节点；若真机发现秒级延迟，记录为可接受并复验无手势刷新，不改为客户端双写。
- **F7 失败与并发。** 现有 busy 守卫与错误路径不变：busy 时仍 reject，失败时不 toast、不 open、不清除错误所属草稿；重复创建由既有 guard 拦截。
- **F9 源信息单行。** 全屏子会话的 header 用 compact pin：片段摘录 + 来源 + 文档名 + 定位，完整引用留在首条消息卡片/嵌入讨论的 banner。
- **F10 首条消息投影。** userText 规则把协议前言、重复引用与 `<quote_fork_source>` 元数据覆盖为来源卡片，用户写在 envelope 后的问题保留；日志/模型可见文本不变。
- **F11 片段标题。** 新 fork 创建后以片段摘录 `session.rename` 写入 durable title；标题失败只记录，不阻断 fork；旧会话不改名。
- **F8 可访问性。** toast 动作可键盘聚焦；不抢正文选区；toast 消失后焦点留在阅读视图。

## Risks / Trade-offs

- [`openTabIn` 时机] 最大未知数。→ F4 探针先行，失败回退到“用户打开标签”的可接受边界，但必须如实记录，不能宣称自动展开已生效。
- [桥写入延迟] 新节点可能晚于 toast 出现数百毫秒。→ 依赖既有 watch；真机记录延迟，禁止本地伪节点。
- [toast 干扰阅读] → 置于底部居中、`holdMs` 有界、可被下一次操作覆盖；不遮挡正文选区浮层（z-index 低于选区浮层）。

## Migration Plan

纯客户端导航策略变化。回滚恢复 `createChild` 的 `openSession` 与无 toast；并不影响已创建消息或桥数据。
