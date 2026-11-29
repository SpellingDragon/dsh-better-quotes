# 任务

- [x] 4.1 树只保留一个译文层行；引擎会话不进文档树 —— 验证：npx vitest run tests/lineage-tree.spec.ts tests/interaction-registration.client.spec.ts -t "one translation layer|creates one engine session"
- [x] 4.2 模型只显示 catalog display name，进头部不进树标题 —— 验证：npx vitest run tests/reading-view.client.spec.tsx tests/lineage-tree.spec.ts -t "model names only|switches the engine route|one translation layer"
- [x] 4.3 引用按层挂父级；文案“引用此段”；浮层层标签 —— 验证：npx vitest run tests/translation-fork.client.spec.tsx tests/lineage-tree.spec.ts -t "names the layer a quotation|under its layer|under its translation row"
- [x] 4.4 进度/失败/自动暂停在两层可见；匹配同一状态源 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "failed translation|engine reason|pauses"
- [x] 4.6 换模型后显示“下一批生效”，索引记下新路由后消失【P1 回写】 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "variant header|follows the route"
- [x] 4.5 清理测试残留与旧多模型节点；干净首屏 —— 验证：Desktop 9222 树行清单与截图

α⁺ 正锚：`tests/language-layer-tree.spec.ts`；α⁻ 负锚：第二译文层、模型进标题、引用错父、状态只在单层；αᶜ 消费者锚：`ReadingView` 树/状态与 `interaction` 注入面。
