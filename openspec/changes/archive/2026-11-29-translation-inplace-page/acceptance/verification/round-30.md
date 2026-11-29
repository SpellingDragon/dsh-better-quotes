# round-30

verifier: 独立审者 r30，≠实施者；只依据当前契约、源码、测试和自建探针，不采信历史验收结论。

scope: 只读终审 `/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page` 冻结树，覆盖顶层四件套、五个子变更四件套及 specs、claims/runtime-evidence，重点检查 PDF 几何与覆盖、逐行排版、背景分类、引用投影、页卡切层和翻译节点状态。未写 `round-30.md`。F1–F5、F7、F8 为实测；F6 为真实排版逻辑与 DOM/CSS 实测，但字体度量使用 double。同页卡身份、几何回填、显式行尾、边距排除、不透明地面正向路径、源序投影和译文指针层叠经现有测试及静态扫描未发现新反例。

inputs: 契约、子变更、claims/runtime-evidence、源码、现有测试与自建探针，详见下列清单。
- 契约：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/{proposal.md,design.md,tasks.md,specs/orchestration/spec.md}`。
- 子变更：`changes/01-block-geometry`、`02-inplace-render`、`03-layer-switch`、`04-quotes-selection`、`05-acceptance` 的四件套与 specs。
- 验收输入：`/Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/claims.tsv`、`runtime-evidence.tsv`。
- 源码：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/pdf/`、`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/`。
- 现有测试：`tests/inplace-*`、`reading-view.client.spec.tsx`、`translation-*`。
- 自建探针：`/tmp/translation-inplace-grill-r30/probes/`；PDF.js/Image/Canvas 使用确定性 double，其余走真实 `PdfPages`、`InPlaceLayer`、`ReadingView`、store 和规划入口。

not-given: 未读取历史验收报告正文，未运行 claims 变异、全量测试、真实 API、模型调用、桌面 UI 或真实浏览器绘制；未穷举字体与页面，详见下列清单。
- 未读取历史验收报告正文，未运行 claims 变异，未运行全量测试、真实 API、模型调用、桌面 UI 或真实浏览器绘制。
- 未做完整 pointer hit-testing、真实字体光栅化及其他 PDF/字体页面穷举。
- `.git` 与 `node_modules` 无审前字节基线。受审源码 621 文件及 git diff/status 基线零变化；但用户允许的原仓 Vitest 运行写入了 `node_modules/.vite/vitest/da39a3ee5e6b4b0d3255bfef95601890afd80709/results.json`，未删除或回滚。

commands:
- C1：`npx vitest run tests/inplace-background.spec.ts tests/inplace-pages.client.spec.tsx tests/inplace-geometry.spec.ts tests/inplace-render.client.spec.tsx tests/reading-view.client.spec.tsx tests/translation-model.spec.ts --reporter=dot` — exit 0，6 files / 196 tests passed。
- C2：`npm run typecheck` — exit 0。
- C3：`bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh runtime-evidence /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page/acceptance/runtime-evidence.tsv` — exit 0。
- C4：`bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh closure /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page` — exit 0，但为“无产品 Go 叶”的空通过。
- C5：`bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page f` — exit 1；r29 frontier 为空、verdict 非放行，未读取报告正文或据此推断产品行为。
- C6：`bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review /Users/pengweiye/Documents/codes/dsh-better-quotes/openspec/changes/translation-inplace-page` — exit 0。
- C7：`/Users/pengweiye/Documents/codes/dsh-better-quotes/node_modules/.bin/vitest run --config /tmp/translation-inplace-grill-r30/vitest.config.ts --reporter=verbose` — exit 1，5 files / 11 tests，8 failed、3 passed。
- C8：Python 内联脚本逐文件 SHA-256 对比 `/tmp/translation-inplace-grill-r30/baseline.json` 与当前树，排除 `.git`、`node_modules` — exit 0；621/621，added/removed/changed 均空，canonical SHA-256 为 `fc730324762f1a65203ead9c246e7a152985b5529d5aeb5d16daa531891b11ab`。
- C9：`git diff --binary | shasum -a 256; GIT_OPTIONAL_LOCKS=0 git status --porcelain=v1 | shasum -a 256` — exit 0；分别为 `063990650d00d5d17e3a818ded99bbcc43619e46e83c1977ec89148ecf251ca0`、`e145787ff589d4d152855dd48fb664eaa0aaf2b0019034338ae0bb2c95971937`，与基线一致。
- C10：`find node_modules/.vite -maxdepth 4 -type f -exec stat -f '%Sm %z %N' -t '%Y-%m-%d %H:%M:%S' {} \;` — exit 0；确认上述 Vitest 缓存文件写入。

frontier:
- F1，C25【实测】 variation selector 独占行槽仍覆盖原文。最小输入：两槽 block，译文 `甲\uFE0F`，第二槽仅 U+FE0F。实际：`blockCount=1,patchCount=2,blockedMarkCount=0,projection="甲\uFE0F"`；期望：0 patch、1 blocked mark、保留 `Alpha\nBeta`。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/inplace-fit.ts:61-65` 的可见性正则不排除 `Mn` 类 variation selector。影响：第二行原文被不可见槽覆盖，投影同步丢原文。命令 C7，exit 1。
- F2，C24【实测：真实组件路径＋PDF/raster double】 6×6 不透明红方块被覆盖。最小输入：白底、quality 1.5、fontSize 10.6667，方块位于首 glyphBox 内。实际：分类为白色地面＋红 ink，1 patch、原文不可见、0 blocked mark；期望：`kind=refuse`、0 patch、保留原文。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/inplace-background.ts:247-328` 的实心图形横向阈值要求至少 8px，6px 图形不触发。影响：字内实心图形被译文层抹除。命令 C7，exit 1。
- F3，C24【实测：真实组件路径＋PDF/raster double】 一维多色条纹被覆盖。最小输入：首 glyphBox 内 8×6 竖向红/蓝条纹。实际同 F2；期望整单元 refuse。根因：同文件多色判据同时要求横向和纵向交替，竖向条纹纵向每列恒色。影响：多色字内图形被白色补丁覆盖。命令 C7，exit 1。
- F4，C29【实测：真实组件路径＋PDF/raster double】 近地面源文字颜色丢失。最小输入：白底 `rgb(255,255,255)`，源字迹 `rgb(245,245,245)`，通道差 10。实际：无 `ink`，译文 inline color 为空；期望采样 `rgb(245,245,245)` 并应用。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/inplace-background.ts:77,365-370` 的 `SAME_GROUND=12` 将字迹判为地面。影响：译文改用主题文字色。命令 C7，exit 1。
- F5，C24/C3【实测：真实组件路径＋PDF/raster double】 近地面字外图形被抹除。最小输入：白底、line rect 内且 glyphBoxes 外的 12×2 `rgb(245,245,245)` 图形。实际：白色地面、1 patch、0 blocked mark；期望 refuse、保留原文。根因同 F4 的 12 级地面容差。影响：浅色线条或图形可在译文层消失。命令 C7，exit 1。
- F6，C7/C20【实测：真实排版逻辑＋DOM/CSS；Canvas metrics double】 横向墨迹越框仍放置。最小输入：10px 字号、10px 行宽，metrics 为 `width=10,actualBoundingBoxLeft=2.5,actualBoundingBoxRight=12.5`，墨迹区间 `[-2.5,12.5]`。实际：`placed=true,blockCount=1,blockedMarkCount=0,overflow=hidden`；期望拒绝放置或缩小至完整容纳。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/InPlaceLayer.tsx:144-183` 只检查宽度和上下墨迹，不检查左右 actual bounding box；`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/styles.interaction.ts:1200-1204` 实际裁剪溢出。影响：译文横向笔画被裁掉。命令 C7，exit 1。
- F7，C30【实测】 中间大字号 run 被栏沟计算忽略。最小输入：`10em Alpha [20em " in "] 10em text`，大字号 run 后 gap 5，即 0.25em。实际：`layout=complex,segmentCount=0,blockCount=0,plannedSourceTexts=[]`；期望 prose、各 1 个 segment/block、规划 `["Alpha in text"]`。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/pdf/page-blocks.ts:496-517` 只比较首 run 与当前 run，第三 run 使用 10em 得阈值 4，未纳入中间 20em。影响：正常单栏正文整页误判复杂版式，零翻译单元。命令 C7，exit 1。
- F8，用户指定“节点切换不串态”【实测：真实 ReadingView＋store，仅桥接 face stub】 A→B 直接切换残留模型 override 与暂停状态。最小输入：A 选择 `["provider-a","override"]` 并暂停，B 索引为 `["provider-b","model-b"]`。实际：B header 仍显示 A override、仍有“下一批生效”、按钮为“恢复”、B 批次请求 0；期望 B 显示自身模型、无 override 提示、按钮为“暂停”、B 批次请求 1。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/ReadingView.tsx:399-425,602-667,878-950,1568-1579` 的 `modelOverride`/`translationPaused` 为组件局部 state，variant 切换未统一重置。影响：B 显示错误模型且自动翻译队列保持暂停。现 C1–C30 未单列该编号。命令 C7，exit 1。

verdict: 不放行
