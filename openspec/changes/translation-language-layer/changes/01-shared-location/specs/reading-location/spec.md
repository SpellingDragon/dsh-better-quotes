# 阅读位置

## ADDED Requirements

### Requirement: 语言层共享位置

系统 SHALL 以单一 `ReadingLocation` 共享原文与译文的页码与锚点；切换语言层 MUST 保留位置，MUST NOT 重载 PDF。

#### Scenario: 原文 286 切译文

- **WHEN** 原文在第 286 页切换到译文层
- **THEN** 译文层显示第 286 页且首个可见 unit 来自该页

#### Scenario: 译文 286 返回原文

- **WHEN** 译文在第 286 页返回原文层
- **THEN** 原文层显示第 286 页且正文可见，PDF 未重载

#### Scenario: 关文档再开

- **WHEN** 读者在第 286 页离开阅读视图后回来，或重新打开同一文档
- **THEN** 原文层回到第 286 页

#### Scenario: 三次往返

- **WHEN** 用户在 286 页原文↔译文往返三次
- **THEN** 每次页码与锚点一致，无会话打开
