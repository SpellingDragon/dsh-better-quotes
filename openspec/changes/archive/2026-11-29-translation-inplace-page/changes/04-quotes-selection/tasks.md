# 任务

- [x] 4.1 覆盖文字可选中、可引用、锚挂译文层 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "in-place quote"
- [x] 4.2 未译段选区归原文层 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "in-place source quote"
- [x] 4.3 覆盖后原文离开投影、覆盖矩形不进入投影 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "in-place projection"
- [x] 4.4 投影只删除实际绘制行框的源区间，未覆盖的边距/窄行保持可引用；投影部件直接携带源偏移，先按源偏移规范化乱序 unit，重叠时后区间只取尾部，重复文本不得反查定位 —— 验证：npx vitest run tests/inplace-pages.client.spec.tsx -t "in-place projection: only the drawn line ranges|projection: translated and original units stay in source order" --reporter=verbose
- [x] 4.5 已绘译文块与补丁必须位于后续原文切片之上并接管指针，未覆盖原文仍可选取；无 placed 时各切片按 unit 源序命中，前缀停在下 unit 行框顶部，同一 gap 内多个可交互切片按源序等分，重复尾文本按源偏移从覆盖块下界开始命中，跨带 unit 按实际行框分别定位，无 unit 原文使用 sourceLines 真实几何，反向源序无可用 gap 时不分配交互带，最终交互切片做矩形碰撞检查，关闭被遮住的前切片并保留后切片可选 —— 验证：npx vitest run tests/inplace-render.client.spec.tsx -t "pointer:" --reporter=verbose

α⁺ 正锚：`tests/reading-view.client.spec.tsx -t "in-place"`；α⁻ 负锚：覆盖矩形不入投影；αᶜ 消费者锚：划线浮层与引用提交真实路径。
