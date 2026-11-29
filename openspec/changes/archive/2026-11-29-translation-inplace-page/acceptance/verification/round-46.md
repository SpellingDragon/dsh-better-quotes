# round-46 独立只读终审报告

verifier: round-46 独立只读终审；未复用实施者结论。原仓、node_modules、.git、桌面 profile、用户浏览器均未修改；探针仅在 `/tmp/bq-r46-audit.zO04BM/`，测试副本在 `/tmp/bq-r46-tests.5NMyas/`。

scope: 最终 SHA 的 PDF 文本掩膜、背景合成、源切片、鼠标 Selection、按需缓存、claims 变异及 r56 证据绑定。

inputs: round-45、r56 五份 JSON、runtime-evidence.tsv、claims.tsv、C3/C6/C17/C24/C26/C28/C29、specs/design/tasks/ORCHESTRATION、指定源码与测试。

not-given: 未调用真实模型，未重跑全量、Windows、全部字体/DPI；未操作桌面应用或用户标签页。

commands:
- `shasum/git status` exit 0；artifact 与 installed 均为 `037ac3…a0055`，runtime-evidence 14/14 匹配。
- 七补丁 `git apply --check`、`patch --dry-run` 均 exit 0。
- 隔离 `tsc host/client` exit 0；五文件聚焦 Vitest exit 0，285 passed。
- 隔离变异：七条 claim 命令均 exit 1；C24 变异 `npm run typecheck` exit 2，其余 exit 0。
- Chrome 158 PDF/像素/真实鼠标探针 exit 0；`tests/share/export.spec.ts` exit 1。

frontier: 非空。

### F5 高：少数可见异色仍被整行单色覆盖

- 文件：`src/client/reading/inplace-background.ts:265-279`。
- 最小反例：同一行 8 个黑 H 加 1 个红 l，mask 有 776 个黑核心、30 个红像素；分类仍返回黑色并擦除红 l。黑 `ca=.5`、红 `ca=.8` 时，30 个红像素反而劫持整行为 `rgba(255,0,0,.8)`。
- 实际/期望：实际少数可见源色丢失、整行染错；期望逐 run 保色或拒绝。
- 根因：只检查首个有效 alpha 层，且层内 5% 阈值忽略少数颜色。
- 建议：任一可见异色均拒绝，或按 run 回填。

### F10 高：补丁 1px 外扩刷白框外邻线

- 文件：`src/client/reading/InPlaceLayer.tsx:351`。
- 最小反例：文字框左缘 17.06px，框外 16.2–16.4px 放蓝色竖线；分类通过，1px `box-shadow` 将框外 37 个蓝线像素刷白。
- 实际/期望：实际邻线背景被改；期望框外像素不变。
- 根因：分类只采样矩形，补丁却外扩 1px；r56 像素门只检查矩形内部，形成假绿。
- 建议：外扩环一并分类/禁止，或取消外扩并补框外像素门。

### F9 中：C24 变异可应用但类型检查失败

- 文件：`openspec/changes/translation-inplace-page/acceptance/mutations/C24.diff:7-8`。
- 最小反例：补丁可应用且测试被杀，但变异树类型检查产生 6 个 TS2345（`inplace-background.ts:313-328`）。
- 实际/期望：实际 claims 可红但变异非类型洁净；期望最终变异逐条 apply 后 typecheck 通过。
- 建议：重生成 C24 为保持窄化的类型安全变异。C29 已修复并通过。

### F11 中：r56 证据仍记旧源哈希

- 文件：`openspec/changes/translation-inplace-page/acceptance/runtime-fullbook-echo-r56.json:8`。
- 最小反例：r56 四份 JSON 仍记旧源哈希 `835d8d…`，当前源码及 runtime-evidence 为 `5dfc0d…`。
- 实际/期望：差异仅 JSDoc，功能未变，但违反 D5“任一哈希不一致证据作废”。
- 建议：最终源码定稿后重跑并重写证据。

正面证据: Chrome 真实鼠标完全/部分重叠及交错 B 选取通过；遮挡、裁剪、OC-off、Tr3、softmask、pattern 均拒绝；`rgb(252)` 浅文字保色；按需 mask/缓存聚焦测试通过；基线类型检查及 285 测试通过。

独立红项: 隔离复现为“missing session log”用例失败，给定 attachment 用例反而通过；根因同属未声明 `@deepseek-ai/dsh-session-log-export` 使用真实 helper 契约。它不是 PDF 变更引入，但若严格执行 tasks F2 全量门禁，仍是独立放行阻断。

verdict: 不放行。F5、F10 为用户可见产品阻断；F9、F11 为验收链阻断。
