# round-33

verifier: 独立只读终审者（≠实施者；当前契约、源码、测试及自建反例为依据）

scope: `/Users/pengweiye/Documents/codes/dsh-better-quotes`；`translation-inplace-page` 的渲染、几何、投影、字体度量、指针与引用路径

inputs: 当前 specs、`acceptance/claims.tsv`、`runtime-evidence.tsv`、源码、六个指定测试文件及 PDF.js 6.3.289；报告原文位于 `/tmp/r33-dsh-better-quotes-check/openspec/changes/translation-inplace-page/acceptance/verification/round-33.md`

not-given: 未采信历史报告或既有通过数字；未调用真实模型、真实 API、翻译大书或桌面浏览器；未验证真实浏览器 elementFromPoint、完整 104 文件/891 测试及安装包再构建

commands:
- 指定 `npx vitest run` 六文件 → exit 0；6 files / 223 tests passed。
- `npm run typecheck` → exit 0；host/client 两个 `tsc` 均通过。
- `validate.sh runtime-evidence …/runtime-evidence.tsv` → exit 0；12 个 source 及 artifact/installed 均 PASS，installed SHA-256 `2b0f7885…9dd6130`。
- `validate.sh closure …/translation-inplace-page` → exit 0；leaf_id、Go、账项三项 PASS。
- `validate.sh claims … f` → exit 0；仅 `/tmp/r33-dsh-better-quotes-check`；31 claims 全部通过，31 mutations 均击杀。
- `validate.sh verify … f` → exit 1；末轮仍为 r32，`r32 frontier 非空`、`verdict 非放行`；另暴露既有 r30 inputs/not-given 为空。
- `npx vitest run /tmp/r33-probes/e2e.spec.tsx …` → exit 0；真实 `PdfPages`＋PDF/raster double：7×3、5×3、3×3 字内图形均产生 `R33_E2E_PATCHES 0`、保留 `Alpha beta`。
- `npx vitest run /tmp/r33-probes/frontier.spec.ts …` → exit 1；10 failed / 4 passed。
- `npx vitest run /tmp/r33-probes/context.spec.ts …` → exit 0；`font` setter 抛错时调用 `placedUnit` 直接抛 `font assignment rejected`。
- `npx vitest run /tmp/r33-probes/pointer.spec.tsx …` → exit 1；`R33_POINTER_SELECTED [null]`、rejected 为空；连续 10/10 复现。
- PDF.js/rim/五点控制探针 → exit 0；4 passed。

frontier:

1. **F1：连通小型实心图形漏判（阻断）**
   - 最小输入：`rect=(10,100,120,20)`、`fontSize=10`、glyphBox `=(40,102,40,16)`、Q=1.5；白底上分别绘制 3×3 连通矩形、1px 边框 4×4、实心直角三角形。
   - 实际：三者均返回 `{kind:"color",css:"rgb(255, 255, 255)",ink:"rgb(32, 32, 32)"}`。
   - 期望：按“字内图形／小型或异形字内图形”契约返回 `refuse`。
   - 根因：`inplace-background.ts:260-264,380-381` 仅以水平 ≥4、垂直 ≥3 触发 `solidGraphicAt`；3×3 及小型三角形不达门槛。
   - 影响：整段被覆盖，白补丁删除图形；真实 `PdfPages` 路径的 5×3、3×3 复现。
   - 命令：`npx vitest run /tmp/r33-probes/frontier.spec.ts /tmp/r33-probes/e2e.spec.tsx --config /tmp/r33-probes/vitest.config.ts --reporter=dot`。

2. **F2：Canvas 度量异常破坏渲染**
   - 最小输入：`CanvasRenderingContext2D` 存在，canvas 可取得，但 `context.font` setter 抛错；`placedUnit` 处理一个具名 `serif` 行。
   - 实际：异常直接透传，`placedUnit` 抛 `Error: font assignment rejected`。
   - 期望：无法度量时保留原文并标放不下，或至少不中断整个页面渲染。
   - 根因：`InPlaceLayer.tsx:100-113,148-164` 的字体设置、`measureText` 无异常收束；`measuringContext()` 只处理 `null/undefined`。
   - 影响：此类浏览器状态或宿主替身可使翻译层渲染失败。
   - 命令：`npx vitest run /tmp/r33-probes/context.spec.ts --config /tmp/r33-probes/vitest.config.ts --reporter=dot`。

3. **F3：补丁结束的可见译文选区静默丢失**
   - 最小输入：真实 `InPlaceLayer`，已译 unit 为“译文”，后有原文 `tail`；DOM Range 从译文起点到 `[data-bq-inplace-patch]` 之后，派发 `pointerup`。
   - 实际：`observeTranslationSelection` 输出 `[null]`，不输出 `cross-unit` 或 source fragment。
   - 期望：补丁无文字，不应改变两端所属层；至少应明确拒绝，不能静默清除。
   - 根因：补丁位于 `[data-bq-unit]` 外且 `aria-hidden`；`observe-translation-selection.ts:116-120` 将补丁端点判为 source，随后 source 的 `measureSelection` 返回 null。
   - 影响：指向或拖过补丁会丢失本可引用的可见译文；10/10 稳定复现。
   - 命令：`npx vitest run /tmp/r33-probes/pointer.spec.tsx --config /tmp/r33-probes/vitest.config.ts --reporter=dot`。

未晋级为缺陷：四点变间距斜点阵、无序 unit 输入属于直接函数的不成立前置；5×4、稀疏五点、空 context、rim、同尺寸组内最左基准及真实 PDF.js 倒序内容流均通过相应探针。

原仓前后均 117 项既有工作区状态，HEAD 仍 `708163b3…`；无 `.orig/.rej`，未修改仓库、node_modules 或 .git。

verdict: 不放行
