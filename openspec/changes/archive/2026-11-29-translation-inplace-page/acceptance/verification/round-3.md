# round-3
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page 全目录（四件套、5 域四件套与 specs、claims.tsv、red/C1.log、verification/*）、前序 D6 与 03 规格、tests/reading-view.client.spec.tsx（in-place 用例体）、src/client/pdf/{pdf-runtime,pdf-content,PdfPages,pdf-text-layer,use-pdf-reader}、src/client/selection/range-text.ts、src/client/reading/{ReadingView,translation-index,translation}、src/lineage/translation.ts、src/client/styles.interaction.ts、skill 的 claims.py/verify.py/validate.sh/anti-patterns.md R36–R39
inputs: proposal/design/tasks/ORCHESTRATION、specs/orchestration、changes/* 四件套与 specs、claims.tsv、前序 translation-language-layer D6 与 03-language-layer-render 规格、claims.py/verify.py/R36–R39
not-given: 上轮报告与 Ω 结论均未提供（round-1/2.md 仅作档内文件触及）
commands:
- bash scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0
- bash scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 1
- npx vitest run tests/reading-view.client.spec.tsx -t "in-place" → exit 1
- openspec validate translation-inplace-page → exit 0
- bash scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0
- bash scripts/validate.sh selftest → exit 0
frontier:
- F 门不跑 claims：tasks.md:21 验证只有 verify f → F3 验证加 claims f
- claims f 接受红行：claims.py:115-122/174-177 → F 阶段须拒 red
- 一 id 多句 MUST：spec.md:16/30/39 → 一句一 claim
- 子域 MUST 在 claim 面外：01/02/03/04 spec.md:7 无 [Cn]，F1 只对账 orchestration → 域 spec MUST 纳入或降格引用
- 空几何退化无断言：01/design.md:6、02/design.md:6 状态表无“无框”态；锚只查元素在场 → 加“无框→不覆盖+标记”断言
- 锚不查译文：05/design.md:3 称查译文，tests:1278 只查容器 → 断言译文字面与 data-bq-rect
- 彩底页：ORCHESTRATION.md:29 称已声明，design.md 无此条 → 补 D6 限制
- 工具可自报绿：passed 计数来源宽松、命令仅子串、forbid 只扫 src、selftest 正例即 echo → 命令须为测试运行器/点名测试文件
- verify.py 只拒“不”，“部分放行”通过；命令不实跑；变异还原无 cmp → verdict 精确等于“放行”；还原 cmp
- 可行性成立：几何 pdf-runtime.ts:167-173、unit 区间 lineage/translation.ts:36-40、纸色 styles.interaction.ts:1098；覆盖文字离投影须切分整页 pre（PdfPages.tsx:300；ReadingView.tsx:1111；range-text.ts:4,71），无叶任务点名 → 补叶
verdict: 部分
