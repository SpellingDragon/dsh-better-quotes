# round-2
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page 全目录、迁移前变更 D6/03 规格、tests/reading-view.client.spec.tsx、src/client/pdf/{PdfPages.tsx,pdf-runtime.ts,pdf-text-layer.ts}、src/client/selection/{range-text.ts,observe-translation-selection.ts}、src/client/reading/{ReadingView.tsx,translation.ts}、src/client/styles.interaction.ts、skill 的 claims.py、verify.py、anti-patterns.md R36–R39
inputs: proposal/design/tasks/ORCHESTRATION、specs/orchestration/spec.md、changes/*/ 四件套与 specs、acceptance/claims.tsv、前序 translation-language-layer D6 与 03 规格、claims.py/verify.py/R36–R39
not-given: 此前验证报告与编排者结论均未提供；round-1.md 仅作工具事实源读取
commands:
- bash scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0
- bash scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 1
- npx vitest run tests/reading-view.client.spec.tsx -t "in-place" → exit 1
- openspec validate translation-inplace-page → exit 0
- bash scripts/validate.sh verify openspec/changes/translation-inplace-page f → exit 1
frontier:
- C2 的「原文块 MUST 被页面底色覆盖」无 claim：claims.tsv:4 只指 02#2.2（断行/字号），覆盖任务 02/tasks.md:3 未登记 → 为覆盖单独立 claim
- C1「显示原文层同一批页卡」未断言，原锚只查第 1 页 → tests/reading-view.client.spec.tsx:1266,1273 vs specs/orchestration/spec.md:7 → 断言页卡集合身份
- C4 漏「缩放」（03/tasks.md:4）；C3 漏「表格、线条、页眉页脚」（同文件:6） → 补齐断言名
- 05 design 称原锚断言五项，实为身份+在场（05/design.md:3 vs tests:1266-1279）；α⁺ 另写不存在的 tests/inplace-translation.client.spec.tsx（05/tasks.md:8）
- 几何契约自相矛盾：01/design.md:6「文字层未升级→空表」且缓存键 textLayerVersion 在 src 无对应物；DOM 升级仅限视口页并随离开丢弃（PdfPages.tsx:214,258-261）→ 改取 pageTextLayer 的 TextContent（pdf-runtime.ts:87）
- C6「隐藏」是假机制：投影即 root.textContent（range-text.ts:71,82），隐藏文字仍计入 unit 偏移并撞 textHash（observe-translation-selection.ts:66-85；ReadingView.tsx:1098-1107）；「待译」若为文本节点亦入投影 → 只许移除
- 适配不可判：jsdom 无度量、src 无度量件，fit 只能与实现同模型自证（R38）→ 固定字宽模型，「不越出」降为真机项
- claims.py 变异可打测试文件自身（claims.py:150-164 不校验 +++ 路径）；且不核对 claim 命令与叶任务验证命令是否一致、require 仅查子串在场
- verify.py F 要求每轮 frontier 空且放行，与存档的 round-1（frontier 非空、不放行）互斥 → 只判末轮
verdict: 不放行
