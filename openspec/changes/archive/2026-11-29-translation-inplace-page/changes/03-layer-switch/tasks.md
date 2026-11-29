# 任务

- [x] 3.1 切层仅切覆盖，页卡节点身份不变 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "switch identity"
- [x] 3.2 切层后页高、版心、缩放与滚动位置不变 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "switch geometry"
- [x] 3.3 页文档译文路径退场：页表渲染与 folio 删除、`bq-pdf-badge` 与样式删除、译文层隐藏 T（文字层开关）并关闭文字层覆盖；文本文档保留段落流（边界见 design D4 勘误）—— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "switch retired"
- [x] 3.4 配图、表格、线条、页眉页脚与书自印页码不变、每页无第二个页码徽标 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "switch other elements"
- [x] 3.5 译文节点直接切换时重置模型 override 与暂停状态，不继承上一节点 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "node switch:" --reporter=verbose
- [x] 3.6 同页号换文档时定位文字层按 document/page/text 身份作废，旧 host 与投影不得跨文档残留；document 与 text 分别独立验证，页项缓存与原位几何随 text/kind 和 page 对象修订身份失效，页号变化由页卡重挂保证 —— 验证：npx vitest run tests/reading-pdf-live.client.spec.tsx

α⁺ 正锚：`tests/reading-view.client.spec.tsx -t "switch"`；α⁻ 负锚：切层不得新增/移除页卡元素；αᶜ 消费者锚：页头语言切换与译文树入口。
