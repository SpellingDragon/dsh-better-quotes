# round-27

verifier: HungerG，独立审者，≠实施者；未参与实现。

scope: 只读审计 `/Users/pengweiye/Documents/codes/dsh-better-quotes` 当前冻结工作树，HEAD `708163b3e2234f21365e76eddfb788bc14099580`。该变更主要处于未跟踪文件，以当前文件内容为准。仓库状态前后一致。

inputs: 通读顶层 proposal/design/tasks、orchestration C1–C24、五个产品域全部契约、claims.tsv、runtime-evidence.tsv；检查 PdfPages、page-blocks、InPlaceLayer、inplace-fit/background/projection、ReadingView、translation、选区观察器及相关测试。

not-given: 未直接打开 acceptance/verification/round-*.md，未采信 ORCHESTRATION；未 build/deploy、调用模型或操作桌面 UI。claims 变异未跑（未制作完整隔离副本）；禁止 build，故未验证“源码重建后”的产物一致性。

commands: 下列命令均在仓库根执行，逐条 exit 见原报告。
commands（cwd 为仓库根）:
- 指定六文件 Vitest：exit 0，6 文件/180 测试通过。
- 全部 translation-* 加 selection-observe/range：exit 0，12 文件/90 测试通过。
- `npm run typecheck`：exit 0。
- runtime-evidence 校验：exit 0；closure 01–05：各 exit 0。
- `shasum -a 256 lib/client.js /Users/pengweiye/Documents/codes/deepseek-harness/apps/desktop/.desktop-build/development/home/profiles/desktop/node_modules/dsh-better-quotes/lib/client.js`：exit 0；两者均为 `3242121a998eb08bbc7c7f77288c703f0ab83c3e8bcbc79a22102bca11aaf01d`。
- verify f：exit 1；仅结构错误：r25 缺 verifier 短语及一条 exit，r26 frontier 空、verdict 非放行；不记为产品缺陷。
- 探针命令 P：`cd /tmp/translation-inplace-grill-r27 && ./node_modules/.bin/vitest run --config vitest.config.ts --reporter=verbose`：exit 1，三项契约断言均失败。探针经真实 `usePdfReader → PdfPages → CardInPlace → groundBlocks/InPlaceLayer` 路径。
- `git diff --check; git status --short`：exit 0，未改仓库。

frontier:
1. 半透明背景被改成不透明。最小输入：单行 PDF，栅格 uniform RGBA `(255,0,0,16)`，译文“甲”。实际补丁 `rgb(255,0,0)`；期望保留 alpha 或整段拒绝、零补丁。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/inplace-background.ts:228-235` 丢弃 alpha，`PdfPages.tsx:331-338` 将其作为可覆盖底色。影响：透明彩色底、水印式淡色块视觉突变，违反 C3/C24。命令 P，exit 1。处置：保留完整 RGBA 或拒绝该单元，补生产路径负锚。
2. 纯空格槽被当有效译文并覆盖源行。输入：四条源行，译文 `甲  乙`。实际四补丁，译行为 `["甲"," "," ","乙"]`；期望零补丁、保留原文并标放不下。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/reading/inplace-fit.ts:109-110,313-318` 只排除 `undefined/""`，不排除视觉空白；`InPlaceLayer.tsx:213` 随之放行。影响：两条源行被抹成空白，违反 C16/C19。命令 P，exit 1。处置：空白槽使整单元失败。
3. 小字号相邻源行被并成一行。输入：两行 `A\nB`，1pt 字，基线差 1pt，归一后 1.333。实际一槽一补丁；期望两槽两补丁，或安全不译。根因：`/Users/pengweiye/Documents/codes/dsh-better-quotes/src/client/pdf/page-blocks.ts:192,374-380` 使用固定 1.5 单位容差。`pageBlocksResult` 与 `pageSegments` 共用 `linesWithItems`，规划端同受影响；文本文档流不经过此槽位机制。命令 P，exit 1。处置：按字号确定行容差或拒绝不可靠几何。

4. 切层节点身份/页几何、简单混译源序、复杂页闸门、旧页表/徽标移除及产物件间一致：在静态检查与 270 项用例内为空；未发现额外反例。

verdict: 不放行。现有全绿测试未覆盖上述三个生产路径反例，修复并复验前不能放行。

勘误：原报告的命令行将桌面安装件写成占位符；落档时按实际绝对路径补全，命令与 exit 结论不变。
