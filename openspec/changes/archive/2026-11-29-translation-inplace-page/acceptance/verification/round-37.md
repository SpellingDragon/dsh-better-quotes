# round-37 独立只读终审报告

verifier: 独立只读终审者 round-37（≠实施者）；只依据当前契约、源码、测试与自建探针，不采信历史验收结论。

scope: `translation-inplace-page` 的 C5/C19/C24/C28/C32 与运行证据；复核 round-36 四项修复，检查跨单元拒绝后的源切片、拒绝标记、背景误拒/性能、文字层身份变异和 benchmark 一致性。

inputs: 当前 orchestration/spec、design、claims/runtime JSON；`src/client/reading/{inplace-background,InPlaceLayer}`、`src/client/pdf/{page-blocks,PdfPages}` 与对应测试；自建探针、变异和性能对照位于 `/tmp/dsh-r37-audit/repo`。artifact/installed SHA-256 实测 `5e6374f9bbdc15b13a64f387a0158ccb02683cd11e234d327429c9f949b4f032`。

not-given: 不调用真实模型、不修改原仓；未重跑桌面、全书或完整 claims/mutation。未验证其他字体/PDF 引擎及 Windows；真实字体探针覆盖 serif/sans-serif 指定反例，不代表全部字体穷举。

commands:
- 7 个聚焦测试文件：`npx vitest run tests/inplace-background.spec.ts tests/inplace-geometry.spec.ts tests/inplace-render.client.spec.tsx tests/inplace-pages.client.spec.tsx tests/reading-view.client.spec.tsx tests/reading-pdf-live.client.spec.tsx tests/translation-model.spec.ts --reporter=dot` → exit 0，255/255。
- `npm run typecheck` → exit 0。
- `npx vitest run tests/r37-counterexamples.spec.tsx --reporter=verbose` → exit 1，3 个反例失败。
- 真实字体/点阵 Chrome 探针 → exit 0，取得 F3/F4 实际拒绝。
- 生产 `InPlaceLayer` SSR + CSS 的 Chrome 指针探针 → exit 0，三处命中均为 `small`。
- 仅删除 `pdfDocument` 的 C32 定向测试 → exit 0，变异存活。
- 128 上限 A/B 性能探针 → exit 0。
- 原仓 runtime-evidence SHA-256 全量核对 → exit 0，12/12。

frontier: 非空（F1–F7）

### F1 高 C28：跨单元拒绝后的原文切片重叠并劫持指针

- 文件：`src/client/reading/InPlaceLayer.tsx:399-417,441-451`；`src/client/pdf/page-blocks.ts:727-748`。
- 反例：`BIG\nsmall\nThird`。u1/u2 跨单元交叠全部拒绝，u3 正常放置。两个保留原文切片 `BIG`、`small` 都得到 `top:0;height:191.2px;pointer-events:auto`。Chrome 在 y=20/60/120 的 `elementFromPoint` 全部命中 `small`。
- 实际/期望：`BIG` 区域实际选取 `small`；期望各未覆盖切片命中区互不重叠。
- 根因：多个无 block 切片处于同一前后 block 区间时直接复用同一 `previousBottom/nextTop`，没有按切片序号细分。
- 建议：对每个 gap 内的 source parts 按序划分；补两个 overlap-rejected unit 位于 placed unit 之前/之间的 Chrome 断言。

### F2 中 C5/C19：安全拒绝的 ready unit 被标成“待译”

- 文件：`src/client/reading/InPlaceLayer.tsx:273-280`。
- 反例：F1 的 u1/u2 均为 `ready + text`，被 `pageBlocksResult` 删除 block。
- 实际/期望：两个标记均为“待译”；按 02 design 应为“未译（放不下）”。runtime JSON 中 500 页的 4 个 waiting 正是该路径。
- 根因：block 不存在同时表示“无几何”和“几何不安全”，渲染层丢失拒绝原因。
- 建议：从几何阶段传递 `unplaceable` 原因；安全拒绝标 blocked，无几何才标 pending。

### F3 中 C24：点阵检测误拒普通文字

- 文件：`src/client/reading/inplace-background.ts:316-338,409-453`。
- 反例：U+283F 盲文点字以 2×3、每点 1px、间隔 2px 栅格化，Q=1.5、10px、白底黑字，实际 `refuse`。真实 Chrome 字体矩阵中，serif 10px、Q=1 的 `::::::` 与 `""""""` 也被相邻一维稀疏检测拒绝。
- 实际/期望：整 unit 保留并标记；普通标点/盲文可按文字覆盖。
- 根因：纯像素形状把重复标点与纹理等同，没有利用字符/run 身份。
- 建议：glyph range 内的点阵判据需字符级证据；提高最小网格规模或排除已知点状文字，并补真实字体负锚。

### F4 中 C24：粗体中文竖画被误判为长竖线

- 文件：`src/client/reading/inplace-background.ts:255-257,377`。
- 反例：真实 Chrome、sans-serif bold `田`、20px、Q=1/2/3，白底黑字且 glyphBox 覆盖文字，均返回 `refuse`；探针命中 `vertical-rule`。
- 实际/期望：拒绝普通粗体字；应保留黑灰粗标题笔画并允许覆盖。
- 根因：竖线阈值最高仅 `1.25em`，粗体连通竖画可连续超过该长度。
- 建议：长线判据要求笔画伸出 glyph range 或触及框缘；补粗体 CJK 控制。

### F5 中 C24：取消 128 上限后连通体重复遍历，局部性能回退

- 文件：`src/client/reading/inplace-background.ts:621-684`。
- 反例：400×42、Q=3、995 像素连通黑色笔画。当前源码 5 次约 `72.5/62.9/65.0/63.5/63.2ms`；128 上限对照约 `20.1/10.7/10.6/10.3/10.3ms`。
- 实际/期望：单行最坏约 63ms，超过 runtime JSON 的 24 行中位 35.4ms；应完整判定但不重复遍历同一组件。
- 根因：每个满足横纵 run 门槛的像素都重新 BFS 整个同色连通体，近似 O(N²)。
- 建议：每次 scan 按颜色/连通组件缓存判定结果，再完成包围盒与填充率计算。

### F6 中 C32：现有 C32 测试未独立钉住 document 身份

- 文件：`tests/reading-pdf-live.client.spec.tsx:226-249`；`acceptance/mutations/C32.diff:6-11`。
- 反例：隔离副本仅从 `layerIdentity` 删除 `pdfDocument`、保留 text/page，C32 定向测试仍 exit 0。
- 实际/期望：document-only 变异存活；应被 C32 击杀。
- 根因：测试同时换 document 和 text，text 身份变化掩盖 document 遗漏；C32.diff 同时删除两字段。
- 建议：拆成同 text 换 document、同 document 换 text、换 page 三例及三个单字段变异。当前实现三字段齐全，未发现现行串文档 host。

### F7 低 证据一致性：背景 benchmark 数字与 JSON 不符

- 文件：`ORCHESTRATION.md:104`；`acceptance/runtime-background-bench-r47.json:5-7`。
- 反例：台账写中位 `36.11ms`、p95 `36.26ms`；JSON 实为 `35.418916ms`、`37.811292ms`、max `38.563208ms`。
- 根因/建议：数字来自不同运行；应从同一 JSON/命令生成台账并绑定运行环境。

verdict: 不放行

## 已检查且未发现新问题的边界

- round-35 六项对应回归均通过；round-36 大型异形图形、2×3 点格、跨单元零 block、换文档 host 负锚通过。
- 当前 C32 的异步取消、staged 身份校验、document/page/text 三层身份未发现现行竞态；缺的是 F6 的独立测试覆盖。
- 空/不可见槽、窄行、截断 run、旋转/复杂页、闭标点、余槽迁移、补丁端点选区、源序投影等既有边界未发现新反例。
- runtime-evidence 12/12 SHA-256 绑定一致，artifact/installed 均为 `5e6374f9…`；哈希通过不覆盖上述语义反例。
