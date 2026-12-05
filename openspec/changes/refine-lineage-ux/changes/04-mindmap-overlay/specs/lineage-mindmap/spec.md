# lineage-mindmap spec

## ADDED Requirements

### Requirement: 脑图是图形优先的宽画布

脑图 overlay SHALL 以宽画布呈现森林/树，节点包含标题与片段摘录，MUST NOT 以文档列表占据主视觉；多文档根 SHALL 提供头部选择。

#### Scenario: 打开脑图

- **WHEN** 用户打开脑图 overlay
- **THEN** 看到铺满画布的树、文档选择（多根时）与缩放控件，而不是窄弹窗里的文档列表分栏

### Requirement: 节点状态可辨识

文档根、当前会话、墓碑与 stale 边 SHALL 各有可辨识样式；当前会话 MUST 被高亮；stale 边 MUST 保持虚线并保留关系。

#### Scenario: 当前会话

- **WHEN** overlay 在某个 fork 子会话上打开
- **THEN** 该会话节点以强调样式高亮

#### Scenario: 失效关系

- **WHEN** 一个节点的锚点已失效
- **THEN** 其连线保持虚线，节点仍显示在关系图中

### Requirement: 缩放、适应与平移

overlay SHALL 提供放大/缩小/适应控制，并允许用户查看超出视口的树；缩放 MUST NOT 改变节点点击导航语义。

#### Scenario: 适应画布

- **WHEN** 用户点击“适应”
- **THEN** 整棵树缩放到可见范围内，节点仍可点击进入会话

### Requirement: 从关系树打开当前文档

关系树头部的“展开” SHALL 以当前文档根调用脑图；侧栏入口与快捷键 SHALL 继续可用并与树头入口共享同一打开状态。

#### Scenario: 树头展开

- **WHEN** 用户在阅读视图关系树头部点击“展开”
- **THEN** 脑图打开并选中当前文档，而不是切换关闭已打开的 overlay

#### Scenario: 侧栏入口

- **WHEN** 用户点击侧栏“血缘脑图”
- **THEN** 仍按既有 toggle 语义打开或关闭 overlay

### Requirement: 既有脑图能力保留

“开启分析”、刷新、关闭、空态与失败态 SHALL 保留；脑图读取桥的方式与 Host 数据 MUST NOT 改变。

#### Scenario: 分析

- **WHEN** 用户在脑图中点击“开启分析”
- **THEN** 既有分析会话创建流程与失败报告保持不变
