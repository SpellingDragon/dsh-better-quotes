# 核心场景交互泳道图

下图中的每条竖线对应一个参与者；实线为调用或写操作，虚线为可见结果。文档 fork 与会话嵌套 fork 最终汇入同一空子会话首消息协议。

```mermaid
sequenceDiagram
  autonumber
  actor U as 用户
  participant R as 阅读视图 / 会话浮层
  participant C as Client 交互注册层
  participant S as 子会话与持久化日志
  participant H as Host lineage observer / registry
  participant B as 血缘桥文件与 watch
  participant M as 脑图 / 分析会话

  U->>R: 打开文档，选中片段，填写可选问题并确认
  R->>C: confirmQuoteFork(renderedText, selection, question)
  C->>C: 计算 source hash + TextQuoteSelector
  C->>S: sessions.create(cwd=当前阅读根)
  C->>S: 首条 prompt(queue)：quote + lineage envelope + question
  S-->>H: session/event: user/message
  H->>H: 解析 envelope，派生 edge，幂等 recordFork
  H->>B: 按 registry 森林重写 lineage.json
  B-->>C: workspaceFiles.changes 通知
  C->>C: 单 flight 重读并发布 LineageBridgeState
  C-->>R: 快照更新
  R->>R: DOM commit 后测量可见片段
  R-->>U: 右侧子会话行 + 边注，无需额外滚动

  U->>R: 点击“讨论”
  R->>C: discussChild(childSessionId)
  C->>S: retain 子会话
  C-->>R: SessionProvider + 共享 Conversation
  R-->>U: 文档保持可见，右侧显示引用横幅与子会话讨论

  U->>R: 打开子会话
  R->>C: jumpToChild(childSessionId)
  C->>S: uiWorkspace.openSession
  S-->>U: 全屏子会话顶部显示来源钉
  U->>S: 点击来源文档
  S->>C: openDocument(documentPath)
  C-->>R: 回到原阅读视图

  U->>R: 在 quote-fork 子会话的一条消息内选择片段并确认
  R->>C: confirmSessionFork(sessionId, sessionAnchor, quote, question)
  C->>B: 读取当前桥并沿 parentOf 回溯 root→parent
  B-->>C: 完整父链；orphan/cycle 则失败且不建会话
  C->>S: sessions.create(cwd=父会话根)
  C->>S: 新首消息：session source + anchor + parentChain + quote
  S-->>H: 同一 session/event 观察路径
  H->>B: 写入 parent=session 的嵌套边
  B-->>R: 血缘页与脑图出现子子会话
  U->>R: 返回上级
  R->>C: backToParent(childSessionId)
  C->>S: openSession(parentSessionId)
  S-->>U: 回到创建它的父会话

  U->>M: 打开血缘脑图
  M->>B: 读取森林并绘制 document/session 严格树
  U->>M: 点击 session 节点
  M->>S: 关闭 overlay 并打开对应会话
  U->>M: 点击“开启分析”
  M->>C: /lineage-analyze <rootDocumentId>
  C->>H: 导出 registry YAML 快照与只读会话索引
  H->>S: attachments.saveFile(lineage-analyze-snapshot.yaml)
  H->>S: agents.create + followup(file attachment)
  S-->>U: 分析会话已开启；模型凭据失败单独报告，不改变附件与血缘事实
```
