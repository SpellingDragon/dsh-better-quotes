# round-45 独立只读终审报告

verifier: round-45 独立只读终审者；未复用实施者结论。仓库、node_modules、.git、桌面 profile 与用户浏览器均未修改；所有探针、PDF 夹具和独立 Chrome profile 仅位于 `/tmp/bq-r45-audit/`。

scope: 最终 SHA 对应的 PDF.js 文本掩膜、像素合成、源切片与指针、页面生命周期、性能及验收证据。

inputs: 已读 round-44 报告、r55 五份 runtime JSON、runtime-evidence.tsv、当前 specs/design/tasks/claims、C3/C6/C24/C28/C29 mutations 与 C24/C28/C29 red logs，以及指定 PDF/reading 源码和对应测试。

not-given: 未调用真实模型、未翻译书籍、未安装依赖、未操作桌面应用或用户标签页。未运行 claims/mutation 正式门（仅做只读 patch 检查）；未跑全量测试、仓库构建、Windows、全部字体/DPI/PDF 引擎或全书页面。

commands:
- 最终五文件 SHA-256、Git status、runtime-evidence 14 行对账 → exit 0；全部匹配，审计前后 status 完全一致。
- 聚焦 Vitest：8 个 PDF/in-place 文件，`--no-cache` → exit 0，214 passed。
- `tsc -p tsconfig.host.json` → exit 0；`tsc -p tsconfig.client.json` → exit 0。
- 合成分类探针 esbuild + Node → exit 0。
- PDF 夹具生成、runtime/pointer/source/lifecycle 探针构建 → exit 0。
- 首轮指针 ESM 构建 → exit 1；CJS 构建因 React 未定义 → exit 1；自动 JSX 的 CJS 构建 → exit 0。
- 首轮 Chrome 探针因 8766 端口冲突 → exit 1；换隔离端口复跑 → exit 0。
- source-overlap 首轮脚本出现 `Identifier 'top'` SyntaxError；修正后独立 headless Chrome → exit 0。
- OC 首轮夹具对象引用错误；修正后复跑 → exit 0。
- 真实鼠标拖选探针 → exit 0。
- 生命周期/性能探针 → exit 0：并发 text+render 10/10 成功，并发双 render 10/10 图像与 mask 一致。
- C3/C6/C24/C28 `git apply --check` → exit 0；C29 → exit 1；`patch --dry-run --verbose` → exit 0，但需 fuzz 2、偏移 -8 行。

frontier: 非空。

### F1 高：碰撞仍以关闭前切片指针收尾，未覆盖原文不可选且投影保留不可达文本

- 文件：`src/client/reading/InPlaceLayer.tsx:535-546,559-561`；`tests/inplace-render.client.spec.tsx:449-469`；契约 `openspec/changes/translation-inplace-page/specs/orchestration/spec.md:62`。
- 最小反例：两个未译 unit `AAAA`、`BBBB` 使用同一 200×20 行框。独立 Chrome 实测 `AAAA.pointerEvents=none`、`BBBB=auto`；在 `AAAA` 区域 `elementFromPoint` 命中 `BBBB`，真实鼠标拖选为空。部分重叠时 `AAAA=[0,200]`、`BBBB=[100,300]`，代码仍关闭整个 `AAAA`，其独占的 `[0,100)` 也命中页面而非文本。
- 实际/期望：实际 `layerTextContent` 与全层 Selection 都含 `AAAA\nBBBB`，但 `AAAA` 无法通过指针选取；期望所有未覆盖可见原文保持可选取，且多个切片命中区互不重叠。
- 根因：碰撞处理是整片 `interactive:false`，没有拆分/裁剪命中几何；测试把该错误行为固化为预期。
- 建议：按重叠矩形拆分命中区，保留前切片非重叠部分；完全重叠时提供明确的选取歧义处理或逐字形 DOM 映射，并补 `elementFromPoint + 真实鼠标 Selection` 负锚。

### F2 高：同基线但源序交错的 run 被并成跨源区间行，后续源行几何丢失

- 文件：`src/client/pdf/page-blocks.ts:408-427`；`src/client/reading/InPlaceLayer.tsx:452-479`。
- 最小反例：源序 `A`（上基线）、`B`（下基线）、`C`（上基线），均无 EOL。生产 `pageBlocksResult` 生成 `B:[1,2]` 与 `ABC:[0,3]` 两行；`InPlaceLayer` 先消费 `ABC`，cursor 到 3，随后 `B` 被跳过。
- 实际/期望：实际只生成一个位于上基线的 `ABC` 切片，下基线可见 `B` 没有命中区；期望 `A/C` 与 `B` 分别使用各自真实行框，或整页拒绝歧义几何。
- 根因：`linesWithItems` 仅按基线、sourceLine 合并，用 min/max 源区间吞掉中间属于另一基线的 `B`；切片端又假设行源区间有序且不重叠。
- 建议：合并前验证源成员连续；交错时拆组或标记 fragmented 回退，并补同基线反向/交错源序探针。

### F3 高：mask 保留被裁剪或被图形遮住的文字，隐藏文字可劫持源墨色

- 文件：`src/client/pdf/pdf-runtime.ts:164-193`；`src/client/reading/inplace-background.ts:250-273,304-315`。
- 最小反例：真实 PDF.js 中先画红色 `HHHH`，再用白矩形遮盖；同处后画黑色 `H`。实际栅格只有 248 个黑色不透明像素，mask 却有 940 个红色不透明像素和 248 个黑色像素，分类返回 `ink: rgb(255,0,0)`。把裁剪放在文字外的 `clipped-separate` 夹具得到同样结果。
- 实际/期望：实际可见原文为黑色，译文却被染成隐藏的红色；期望 mask 只代表最终可见文字，或分类拒绝该行。
- 根因：`operationsFilter` 同时删除 `clip/eoClip` 和遮挡图形的 fill，得到的是“文本操作”而非“可见文本”；分类器又只遍历实际非地面像素，隐藏 mask 像素从未验证，却参与众数选色。
- 建议：保留裁剪语义；处理后续不透明遮挡，至少对 mask 有墨而实际为地面的像素做双向一致性拒绝；源墨色只从已验证的可见像素中选取。

### F4 高：near-ground 容差同时擦除浅图形并丢失浅色文字墨色

- 文件：`src/client/reading/inplace-background.ts:304-315,689-694`。
- 最小反例：白底正文旁放 10×10 的 `rgb(252,252,252)` 矩形。真实 PDF.js 栅格含 156 个该色像素，mask 在这些位置无墨，分类仍返回 `color/css=white`，补丁会擦掉矩形。另一夹具的 `0.99 g` 正文核心为 252，mask 不透明核心也是 252，分类返回无 `ink`，译文会回退到主题文字色。
- 实际/期望：实际浅图形被当地面覆盖，浅灰原文未应用 `rgb(252,252,252)`；期望 C24 拒绝非地面图形，C29 应用可采样的浅色源填充。
- 根因：`SCAN_GROUND_TOLERANCE=4` 在 mask 校验前把 252/255 视为地面。
- 建议：有 mask 时采用更严格的地面判定，并利用 mask alpha=0 区分抗锯齿文字与真实浅图形；补 252/255 边界用例。

### F5 高：行级众数/首个最大 alpha 使多色、半透明多色及 pattern 文字被单色劫持

- 文件：`src/client/reading/inplace-background.ts:250-273`；`src/client/reading/InPlaceLayer.tsx:329`。
- 最小反例：同一行红色 `HHHH` 加黑色 `H`，实际两种颜色均可见，分类返回整行红色。半透明夹具中较小的红色 `H` 在前、较大的黑色 `HHHH` 在后，两者 max alpha 均为 128，代码以 `>` 更新，首个红色像素胜出，返回 `rgba(255,0,0,.5)`。合成探针中一个 alpha=200 的红色像素也能压过 alpha=128 的黑色字。红蓝 tiling pattern 文字同样被压成红色。
- 实际/期望：实际黑字、pattern 或多数半透明黑字被统一染成少数/首个颜色；期望保留逐 run 颜色，或对多色/非纯色填充安全拒绝。
- 根因：`UnitLine` 只有一个 `color`，maskColor 又按整行众数或首个最强 alpha 选取。
- 建议：支持逐 run 墨色；否则检测多个不透明核心或最大 alpha 颜色并拒绝。无 opaque core 时不能以首个像素代表整行。

### F6 高：不可见/隐藏 OC 文本被当作可见空白行并生成译文

- 文件：`src/client/pdf/pdf-page-items.ts:61-82`；`src/client/reading/inplace-background.ts:304-315`。
- 最小反例：`/OC OFF` 的 PDF 实际栅格与 mask 均为全白，但 `getTextContent` 仍返回 `HHHH`，几何正常，分类返回 `color/css=white`；不可见渲染模式 `3 Tr` 得到相同结果。
- 实际/期望：实际隐藏内容会获得补丁和可见译文；期望隐藏/不可见文本保持隐藏，不生成覆盖。
- 根因：几何读取不携带可见性；空 mask 加空白实际栅格与“正常空行”无法区分。
- 建议：要求抽取行具有对应的可见 mask/实际墨迹，或从 operator list/OC 状态取得可见性；不可见行不得放置。

### F7 中：soft mask 文字的 mask 为空，正常可见文字被一律拒绝

- 文件：`src/client/pdf/pdf-runtime.ts:165-193`。
- 最小反例：半幅 luminosity soft mask 的文字，实际栅格左侧有 1249 个黑色像素，mask 非透明像素为 0，分类 `refuse`。
- 实际/期望：实际安全但拒绝正常可见文字；期望 mask 反映 soft mask 后的可见文字，或明确收窄支持契约。
- 根因：全局 filter 也过滤了定义 soft mask 的图形操作，PDF.js 得到空 soft mask。
- 建议：对 soft-mask/group 嵌套使用独立过滤策略，避免过滤其定义内容；补运行时正锚。

### F8 中：最终路径存在可测双 render 与 mask data URL 回归，r55 bench 未覆盖

- 文件：`src/client/pdf/pdf-runtime.ts:156-200`；`src/client/pdf/PdfPages.tsx:88-105,462-485`；`acceptance/runtime-background-bench-r55.json:8-9`。
- 最小反例：独立 Chrome 对同一两页 sample 做 10 轮 A/B，纯图像中位 13.5ms，当前 image+mask 中位 36.1ms，约 2.67×；每页额外持有 59,334 字符的 mask data URL。20 次重复 render 后 GC heap 仅增加约 19.5KB，未确认泄漏。
- 实际/期望：实际原文层也支付第二次 render 与 mask 编码/持有成本；r55 bench 使用 r52 bundle，且明确排除 PNG decode/getImageData。期望最终源码端到端性能证据，并无原层不需要的 mask 开销。
- 根因：`renderPage` 无条件双 render，`RenderedPdfPage` 同时携带两个 data URL。
- 建议：按需生成 mask、减少重复编码，并用最终 bundle 测 render+decode+分类+内存。

### F9 高：C29 mutation 对最终源码不干净适用，claims 的“33 killed”不可复现

- 文件：`openspec/changes/translation-inplace-page/acceptance/claims.tsv:25,29-30`；`acceptance/mutations/C29.diff:3-8`；`acceptance/mutations/C24.diff:3-8`；`acceptance/mutations/C28.diff:21-27`；`acceptance/runtime-counterexamples-r55.json:316-318`。
- 最小反例：`git apply --check C29.diff` → exit 1；系统 `patch` 需 fuzz 2、偏移 -8 行才可应用。且新增调用 `maskMatchesAt(index % width, Math.floor(index / width), index)` 向单参数函数传三参，会引入 TypeScript 参数错误。
- 实际/期望：实际 claims 全绿且 JSON 声称 33 个 mutation 全 killed，但最终 C29 patch 不干净适用；C24 仅关闭 mask 校验，C28 仅关闭碰撞，均未覆盖 alpha context、Form/OC/pattern/soft mask、遮挡/裁剪、多色合成及真实选取行为。
- 根因：mutation 基于旧源码且未做最终类型/适用性校验；测试把指针关闭固化为预期。
- 建议：对最终 SHA 重新生成可干净应用的 mutation，逐个跑类型检查与隔离 claims，并补齐上述新行为负锚。

已确认的正面事实：`alpha:true` 修复生效；普通 Form 图形未进入 mask；彩色背景上的半透明文字合成正确；可见 OC=ON 正常；旋转页安全回退；并发 render/text 与重复 render 未发现确定性失败。r55 text-mask 的源码/artifact SHA 与 8 个夹具哈希均匹配，runtime-evidence 14/14 匹配。这些不能抵消上述 frontier。

verdict: 不放行
