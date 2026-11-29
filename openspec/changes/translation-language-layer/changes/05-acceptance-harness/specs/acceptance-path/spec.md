# 验收路径

## ADDED Requirements

### Requirement: 冻结路径

验收 SHALL 以 S1–S10、L1–L5 为唯一路径；每步 MUST 断言页码、可见正文、层标识与工具栏数量。

#### Scenario: 原文/译文同页

- **WHEN** 在 286 页切换语言层
- **THEN** 两侧都显示 286 且正文可见，只有一个工具栏/一个 overflow

#### Scenario: 循环

- **WHEN** 跑 L1–L5
- **THEN** 位置、层身份、模型与引用父级均不变，无重复译文层

#### Scenario: 干净首屏

- **WHEN** 开始验收
- **THEN** 只有一个译文层、零失败残渣、无旧模型节点
