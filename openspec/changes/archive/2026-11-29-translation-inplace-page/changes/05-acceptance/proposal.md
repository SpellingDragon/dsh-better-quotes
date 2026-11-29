# 05 验收

## 边界与依赖

- 依赖：01–04 的产物。
- 被依赖方：F3/F4。
- 接口面：直译锚测试文件、真机原型 runbook、故事板逐格表。
- 禁止事项：不以清单代替 spec；每条 MUST/MUST NOT 必须有会失败的断言（R36–R38）。

## 基线

直译锚首日红：`tests/reading-view.client.spec.tsx -t "in-place"`。
