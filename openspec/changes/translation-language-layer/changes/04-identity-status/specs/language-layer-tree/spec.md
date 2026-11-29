# 树与状态

## ADDED Requirements

### Requirement: 单一译文层

每个文档+语言 SHALL 只有一个译文层；模型 MUST 只作头部副信息，引擎会话 MUST NOT 进入文档树。

#### Scenario: 树只有一个译文层

- **WHEN** 文档存在译文
- **THEN** 树中只有一个“译文·中文”层，没有模型 id 或引擎会话

#### Scenario: 引用父级

- **WHEN** 原文层划线引用
- **THEN** 子节点挂文档根；译文层划线时挂译文层

### Requirement: 跨层状态

进度、失败、自动暂停 SHALL 在原文与译文两层都可见；配额错误 MUST 自动暂停并显示原因。

#### Scenario: 原文层看到失败

- **WHEN** 译文层发生配额失败并自动暂停
- **THEN** 原文层的状态 chip 显示失败/进度，切回译文层仍看到同一原因与重试

#### Scenario: 文案

- **WHEN** 用户划线引用
- **THEN** 浮层按钮为“引用此段”，不出现 quote-fork

### Requirement: 换模型提示

读者在译文层换模型后、索引记下新路由前，头部 SHALL 显示“下一批生效”。

#### Scenario: 刚换模型

- **WHEN** 读者在工具行的模型选择器里选了另一个模型
- **THEN** 选择器旁显示“下一批生效”，索引记下新路由后消失
