# round-1
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page 全树（proposal/design/tasks/ORCHESTRATION、specs、5 域、acceptance/claims.tsv、red/C1.log、verification/TEMPLATE.md）；tests/reading-view.client.spec.tsx 的 in-place 用例与 layout 桩；src/client/pdf/{PdfPages.tsx,pdf-text-layer.ts,pdf-runtime.ts,use-pdf-reader.ts}；src/client/selection/{range-text.ts,observe-translation-selection.ts}；src/client/reading/{ReadingView.tsx,TranslatedPages.tsx,translation-scroll.ts}；skill 的 claims.py、verify.py、validate.sh、anti-patterns.md R36–R39
inputs: 契约四件套＋orchestration spec＋5 域 spec＋claims.tsv；前序 translation-language-layer design D6 与 03 域 spec；skill 机判脚本与守卫
not-given: 上轮报告与编排者结论均未提供（本报告自取证）
commands:
- bash scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0
- bash scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 1
- npx vitest run tests/reading-view.client.spec.tsx -t "in-place" → exit 1
- openspec validate translation-inplace-page → exit 0
- bash scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/0N-* → exit 0（五域）
frontier:
- 唯一红→绿的 C1 锚可在“无几何”下变绿 → 证据 tests/reading-view.client.spec.tsx:119-128 + 01/proposal.md:6（未升级返回空表）→ 断言只查卡内出现 data-bq-unit，不查矩形，建议加“矩形包含/字号≤原字号”断言并给 fixture 真实 textContent
- C1 承诺面缺半：spec.md:7 的“页高/版心/缩放/滚动”无登记断言 → claims.tsv:2 只挂 identity 用例 → 拆分逐句登记
- C2/C3 leaf 指错 → claims.tsv:3→2.2(fit) 不含 cover/states；claims.tsv:4→3.2(geometry) 与图片/徽标无关 → 改指 2.1/2.3、3.3
- require 标记是虚物 → data-bq-inplace 全仓 0 处出现（仅 claims.tsv:2），claims.py:128 对 src 全域 grep → 断言里必须真查
- verify 门可空转放行 → verify.py:44-67 只读文本，TEMPLATE.md 占位符已含“独立/exit/空/放行”，改名即 PASS（实测 exit 0）→ 报告须含可复核命令输出与行号
- sub 门不跑测试 → cmd_sub 仅查文件与关键词，五域在零测试文件下全绿 → 域叶“验证：”命令须入 claims
- 旧流退场无迁移任务 → reading-view.client.spec.tsx:2505 仍断言 flow 非空，与锚 :1278 互斥；28 处引用未列任务 → 03 需显式改名/改断言语义
- 自动适配阈值自相矛盾 → design.md:39 与 02/design.md:4 [0.85,1] 却以 0.8 为地板 → 统一区间并给负锚
- 覆盖不进投影 → range-text.ts:71；PdfPages.tsx:5-8、297-301；03/design.md:3 只“显隐”不删原文字节点 → 译文层引用会混入原文
- 多栏并集框 → 01/proposal.md:6 收集 rects，02/design.md:3-5 只用并集 rect → 跨栏段落盖住栏沟
- 底色采样不可测 → 02/design.md:3 依赖图像像素，远景页无图 → 同页两色补丁
- 术语未判定（R37）→ design.md 无术语定义/反例 → 补 t1 条目
- 锚文件自相矛盾 → 05/proposal.md:11、05/tasks.md:7 指 tests/inplace-translation.client.spec.tsx，05/design.md:3 指 reading-view → 统一
verdict: 不放行
