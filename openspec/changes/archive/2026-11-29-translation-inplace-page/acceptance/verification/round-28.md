# round-28

verifier: 独立只读审者，≠实施者；不采信历史审查结论。

scope: 冻结于 HEAD 708163b3e2234f21365e76eddfb788bc14099580，保留既有 dirty 工作区。探针以真实 PDF.js 解析、@napi-rs/canvas 栅格接入生产 extractPdfContent/planPdfDocumentUnits/PdfPages/usePdfReader；引用探针使用生产 InPlaceLayer 生成的 DOM 与正式 CSS。

inputs: /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page 下指定 proposal/design/tasks、orchestration spec、五域 changes 全文、claims.tsv、runtime-evidence.tsv、runtime-sample-r38.json、runtime-fullbook-echo-r38.json；src/client/pdf、src/client/reading、tests/inplace-*、reading-view.client.spec.tsx、translation-*。

not-given: 未读 acceptance/verification/round-*.md；未调用模型、桌面 UI、build/deploy；桌面像素未复验。仓库只读，探针仅在 /tmp/translation-inplace-grill-r28/。

commands:
- 仓库 cwd：npx vitest run tests/inplace-background.spec.ts tests/inplace-pages.client.spec.tsx tests/inplace-geometry.spec.ts tests/inplace-render.client.spec.tsx tests/reading-view.client.spec.tsx tests/translation-model.spec.ts --reporter=dot → exit 0（6 文件 186 项）。
- 仓库 cwd：npm run typecheck → exit 0。
- 仓库 cwd：npx vitest run tests/translation-*.spec.ts tests/translation-*.spec.tsx --reporter=dot → exit 0（10 文件 83 项）。
- bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh runtime-evidence openspec/changes/translation-inplace-page/acceptance/runtime-evidence.tsv → exit 0；source/artifact/installed 哈希全匹配。
- 同验证器对 01-block-geometry、02-inplace-render、03-layer-switch、04-quotes-selection、05-acceptance 依次执行 closure → exit 0。
- cwd=/tmp/translation-inplace-grill-r28/claims-repo（rsync 自当前仓库，排除 verification/round-*.md，软链原 node_modules）；同验证器 claims openspec/changes/translation-inplace-page f → exit 0。
- 同隔离副本；同验证器 verify openspec/changes/translation-inplace-page f → exit 1，仅缺 round-28 结构，不计产品缺陷。
- cwd=/tmp/translation-inplace-grill-r28；/Users/pengweiye/Documents/codes/dsh-better-quotes/node_modules/.bin/vitest run --config /tmp/translation-inplace-grill-r28/vitest.config.ts --reporter=dot -t "C15|C3/C24" → exit 1（两项契约负锚）。
- 同 cwd；上述 vitest -t "pointer:" → exit 0；"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --no-sandbox --disable-gpu --user-data-dir=/tmp/translation-inplace-grill-r28/chrome-profile --virtual-time-budget=1000 --dump-dom file:///tmp/translation-inplace-grill-r28/pointer-hit.html > /tmp/translation-inplace-grill-r28/pointer-hit.out 2>/dev/null → exit 0。

frontier:
- 发现（已实测，C15）：交错边距文字进入分段单元→真实 PDF 内容序为 Body one/HEAD/Body two，HEAD 位于顶 5% 带；生产规划实得一个 sourceText="Body one\nHEAD\nBody two"，期望剔除 HEAD，且派生 blocks=0。根因是 translation.ts:112-158 的分段分支不应用 excludes，page-blocks.ts:760-803 用成员最小/最大偏移跨度吞入交错边距；影响书眉入单元并导致整段不可译→阻断，补交错书眉/页码负锚。
- 发现（已实测，C3/C24）：字内图形被覆盖→真实 PDF 白底文字 oooo 内嵌 8×4pt 红色矩形；生产 PdfPages 实得白色补丁，补丁范围含 50 个原红色像素，期望整单元拒绝且无补丁。根因是 inplace-background.ts:266-285 将字范围内的所有非地面像素当作原字，仅靠长线检测，小图形漏检；影响配图/线条被擦除→阻断，补字内图形负锚。
- 发现（已实测，C6）：后续原文切片劫持译文指针→生产 InPlaceLayer 混译 DOM 中 u1 已译、u2 待译；headless Chrome 在译文坐标 (30,30) 实得 data-hit="bq-pdf-text-plain"、文本 CD，期望命中 data-bq-unit=u1。根因是 InPlaceLayer.tsx:352-356 的后置 source pre 配合 styles.interaction.ts:1174-1176,1250-1262 全页 inset 与 pointer-events:auto，覆盖前置译文；影响常见混译页译文难以选中或误归原文→阻断，补真实指针命中锚。

verdict: 不放行
