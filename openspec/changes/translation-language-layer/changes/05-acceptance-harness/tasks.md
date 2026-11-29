# 任务

- [x] 5.1 清洗夹具到一译文层/零失败；冻结 checklist/故事板随变更保存 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "clean:"
- [x] 5.2 为 S1–S10 建路径断言：页码/正文/层/header/overflow/树行 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "steps:"
- [x] 5.3 L1–L5 回路：原↔译×3、暂停↔继续×2、模型 A→B→A、引用取消/Esc/跨段×3 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "loops:"
- [x] 5.4 真机 9222 runbook：逐步截图，首击/键盘/浮层真实命中 —— 验证：Desktop 9222 截图与页码/unit 记录

α⁺ 正锚：`tests/acceptance-path.spec.ts`；α⁻ 负锚：布尔状态、双 overflow、位置丢失、干净状态破坏；αᶜ 消费者锚：真机 runbook 生产入口。
