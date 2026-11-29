# quote-fork-flow spec

## ADDED Requirements

### Requirement: 文档片段 fork 不离开阅读视图

文档片段的 quote-fork 成功后 SHALL 保持在阅读视图，MUST NOT 自动切换到子会话；新子会话 SHALL 经既有响应式桥进入关系树。

#### Scenario: 确认文档片段 fork

- **WHEN** 用户在阅读视图中确认一次文档片段的 quote-fork
- **THEN** 阅读视图仍显示原文档，关系树出现新的子会话节点，系统不打开子会话

### Requirement: 成功提示可查看

文档 fork 成功后 SHALL 显示成功提示，并提供“查看”动作；失败或 busy 时 MUST NOT 显示成功提示或打开子会话。

#### Scenario: 查看新子会话

- **WHEN** 用户点击成功提示中的“查看”
- **THEN** 系统打开该子会话，并自动展开其血缘标签

#### Scenario: fork 失败

- **WHEN** 创建会话或写入首消息失败
- **THEN** 原阅读视图与草稿保留，错误在原处报告，不出现成功提示

### Requirement: 打开 fork 子会话时展开血缘标签

从 toast、关系树或会话 fork 进入一个由 quote-fork 创建的子会话时，系统 SHALL 尝试自动展开该会话的血缘标签；自动展开失败 MUST NOT 阻塞进入会话。

#### Scenario: 会话 fork 后自动展开

- **WHEN** 用户在父会话中确认一次片段 fork 并进入子会话
- **THEN** 子会话激活后，右侧血缘标签被选中

#### Scenario: 普通会话导航

- **WHEN** 用户通过普通会话列表打开一个没有 lineage 关系的会话
- **THEN** 系统不会自动展开血缘标签
