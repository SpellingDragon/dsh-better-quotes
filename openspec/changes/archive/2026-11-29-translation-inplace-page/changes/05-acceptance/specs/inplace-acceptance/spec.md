# 原位验收

## ADDED Requirements

### Requirement: 直译锚

验收 SHALL 以用户原话的直译断言为第一锚，且该锚在实现前必须红。

#### Scenario: 首日红

- **WHEN** 实现开始前运行直译锚
- **THEN** 用例失败（当前为页表重排，非原位）
