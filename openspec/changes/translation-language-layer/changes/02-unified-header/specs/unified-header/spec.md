# 统一头部

## ADDED Requirements

### Requirement: 单一工具栏

头部 SHALL 由标题行与一条工具行组成，MUST 只有一个溢出菜单；语言切换 MUST 是唯一模式控制。

#### Scenario: 原文与译文同栏

- **WHEN** 用户在原文与译文层之间切换
- **THEN** 标题、页码、缩放位置不变，工具行不出现第二套头部或第二个 `⋯`

#### Scenario: 窄栏

- **WHEN** 阅读列宽 529px 且译文层激活
- **THEN** 标题完整显示，工具行内部换行，T/页码/缩放有可读标签
