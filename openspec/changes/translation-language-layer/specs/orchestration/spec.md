# 编排契约

## ADDED Requirements

### Requirement: 同一阅读面与语言层

系统 SHALL 以同一分页阅读面承载原文与译文两个语言层；语言切换 MUST 保留页码、缩放与阅读锚点，MUST NOT 重建页面、重载 PDF 或打开会话。

#### Scenario: 原文切译文同页

- **WHEN** 用户在原文第 286 页切换到译文层
- **THEN** 译文层显示第 286 页，页码、页宽、缩放不变，且不打开会话

#### Scenario: 译文切原文同页

- **WHEN** 用户在译文第 286 页返回原文层
- **THEN** 原文层显示第 286 页且正文可见，不重载 PDF

### Requirement: 冻结验收

实现 SHALL 以 `acceptance/interaction-checklist.md` 的 S1–S10、L1–L5 和 `design/interaction-storyboard.png` 为唯一验收基线；断言 MUST 使用页码、可见正文、层标识与工具栏数量，MUST NOT 用布尔状态、测试绿或堆数字代替。

#### Scenario: 布尔状态不得放行

- **WHEN** 某步只断言 `original: true` 或 `flow: false` 而未断言页码与正文
- **THEN** 该步验收不通过

#### Scenario: 旧计划不得回填

- **WHEN** 有人试图勾选或回填已归档的 `translation-reader-variant` 任务/specs
- **THEN** 视为违反本契约，应以新计划的验收项为准

### Requirement: 单一身份与跨层状态

每个文档+语言 SHALL 只有一个译文层；模型 MUST 只作头部副信息，MUST NOT 进入树标题；引擎会话 MUST NOT 进入文档树；进度、失败与自动暂停 SHALL 在两层可见。

#### Scenario: 树只有一个译文层

- **WHEN** 文档存在译文
- **THEN** 树中只有一个“译文·中文”层节点，模型与引擎会话不出现在文档树

#### Scenario: 引用按层归属

- **WHEN** 用户在原文层划线引用
- **THEN** 引用子节点挂文档根；在译文层划线时挂译文层
