# 任务

- [x] 1.1 导出逐 item 几何（纯函数；缓存归消费方按 (document,page) 记忆化） —— 验证：npx vitest run tests/inplace-geometry.spec.ts -t blocks
- [x] 1.2 由 unit 区间求逐行行框（含跨行多矩形与行字号） —— 验证：npx vitest run tests/inplace-geometry.spec.ts -t unit
- [x] 1.3 未对齐页面回退为空表 —— 验证：npx vitest run tests/inplace-geometry.spec.ts -t fallback
- [x] 1.4 版式分段与单元规划：按几何段落切分（边距不入段、复杂版式页不出单元），单元带源区间与行框 —— 验证：npx vitest run tests/translation-model.spec.ts -t "plan: a PDF plans one unit per layout segment"
- [x] 1.5 不可干净切段的页回退整页块 —— 验证：npx vitest run tests/translation-model.spec.ts -t "plan: a page that does not segment cleanly"
- [x] 1.6 非单栏正文页不出单元 —— 验证：npx vitest run tests/translation-model.spec.ts -t "plan: a page that is not prose"
- [x] 1.7 页边距的页眉/页脚不入任何单元（段与回退块两档） —— 验证：npx vitest run tests/translation-model.spec.ts -t "fallback blocks subtract"
- [x] 1.8 行框携带精确源区间，同基线 run 只在源区间首尾连续时合并，顶部/左右外扩 0.18×字号、底部保留完整 0.22×字号底衬以吞掉抗锯齿与下伸部，并保留源字体 —— 验证：npx vitest run tests/inplace-geometry.spec.ts -t "geometry: line boxes carry source ranges|unit: interleaved source runs on one baseline keep separate line ranges|unit: a bottom pad that reaches a neighbouring unit keeps both originals" --reporter=verbose
- [x] 1.9 消费方按当前 unit ranges 重算块，只共享页项缓存、不共享块结果 —— 验证：npx vitest run tests/inplace-pages.client.spec.tsx -t "plan-change geometry" --reporter=verbose
- [x] 1.10 边距带内大字号标题仍为正文，无正文页也按页面相对字号识别，小字号书眉与阿拉伯数字页码才排除 —— 验证：npx vitest run tests/inplace-geometry.spec.ts -t "segments: a large" --reporter=verbose
- [x] 1.15 无正文页的罗马数字页码仍留在边距，不进入单元 —— 验证：npx vitest run tests/inplace-geometry.spec.ts -t "roman folio" --reporter=verbose
- [x] 1.11 移除按段数触发的整页回退，干净的多小段逐段规划，仅源序重叠等不可靠页回退 —— 验证：npx vitest run tests/translation-model.spec.ts -t "plan: many small clean segments" --reporter=verbose
- [x] 1.12 单行/两行两列表格都触发版式闸门，长/短单元格窄沟都保留原像素，相接长run仍是正文 —— 验证：npx vitest run tests/inplace-geometry.spec.ts -t "layout: a .*table" --reporter=verbose
- [x] 1.14 unit 必须完整包含其覆盖的每个 run/行，截断单元不得部分覆盖或删投影 —— 验证：npx vitest run tests/inplace-geometry.spec.ts -t "unit: a truncated unit" --reporter=verbose
- [x] 1.13 源序重叠页回退为减去边距后的单页正文单元，不按空行拆多单元 —— 验证：npx vitest run tests/translation-model.spec.ts -t "plan: an overlapping page falls back to one body unit" --reporter=verbose
- [x] 1.16 显式 hasEOL 换行必须保留独立行槽，小字号基线差不得吞并相邻源行 —— 验证：rc=0; npx vitest run tests/inplace-geometry.spec.ts -t "explicit line ends" --reporter=verbose || rc=1; npx vitest run tests/inplace-pages.client.spec.tsx -t "explicit line ends" --reporter=verbose || rc=1; exit $rc
- [x] 1.17 分段单元同样应用边距排除，内容序交错的书眉/页码不得被段跨度吞入 —— 验证：npx vitest run tests/translation-model.spec.ts -t "plan: layout segments subtract interleaved margins" --reporter=verbose
- [x] 1.18 栏沟阈值按整行最大字号缩放，大字号普通词距与中间大字号 run 不得误判表格 —— 验证：npx vitest run tests/translation-model.spec.ts -t "plan: large-type word space" --reporter=verbose

α⁺ 正锚：`tests/inplace-geometry.spec.ts` 点名；α⁻ 负锚：未对齐/缺 run 返回空表；αᶜ 消费者锚：`PdfPages` 文字层升级后调用 `pageBlocks`。
