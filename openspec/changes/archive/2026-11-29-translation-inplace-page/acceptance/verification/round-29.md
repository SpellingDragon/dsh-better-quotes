# round-29

verifier: 独立只读审者，≠实施者；未读 acceptance/verification/round-*.md，不采信历史审查结论。

scope: 审阅当前文件系统冻结树的顶层及 5 个子变更契约、claims/runtime-evidence、src/client/pdf、src/client/reading、相关测试；复现仅走 PdfPages、planPdfDocumentUnits 等生产公共路径。原仓未修改；.git 无 HEAD，未取得提交 SHA。

inputs: `/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/{proposal.md,design.md,tasks.md,specs/orchestration/spec.md,changes/*/}`、`acceptance/claims.tsv`、`acceptance/runtime-evidence.tsv`；`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/{pdf,reading}/`；`/Users/pengweiye/Documents/codes/dsh-better-quotes/tests/{inplace-*,reading-view.client.spec.tsx,translation-model.spec.ts}`。

not-given: 未给定真实 PDF/桌面视觉验收；未 build/deploy、未调用模型、未操作桌面 UI、未安装依赖。仓内 node_modules 入口不完整，仅在 `/tmp/translation-inplace-grill-r29/independent-review/repo` 用现有依赖文件恢复运行入口；产品源码哈希复验一致。claims/verify 仅按指令机器读取历史证据结构，不作为语义结论输入。

commands:
- 隔离副本执行 `npm_config_offline=true npx vitest run tests/inplace-background.spec.ts tests/inplace-pages.client.spec.tsx tests/inplace-geometry.spec.ts tests/inplace-render.client.spec.tsx tests/reading-view.client.spec.tsx tests/translation-model.spec.ts --reporter=dot` → exit 0，6 文件、190 用例通过。
- 隔离副本执行 `npm run typecheck` → exit 0。
- `bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh runtime-evidence /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/runtime-evidence.tsv` → exit 0。
- `bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh closure /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page` → exit 0；该检查器只扫描 Go，本仓无 Go 产品叶，不能证明 TypeScript 生产闭环。
- 隔离副本执行 `npm_config_offline=true npm_config_cache=/tmp/translation-inplace-grill-r29/independent-review/npm-cache bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims /tmp/translation-inplace-grill-r29/independent-review/repo/openspec/changes/translation-inplace-page f` → exit 1，C16 缺变异记录。
- `bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page f` → exit 1，末轮 r28 的 frontier 非空且 verdict 非放行；round-29 缺失，不据此判产品缺陷。
- 隔离副本执行 `npm_config_offline=true npx vitest run probes/independent-grill-r29.spec.tsx --reporter=verbose` → exit 1，4 个独立反例失败。
- 隔离副本执行 `shasum -a 256 -c /tmp/translation-inplace-grill-r29/independent-review/source-before.sha256` → exit 0，claims 变异全部还原。
- 原仓执行前后源码清单 `cmp /tmp/translation-inplace-grill-r29/independent-review/source-before.sha256 /tmp/translation-inplace-grill-r29/independent-review/source-after.sha256` → exit 0。

frontier:
- r29-N1「不可见槽被当有效译文」：最小输入为 PdfPages 单行 `Alpha beta`、白色不透明栅格、译文 `\u200B\u200B`。实际画出 block 和 1 个补丁，行文本 trim 后仍为两个零宽字符；期望整 unit 不覆盖、保留原文并标“未译（放不下）”。根因是 `/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/inplace-fit.ts:110`、`:139` 仅用 `trim()`/`\s` 判定可见字符，U+200B 被计为有效字符。影响是原文被擦除而译文视觉为空，违反 C25 及“每槽至少一个可见字符”。证据命令 `npx vitest run probes/independent-grill-r29.spec.tsx -t "zero-width" --reporter=verbose` → exit 1。处置：阻断放行，补可见字符判定与公共路径回归。
- r29-N2「字内图形被白名单吞掉」：最小输入为 `Alpha beta`、白色不透明地面、在首个 glyphBoxes 内放 8×6 红蓝棋盘格。实际公共 PdfPages 路径仍画 block 和白色补丁；期望整 unit 拒绝覆盖并保留图形。根因是 `/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/inplace-background.ts:270-290` 对所有字框内非地面像素直接放行，仅靠同色横纵连续 run 识别图形，棋盘格没有这种 run。影响是字后 logo、水印或纹理会被覆盖，违反 C24/非纯色区域保留承诺。证据命令 `npx vitest run probes/independent-grill-r29.spec.tsx -t "checkerboard" --reporter=verbose` → exit 1。处置：阻断放行，改为证明字内像素只是源文字后才可覆盖。
- r29-N3「只换字未保持源文字颜色」：最小输入为白色源文字、`rgb(20,20,20)` 不透明地面、主题 `--dsw-alias-label-primary=rgb(10,10,10)`。实际补丁正确保留深色地面，但译文行颜色为 `var(--dsw-alias-label-primary)`，不是源白色；期望保持源文字色，无法证明时拒绝覆盖。根因是 `/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/InPlaceLayer.tsx:296-312` 不携带源文字色，`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/styles.interaction.ts:1190-1195` 强制使用主题文字色。影响是白字深底标题可变成不可读，违反 proposal 的“除内容外其他样式不变”。证据命令 `npx vitest run probes/independent-grill-r29.spec.tsx -t "white source text" --reporter=verbose` → exit 1。处置：阻断放行，采样/验证源文字色或安全降级。
- r29-N4「大字号普通词距被误判表格」：最小输入为单栏同基线两 run `Hello`/`world`，字号 20、宽各 80、x=10/95，间距 5=0.25em。实际 `planPdfDocumentUnits` 返回空 units；期望返回一个正文 unit。根因是 `/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/pdf/page-blocks.ts:96`、`:492-509` 使用固定 4 页面单位栏沟，未随字号缩放，普通 0.25em 词距在大字号下超过阈值。影响是整页标题/大字号正文被误标版式复杂并放弃翻译，违反 C11/C12/C14 的单栏正文路径。证据命令 `npx vitest run probes/independent-grill-r29.spec.tsx -t "large-type" --reporter=verbose` → exit 1。处置：阻断放行，栏沟判定改为字号相对阈值并补大字号回归。
- r29-N5「验收门禁缺项，非产品缺陷」：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/claims.tsv:17` 的 C16 声明 green，但 `acceptance/mutations/C16.diff` 不存在；claims f 实际 exit 1。处置：补齐变异击杀证据或显式不可变异裁决后重跑；不得以既有 190 用例通过替代。

verdict: 不放行
