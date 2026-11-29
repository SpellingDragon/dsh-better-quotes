# 设计

- 切层：`variant` 只控制 `InPlaceLayer` 与原文文字层的显隐；页卡元素、`goToPage`、缩放与滚动容器不变。
- 位置：同一滚动容器与页卡，切换后位置天然一致；`ReadingLocation` 仅记录 page。
- 退场：页文档的译文路径不再渲染独立页表（`bq-translation-page`/folio 删除）、`bq-pdf-badge` 删除、译文层隐藏 T 开关（文字层仅作用于原文）。勘误：文本文档无页几何，其译文保留单栏段落流（`TranslatedPages` 仅此用途）；原“全量移除”的表述以本条为准。
- 文字层身份：升级状态与 staged 节点按 `{pdfDocument, pageNumber, text}` 绑定；身份变化时渲染 plain 并同步移除旧 host，异步旧层不得回填。页项缓存按 page 对象身份分层，内层按 text/kind；`CardInPlace` geometry 身份同时按 document/page 对象/text/kind 失效；文档、页号或文本稳定时保留既有升级与缓存行为。
- α：正锚并入 `tests/reading-view.client.spec.tsx -t "switch"`（节点身份/页高/滚动不变）；负锚：切层不得新增/移除页卡；消费者锚：页头语言切换。
