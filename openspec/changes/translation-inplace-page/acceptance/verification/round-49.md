# round-49 独立只读终审报告

verifier: round-49 独立只读终审；未复用实施者结论。原仓、node_modules、.git、桌面 profile、用户浏览器均未修改；实验仅在 `/tmp/bq-r49-audit`，临时 Chrome/HTTP 已关闭。

scope: F5/F9/F10/F11、最终源码/artifact、echo 像素门、33 份 mutations、helper 债务。

inputs: 指定 round-48、r56 五份 JSON、runtime-evidence.tsv、claims.tsv、全部 mutations、spec/design/tasks/ORCHESTRATION、指定源码与测试及既有探针。

not-given: 未调用真实模型；未覆盖 Windows、全部字体/DPI；未操作用户窗口或标签页。

commands:
- 隔离 `npm test` exit 0：104 文件/980 测试；`npm run typecheck` exit 0；`npm run build` exit 0。归一化构建路径后与最终 `client.js` 逐字节相同，哈希 `e57d4f…db7bf`。
- SHA 审计 exit 0：runtime-evidence 实为 14 条，14/14 匹配。
- `python3 /tmp/bq-r49-audit/verify-mutations.py` exit 0：33/33 补丁双 dry-run、apply、host/client typecheck 均通过，named test 逐字红，还原字节一致。
- fullbook gate exit 0：page500 4 blocks/15 patches/waiting 5，originalDifference 47774，patch/seam/nonMaskChange/outside 均 0；蓝线负锚 exit 1/nonMaskChange 248；独立 seam 蓝线负锚 exit 1/28。小样 4/3。
- 无 helper：`node script/build.mjs` exit 0；`npm run typecheck` exit 2。

frontier: 非空。

### F5 高：无 glyphBox 的单像素异色仍被擦除

- 文件：`src/client/reading/inplace-background.ts:369-386`；`src/client/pdf/page-blocks.ts:363-365`。
- 最小反例：`/tmp/bq-r49-audit/gap-space-149.pdf`。可见红点经 ToUnicode 映射为空格，因而没有 glyphBox；quality=1 时 mask/实际各 1 个红像素 `(199,66)`。
- 实际/期望：实际判 `color`、白底黑字、画 1 块补丁，截图红像素 0，10/10 复现；期望整单元 refuse、0 补丁。
- 根因：少数色 `outside=1,count=1,shared=0` 既非 own box 也非 shared，被 `meaningfulGroups` 忽略。
- 建议：无主 glyphBox 的少数源色一律视为有意义并拒绝；补真实 PDF 负锚。同色抗锯齿与主色自身 shared 仍可分组放行。

### F11 中：小样框外门对边框修改假绿

- 文件：`/tmp/bq-r56-probe/sample-pixel-gate-r56.mjs:47-55,64`；证据 `openspec/changes/translation-inplace-page/acceptance/runtime-sample-r56.json:231-259`。
- 最小反例：向 patch-only `(0,100)` 注入蓝像素，gate exit 0、outsideDifference 0、chromeDifference 3，10/10 通过；内部 `(10,100)` 则 exit 1。
- 实际/期望：实际放行；期望任何补丁泄漏均失败。
- 根因：baseline 与 patch-only 同状态，却仍 blanket 豁免 2px 边框，而非仅豁免 baseline-repeat 实证不稳定像素。
- 建议：同状态框外逐像素精确比较，或按重复基线漂移生成允许集，并补边框负锚。

正面证据: F9 无假击杀，关键 C16/C18/C19/C22/C24/C28/C29 失败均为对应行为断言。F10 未发现新反例，无外环、0.22em 底衬、跨 unit 拒绝及 fullbook outside=0 有支撑。F11 fullbook 半像素对齐、mask provenance、patch/seam 负锚均有效。helper 不阻断 PDF artifact 独立构建，但会阻断整包干净环境 typecheck/CI。

verdict: 不放行。F5 为用户可见内容擦除，F11 为小样验收假绿。
