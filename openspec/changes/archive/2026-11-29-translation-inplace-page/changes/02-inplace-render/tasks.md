# 任务

- [x] 2.1 逐矩形覆盖与页面原背景（跨栏不盖栏沟；背景感知见 2.12） —— 验证：npx vitest run tests/inplace-render.client.spec.tsx -t cover
- [x] 2.2 框内断行与字号适配 —— 验证：npx vitest run tests/inplace-render.client.spec.tsx -t fit
- [x] 2.3 未译/失败/无框/放不下四态不覆盖且标记（四态各自的判据） —— 验证：npx vitest run tests/inplace-render.client.spec.tsx -t states
- [x] 2.4 版式闸门：多栏/表格/代码页不出块、保留原文并标“未译（版式复杂）” —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "complex page"
- [x] 2.5 短译文按行容量使用段内行槽，且中文行首禁则标点不落行首；比例分配失败时有界迁移，前段余槽可迁给后段 —— 验证：npx vitest run tests/inplace-render.client.spec.tsx -t "fit:" --reporter=verbose
- [x] 2.6 复杂页即使规划为零单元也显示页级“版式复杂”标记 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "complex page: a zero-unit complex page" --reporter=verbose
- [x] 2.7 译文行应用源字体族，补齐所有 UnitLine 新字段夹具 —— 验证：npx vitest run tests/inplace-render.client.spec.tsx -t "fit render: a translated line keeps its source font family" --reporter=verbose ∧ npm run typecheck
- [x] 2.8 按行容量而非等字符数分配短译文，变宽源行槽也全部用满且不越框 —— 验证：npx vitest run tests/inplace-render.client.spec.tsx -t "fit: uneven source line widths" --reporter=verbose
- [x] 2.9 无法填满段内全部行槽时按放不下保留原文，禁止空槽补丁与部分投影删除；跨单元行框交叠时相关单元全部保留并通过 unplaceable 标为放不下，交叠检测纳入已拒绝单元的已知几何 —— 验证：npx vitest run tests/inplace-render.client.spec.tsx tests/inplace-geometry.spec.ts tests/inplace-pages.client.spec.tsx -t "cannot fill every line|holding a line too narrow|truncated unit|cross-unit patch overlap|rejected narrow unit" --reporter=verbose
- [x] 2.10 用源字体真实度量字宽、基线半行距与左右/上下墨迹，每次缩档都复验；未命名字体、无上下文或上下文获取/字体设置/度量抛错时保留原文，不得横纵裁字 —— 验证：npx vitest run tests/inplace-render.client.spec.tsx -t "fit: wide Latin and unnamed glyphs" --reporter=verbose
- [x] 2.11 行首禁则寻找可行断点，连续闭标点也整体回退，不得以闭标点开头 —— 验证：npx vitest run tests/inplace-render.client.spec.tsx -t "fit: closing punctuation finds a feasible break" --reporter=verbose
- [x] 2.12 覆盖背景感知：纯色底沿用原色，非纯色/线条区域整体保留原文；栅格上下文获取、图像绘制或像素读取抛错时保留原文并收敛异步失败 —— 验证：npx vitest run tests/inplace-background.spec.ts tests/inplace-pages.client.spec.tsx -t "background" --reporter=verbose
- [x] 2.13 每个译文槽必须有可见字符，纯空白独占槽按放不下保留整段原文 —— 验证：rc=0; npx vitest run tests/inplace-render.client.spec.tsx -t "whitespace-only slot" --reporter=verbose || rc=1; npx vitest run tests/inplace-pages.client.spec.tsx -t "whitespace-only slot" --reporter=verbose || rc=1; exit $rc
- [x] 2.14 字内实心/一维条纹/浅色图形按背景拒绝，不得把原文字范围当图形白名单；完整轴对齐矩形先于128像素连通上限判定，灰度3×4/3×5空心框也拒绝；标点/盲文与粗体CJK竖画不误拒，彩色细长实心条/薄achromatic竖规则拒绝，单字Han/拉丁字形按连通组件主/附加归属与可解释笔画处理，规范化单字形令牌决定方向；仅译文层按需以同viewport、同annotation-disabled operator list渲染透明文本掩膜，显式alpha:true context，过滤图像/着色/constructPath内fill/stroke，Form内图形剔除，按document/页码/质量缓存并随离屏栅格释放；地面1级容差、同坐标双向合成、非空文字无墨迹、跨alpha层少数异色/独立glyphBox单像素异色/无glyphBox少数异色/glyphBox重叠归属不确定/多色/pattern/soft mask/遮挡/裁剪无法证明时拒绝；无掩膜回退保留连通组件硬规则，同色接触块/彩条与更大附加组件拒绝，多字行正常字形不误拒，连通组件缓存复用；补丁禁止未分类外环，只覆盖同色近接缝 —— 验证：npx vitest run tests/inplace-background.spec.ts tests/inplace-pages.client.spec.tsx -t "background|text mask" --reporter=verbose
- [x] 2.15 译文行应用文本掩膜不透明核心的源填充色；跨所有 alpha 层出现第二种有意义源色即拒绝，独立 glyphBox 内单像素异色与无 glyphBox 的少数异色也算有意义，重叠归属不确定时拒绝；无 opaque core 时只从最高有效 alpha 层的单一源色应用 `rgba`，全局单一有意义源色已证明时每层仅 1 像素也取该源色的最高有效 alpha，单异常像素不劫持，避免小字号浅色抗锯齿众数劫持；白字深底不得改为主题色 —— 验证：npx vitest run tests/inplace-background.spec.ts tests/inplace-pages.client.spec.tsx -t "source text color|source ink color|text mask|one source pixel per alpha layer" --reporter=verbose

α⁺ 正锚：`tests/inplace-render.client.spec.tsx`；α⁻ 负锚：放不下不覆盖；αᶜ 消费者锚：`PdfPages` 译文层真实渲染。
