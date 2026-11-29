# 任务

- [x] 3.1 按 unit.page 分组，渲染与原页同宽/同边距/同页码的译文 sheet —— 验证：npx vitest run tests/translation-layer-render.spec.tsx -t geometry
- [x] 3.2 未译段原文先行、段首待译、左线；已译段原位替换 —— 验证：npx vitest run tests/translation-layer-render.spec.tsx -t source
- [x] 3.3 页宽/缩放/页号与原文共享；页高可增长 —— 验证：npx vitest run tests/translation-layer-render.spec.tsx -t shared
- [x] 3.4 页内/跨页锚点由 01 位置驱动，替换不跳 —— 验证：npx vitest run tests/translation-scroll.spec.ts
- [x] 3.5 真机 286 页同版心、无空白译文页 —— 验证：Desktop 9222 截图
- [x] 3.6 译文层上共用翻页控件移动译文流并记录位置【P1 回写】 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "shared page control"

α⁺ 正锚：`tests/translation-layer-render.spec.tsx`；α⁻ 负锚：页宽/页号不一致、空白待译；αᶜ 消费者锚：`ReadingView` 译文层 body。
