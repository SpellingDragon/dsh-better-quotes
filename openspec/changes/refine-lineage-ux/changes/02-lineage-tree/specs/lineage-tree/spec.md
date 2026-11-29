# lineage-tree spec

## ADDED Requirements

### Requirement: 关系树展示完整节点关系

关系树 SHALL 从 lineage bridge 派生文档根、祖先链、当前节点与后代；其行集合 MUST NOT 由片段是否位于当前视口决定。阅读视图 SHALL 显示文档根及全部后代；会话侧栏 SHALL 显示当前会话的祖先链与当前子树。

#### Scenario: 视口外子会话

- **WHEN** 文档有一个子会话，其片段锚点不在当前视口内
- **THEN** 关系树仍列出该子会话，同时边注可以只为视口内的锚点显示标记

#### Scenario: 嵌套链

- **WHEN** 当前会话由父会话的片段 fork 而来
- **THEN** 树显示文档根→父会话→当前会话的链，并在当前会话下显示其子会话

#### Scenario: 会话侧栏

- **WHEN** 用户在 fork 子会话中打开血缘标签
- **THEN** 标签显示该会话的祖先链与当前子树，不展开兄弟分支

### Requirement: 不可用节点保留并具名

墓碑节点 SHALL 保留标题与片段摘录、不可打开；stale 节点 SHALL 保留关系、不可定位；两者 MUST NOT 被静默丢弃。

#### Scenario: 墓碑

- **WHEN** 一个子会话已被删除但桥仍保留墓碑节点
- **THEN** 树显示该行并标注墓碑，点击不进入会话

#### Scenario: 失效锚

- **WHEN** 子会话的片段位置已无法定位
- **THEN** 树显示该行与 stale 提示，“定位”动作禁用

### Requirement: 节点导航与返回

树 SHALL 支持点击会话节点进入会话、点击文档根回到阅读视图、从当前节点返回上级；定位动作只对当前节点的直接子行、且位置已知时可用。

#### Scenario: 从树进入子会话

- **WHEN** 用户点击一个可打开的会话行
- **THEN** 系统进入该会话

#### Scenario: 从树回到文档

- **WHEN** 用户在会话血缘标签中点击文档根
- **THEN** 阅读视图打开该文档

### Requirement: 关系与讨论分页

阅读视图右侧 SHALL 提供“节点关系 / 讨论”两页；讨论页 SHALL 保留既有嵌入式子会话；切换页面 MUST NOT 丢失树状态。

#### Scenario: 讨论一行

- **WHEN** 用户点击树中直接子行的“讨论”
- **THEN** 右侧切到讨论页并嵌入该子会话，树仍保留在关系页

### Requirement: 树头部提供脑图入口

关系树头部 SHALL 暴露“展开”控件，并把当前文档根交给调用方；脑图 overlay 本身的行为由 `lineage-mindmap` 能力定义。

#### Scenario: 展开当前文档

- **WHEN** 用户点击关系树头部的“展开”
- **THEN** 调用方收到当前 rootDocumentId 并打开脑图 overlay
