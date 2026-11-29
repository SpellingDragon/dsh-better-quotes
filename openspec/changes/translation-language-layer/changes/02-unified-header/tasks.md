# 任务

- [x] 2.1 把 `原文｜译文` 分段切换放入标题行，切换只改 layer —— 验证：npx vitest run tests/reading-header.client.spec.tsx -t layer
- [x] 2.2 合并 PDF 控件与译文模型/状态/暂停/失败到同一工具行，只留一个 `⋯` —— 验证：npx vitest run tests/reading-header.client.spec.tsx -t toolbar
- [x] 2.3 T/页码/缩放加 aria/tooltip；键盘切层与暂停 —— 验证：npx vitest run tests/reading-header.client.spec.tsx -t "cannot see|arrow keys"
- [x] 2.4 真机 529px 标题完整、工具行不溢出 —— 验证：Desktop 9222 截图与宽度实测

α⁺ 正锚：`tests/reading-header.client.spec.tsx`；α⁻ 负锚：双 overflow、无标签 T、窄栏溢出；αᶜ 消费者锚：`ReadingView` 头部 props。
