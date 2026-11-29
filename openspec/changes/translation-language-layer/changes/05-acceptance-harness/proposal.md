# 05 冻结验收与路径测试

## 为什么

此前用布尔状态、单视图截图和测试绿代替用户路径，导致空白原文、位置丢失、双 ⋯ 等通过验收。

## 做什么

- 冻结 `acceptance/interaction-checklist.md` 与 `design/interaction-storyboard.png` 为唯一验收。
- 为 S1–S10、L1–L5 建路径测试/夹具；清洗测试残留。
- 真实机 9222 逐步截图；断言页码/正文/层/工具栏数量。
- 防 flaky：首击有效、keydown+keyup、目录稳定、录制失败夹具。

## 边界与依赖

- 依赖：01–04 的接口与状态。
- 被依赖方：F3 验收。
- 接口面：`tests/acceptance-path.*`、clean fixture、runbook。
- 禁止：改产品代码；用真实配额/网络做验收；以测试绿替代路径。

## 验收

S1–S10、L1–L5 全绿；干净首屏；每条断言附页码/正文/层/工具栏。
