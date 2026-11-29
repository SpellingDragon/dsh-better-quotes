# Live lineage spec

## ADDED Requirements

### Requirement: 桥变化自动可见

所有阅读/会话/来源钉消费者 SHALL 订阅当前桥快照，文件变化 MUST 触发完整重读；失败 MUST 显示错误而非沿用旧森林冒充最新状态。

#### Scenario: 首次空桥后写入

- **WHEN** 首次读取为空且 Host 随后写入新边
- **THEN** 已挂载消费者无需滚动或重新打开即可看到新边

### Requirement: 提交后测量

片段测量 SHALL 读取浏览器已提交 DOM；正文或桥变化 MUST 触发一次提交后重测。

#### Scenario: 正文与桥异步先后到达

- **WHEN** 桥在正文 render 前或后完成
- **THEN** 最终提交的正文被测量，列表不依赖额外滚动
