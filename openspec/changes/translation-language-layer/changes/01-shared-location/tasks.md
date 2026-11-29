# 任务

- [x] 1.1 在 reading store 增 `ReadingLocation`、`layer`、`setLocation`、`switchLayer` —— 验证：npx vitest run tests/reading-location.spec.ts -t store
- [x] 1.2 原文/译文层切换读写同一位置，PDF 按 page 跳转、文本按 unit/offset —— 验证：npx vitest run tests/reading-location.spec.ts -t switch
- [x] 1.3 树译文层入口与返回原文使用当前层位置；PDF lease 保留 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "recorded paragraph|tree row at the page|recorded page back again"
- [x] 1.4 真机 286↔286 三次往返 —— 验证：Desktop 9222 截图与页码记录
- [x] 1.5 在面板重挂与同文档重载后放回记录页【P1 回写】 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "recorded page when"

α⁺ 正锚：`tests/reading-location.spec.ts` 点名；α⁻ 负锚：越界 page/unit、无位置；αᶜ 消费者锚：`ReadingView` 语言切换与树入口。
