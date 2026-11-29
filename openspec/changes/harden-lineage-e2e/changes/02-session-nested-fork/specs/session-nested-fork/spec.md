# Session nested fork spec

## ADDED Requirements

### Requirement: 会话内片段选区

会话 SHALL 对完整落在一条已渲染消息内的非空选区提供共享 quote-fork 浮层；跨消息、未知消息或消息外选区 MUST NOT 产生伪造 anchor。

#### Scenario: 选中一条消息内的片段

- **WHEN** 用户在一个 message row 内选择文本
- **THEN** 浮层显示原文与可选问题，并保留输入时的草稿

#### Scenario: 选中消息外文本

- **WHEN** 选区不属于任何已渲染消息
- **THEN** 不出现新的 fork 浮层

### Requirement: 嵌套子会话

确认 SHALL 创建同 cwd 的空子会话，首消息 MUST 携带 session source、messageId/seq/offset anchor、quote 和从 document root 到父 session 的完整链；不得调用 native fork。

#### Scenario: 从 quote-fork 子会话继续 fork

- **WHEN** 父会话已有创建边且用户确认片段
- **THEN** 新边以父 session 为 parentNode，首消息可重建完整父链并打开新子会话

#### Scenario: 父链不可用或成环

- **WHEN** 当前会话没有到 document root 的创建边或链成环
- **THEN** 显示失败并保留草稿，不创建子会话

### Requirement: 返回父会话

子会话的血缘导航 SHALL 通过 parentOf 打开其父 session，文档根之外不得猜测另一父节点。

#### Scenario: 从子子会话回父

- **WHEN** 用户在子子会话触发返回上级
- **THEN** 系统选中创建它的父会话
