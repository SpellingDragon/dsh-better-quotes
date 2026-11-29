# round-14
verifier: general-purpose subagent（独立，≠实施者，只读；唯一写入为本文件）
scope: openspec/changes/translation-inplace-page（ORCHESTRATION.md、design.md、specs/orchestration/spec.md、changes/01-block-geometry/{tasks,design}.md、changes/05-acceptance/tasks.md、acceptance/claims.tsv、acceptance/mutations/C12.diff、acceptance/red/C12.log、verification/round-13.md）；src/client/pdf/page-blocks.ts（pageSegments 440–489、linesOf 256–279、placeItems 161–200、页级闸门 366–376）、src/client/pdf/pdf-page-items.ts（24–74）、src/client/pdf/PdfPages.tsx（183–203、226–243）、src/client/reading/translation.ts（90–137、229–239）、src/client/reading/ReadingView.tsx（699–760、981–1039、1706–1715）、src/client/reading/TranslationDialog.tsx（48、79–108）、src/client/interaction.ts（860–905）、src/lineage/translation-store.ts（546–555）；tests/translation-model.spec.ts、tests/inplace-geometry.spec.ts；全量 npx vitest run、npm run typecheck；真实书探针 /tmp/agentic_ai_guide.pdf（733 页）经 esbuild 打包的只读 Node 探针（/tmp/r14-probe，仓外）复跑 pageSegments/planPdfUnits 的段级不变量。
inputs: 用户裁定「需要重新分块，并且给块带定位信息，翻译后再重填」的实施转述（pageSegments、readPageItems、planPdfUnits/planPdfDocumentUnits、ReadingView 异步规划、C12 四件套）；声明书内契约源（spec.md:53、claims.tsv:13、01 tasks:6、ORCHESTRATION.md:55/56/75、design.md:46、01 design:9）；闸门要求 claims f 须 78 PASS、12 个变异击杀、全量 777。
not-given: 实施者完整 diff（实现文件均未跟踪，无 git 基线）；Desktop 真机与任何模型调用；Ω 的内部假设未提供；round-13 报告在档可读，但本轮裁决不以其结论为依据（只用于定位上轮已查面）。
commands:
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0（40 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0（写前 79 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0（7 PASS，含正反例）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review openspec/changes/translation-inplace-page → exit 0（92 PASS / 0 FAIL）
- validate.sh sub openspec/changes/translation-inplace-page/changes/{01-block-geometry,02-inplace-render,03-layer-switch,04-quotes-selection,05-acceptance} → 各 exit 0（各 14 PASS）
- npx vitest run → exit 0（103 文件 / 777 测试全绿）
- npm run typecheck → exit 0（tsconfig.host + tsconfig.client）
- find . -path ./node_modules -prune -o -path ./.git -prune -o \( -name '*.orig' -o -name '*.rej' \) -print → exit 0（0 行）
- grep -rn "console\.\(log\|debug\|warn\|info\)\|debugger" src → exit 1（无匹配，预期）
- patch -p1 --dry-run -i openspec/changes/translation-inplace-page/acceptance/mutations/C12.diff → exit 0（patching file 'src/client/reading/translation.ts'）
- validate.sh claims openspec/changes/translation-inplace-page f → exit 0（78 PASS / 0 FAIL；C1–C12 共 12 条「变异击杀」；C12「命令与叶一致、非空转、点名用例在场、绿、红日志在档、变异击杀」全 PASS）
- shasum -a 256 src/client/reading/translation.ts（claims f 前/后）→ exit 0 且同一 de23ff02ce8eac4ef237af11d109a217caf9063cb909823ab93ba64882d40b17；mtime 回到 22:03:46
- /tmp/r14-probe/repo（仓外副本，node_modules 软链）npx vitest run tests/translation-model.spec.ts -t "plan: a PDF plans one unit per layout segment" → exit 0（1 passed / 4 skipped）；应用 C12.diff 后同命令 → exit 1（AssertionError: expected [ 'page-1-block-1', …(3) ] to deeply equal [ 'page-1-block-1', 'page-1-block-2' ]，tests/translation-model.spec.ts:59）
- node /tmp/r14-probe/probe.mjs /tmp/agentic_ai_guide.pdf → exit 0（733 页：596 prose/137 complex/0 unaligned；9580 单元；122→13、123→8、287→4、60→15、120/733→0 段；计划 offset 切片全等、id 唯一）
- node /tmp/r14-probe/probe3.mjs /tmp/agentic_ai_guide.pdf → exit 0（2830 处相邻段区间真重叠 / 317 页；1917 段含段矩形外的行文字；3146 段图层行框多于段行框、697 段更少、5737 相等；2104 段不足 12 字符、1275 段不足 5 字符、最短 1）
- node /tmp/r14-probe/probe4.mjs /tmp/agentic_ai_guide.pdf → exit 0（3304 段与同页另一段同文或是其子串 / 344 页；多覆盖字符 45379/1431365 ≈3.2%）
- node /tmp/r14-probe/probe6.mjs（单页计数）→ exit 0（p60 7/15、p63 27/51、p122 0/13、p123 3/8、p159 53/74、p287 1/4 段重复或碎片）
- node /tmp/r14-probe/probe7.mjs /tmp/agentic_ai_guide.pdf → exit 0（单元内「整行等于本页页码」0 命中）
- 冻结核验：436 个「modified+untracked」文件 (mtime,size) 清单 sha256 1e81cdd5b23f8c86274e5f39e19e170ecb9113592b459281408d5b1184c30742，跑完全部闸门后复取完全一致（diff exit 0）；git status --porcelain 116 条前后不变
frontier:
- F1（阻断；C12 核心不成立）真实书上「一段=自身源区间+自身行框、译文填回本段行框」不成立：9580 段中 2830 处相邻段源区间真重叠（317/596 正文页），1917 段含段矩形之外的行文字（外行 run 15141 个），3304 段与同页另一段同文或是其子串（344 页；p63 27/51、p159 53/74、p60 7/15；p122 0/13），1275 段不足 5 字符（"d "、"2"、"x"）；层按 unit 区间重推行框（PdfPages.tsx:195→page-blocks.ts:377–407），故 3146/9580 段的译文会铺到本段行框之外（697 段相反被 MIN_SLOT_EM 丢行）。根因：pageSegments 以行分组后取组内 item 字符 min/max（page-blocks.ts:464–471），不校验区间内字符是否都属于该组；linesOf 按基线 1.5 容差分行（:256–279），上下标/公式行被切成独立「段」，而页级闸门只认多栏/等宽（:444–447），数学/图表/表格页仍判 prose。证据页：p34 seg13⊂seg14、p38 seg5⊂seg6、p45 seg13（8 个外行 run，混入多个图框标签）、p52 seg3–seg7（图标签）、p63 seg30（101 个外行 run；整页 51 段）、p159 seg4–seg23（整页 74 段）。spec.md:53 的「几何段落：…一段连续行」「MUST 填回该段自己的行框」与 ORCHESTRATION.md:55 的「层无需改动——每单元本就按自己的行框回填」均与实测相反。
- F2（契约面）spec.md:53 新 Requirement 三句 MUST 只有「该段的译文…（[C12]）」带 id：首句（切分+段区间/行框）与末句「页边距内的书印页码/页眉 MUST NOT 进入任何单元」无 [Cn]，违反 spec.md:2 的「每条 MUST/MUST NOT 句末携带唯一 [Cn]」与 05 tasks:7 的「一句一 id」；claims.tsv:13 的 C12 点名测试只断言「给定段→按段出单元」的两段合成页（tests/translation-model.spec.ts:48–65），不咬合切分本身与边距排除，`segments:` 用例仅出现在闭合表（ORCHESTRATION.md:75）不在 C12 的 test 字段——claims f 全绿而 F1 未被发现的结构原因。
- F3（文档/成本诚实性）D6（design.md:46）与 ORCHESTRATION.md:55/75 只记旧粒度与「边距不入段/复杂页 0 段」，未记 F1 的碎片/重叠/重复与「层行框可宽于段行框」；「真机计划已验」只验了计数（我逐项复现 9580 与页级段数），未验段级不变量；新规划成本无记录（实测 733 页：取全页文本 2.56 s、切段 145 ms、规划 7 ms，Node/pdfjs 顺序读；忙碌态可覆盖，但 D6/01 design 无数字或边界说明）。
verdict: 不放行

## 一、冻结证据

- 开始前（22:05）与全部闸门、变异、探针之后（22:16 前后）各取一次 436 个「modified+untracked」文件的 (mtime, size) 清单：两份文件 sha256 同为 `1e81cdd5b23f8c86274e5f39e19e170ecb9113592b459281408d5b1184c30742`，`diff` exit 0；`git status --porcelain` 前后均 116 条，HEAD 未动（708163b）。
- `claims f` 对 12 个变异逐个「备份→patch→跑→还原」，claims.py 以 `cmp` 复核还原；C12 目标 `src/client/reading/translation.ts` 跑前/跑后 sha256 同为 `de23ff02…`，mtime 回到 22:03:46（copy2 还原秒级保真）。全树无 `.orig/.rej`，src 无 console/debugger。
- 我的探针与 C12 复演全部在仓外：`/tmp/r14-probe`（打包后的 page-blocks 纯函数 + pdfjs 读 `/tmp/agentic_ai_guide.pdf`；C12 复演用 `/tmp/r14-probe/repo` 最小副本 + node_modules 软链）。工作树未被这些操作写入。
- 唯一新增文件是本报告（写入后复核见第八节）。

## 二、闸门复跑（全部按声明值复现）

- claims s5：exit 0（表头/id 唯一/登记覆盖/无悬空 id；C1–C12 逐条非空转、点名用例在场、绿）。
- claims f：exit 0，78 PASS / 0 FAIL；12 条「变异击杀 (failed=2)」齐全（C1–C12）；C12 另过「命令与叶一致、非空转、点名用例在场、绿、红日志在档」。
- verify s5（写前）：exit 0，79 PASS；selftest：exit 0，7 项正反例全过（输出中的 `FAIL=4` 是反例断言的一部分）；review：exit 0，92 PASS；五个 sub：各 exit 0、各 14 PASS。
- 全量 `npx vitest run`：103 文件 / 777 测试全绿（与声明 777 一致；round-13 为 775，增量 2 即 segments/plan 用例）。`npm run typecheck`：exit 0。残留与调试日志：0。

## 三、C12 变异与红日志

- `C12.diff` 唯一 hunk 与现行 `planPdfUnits` 的段分支同址（translation.ts:98–99）：把 `segmentsOf?.(page.pageNumber)` 改为 `undefined`，即规划器忽略段、退回按空行块。`patch -p1 --dry-run` 1/1 成功。
- 仓外副本未变异基线：`-t "plan: a PDF plans one unit per layout segment"` exit 0（1 passed / 4 skipped，tests/translation-model.spec.ts:48）。应用变异后同命令 exit 1，`AssertionError: expected [ 'page-1-block-1', …(3) ] to deeply equal [ 'page-1-block-1', 'page-1-block-2' ]`，落在 :59 的 id 断言——与 `acceptance/red/C12.log` 同一断言、同一读数、同一 `1 failed | 4 skipped` 形态。击杀由断言（非收集错误）产生。
- 还原：claims f 的 cmp 通过；工作树 sha256/mtime 与基线一致（见第一节）。

## 四、分段与规划实现（F1 的代码与实证）

- 规划器本身正确：`planPdfUnits` 的段分支逐段出单元（translation.ts:99–116），空段只跳过不占 id（:103），无段页仍推进偏移（:115、:134）；`planPdfDocumentUnits` 只对 text 页取几何（:234–238），复杂页 `[]` 与不可描述页 `undefined` 区分（:237），后者回退空行块（:118–133）。真实书复跑：9580 单元、id 唯一、每单元 `PROJ.slice(offset, offset+length) === sourceText` 全部成立（含 137 个夹在中间的复杂页）——**偏移/ id 隐患不存在**。C12 测试对「complex 页在后、其后无页」的偏移传播未直接断言（tests/translation-model.spec.ts:50–56 的 page 3 是末页），属测试缺口而非实现缺陷（真书探针已覆盖）。
- 分段本身在真实页上不成立（F1）：`pageSegments` 先按基线分组（page-blocks.ts:452–463），组内再按「字号变化 >15% / 左缘位移 >1.5em / 行距 >3em」断段；取源区间时把本段各行矩形内命中的 item 字符取 min/max（:464–471），不校验区间内是否混入别行的字符，也不校验区间是否与同页他段重叠。基线分组对数学排版致命：上下标/公式片段各成一行、各成「段」（p63 51 段、p159 74 段），行内公式还会把一句话切成「段」（p34 seg13 的 42 字符整段落入 seg14 的区间；p34 seg11 "∗ " 仅 2 字符；p159 seg4–seg23 反复出现同一公式文本）。
- 消费面：`PageSegment.lines/rect` 在 src 中无消费方——`planPdfUnits` 只用 start/end，manifest 不带行框；层由 unit 区间重新求框（PdfPages.tsx:183–203 缓存 + `pageBlocksResult({...read, units: ranges})`；226–232 取用；243 投影），因此「段行框」只在纯函数/测试里成立，实际绘制的框是第二次推导，二者在 3146 段上不一致（层框更宽=铺到段外行；697 段更窄=MIN_SLOT_EM 丢行；5737 段相等）。这与 spec.md:53「填回该段自己的行框」及台账「层无需改动」直接冲突。
- 边距：`pageSegments` 以基线带（顶 5%/底 7%）排除边距行（:449–451），段行框不含边距行；真实书上没有任何书印页码/页眉文字进入单元（probe7：全册 0 个单元的任一行等于本页页码）。但区间仍可包住边距带内的字符：40 段（p63/140/193/232/295/297/306/320/324/480），全部是公式字形落在底带（如 p140 "∞∑ k=0"、p232 "P+M−1"），非页码。故「书印页码不入单元」在本册成立；「边距带文字不入任何单元」按实现自己的边距判据不成立（末句无 id，见 F2）。

## 五、异步规划与既有路径（正常面）

- 忙碌/失败：`setTranslateBusy(true)` 在 await 规划之前（ReadingView.tsx:1006），`finally` 清（:1038），`catch` 把原因写入 `translationFailure`（:1036–1037）；对话框 `busy` 时禁用开始并显示「creating」，`canStart` 也排除 loading/failure（TranslationDialog.tsx:48、108）。忙碌语义保持。
- 首单元：`currentPage` 在规划 settle 后读取（ReadingView.tsx:1010–1012），首单元与打开页取同一值（:1034）——语义由「点击时可见页」变为「规划完成时可见页」，两者自洽；大书规划约 2.6 s（探针），窗口内滚动会改变所选页，属可接受的行为变化，无测试钉住。
- 空计划：`firstUnitId === undefined` 时清忙态并静默返回（:1013–1016），对话框停留、无提示；该路径在旧同步计划下也存在（无文本页），本变更使其覆盖「整册均为复杂版式页」的 PDF，属既有形态扩大，未立 frontier。
- 取消：忙碌中取消仍会在规划 settle 后打开译文（TranslationDialog 的取消/遮罩/Esc 未与 plan 联动，ReadingView.tsx:1717）；旧异步段（openTranslation 会话创建）同样如此，窗口因规划而变长，属 UX 观察。
- 旧索引与既有译文：重开走 `openTranslation` 的既有引擎早退（interaction.ts:872–876），不发新 manifest；层仍以 index 的 `sourceOffset/sourceLength` 求页内区间（ReadingView.tsx:751–758），故既有按整页计划的 652 段译文照旧显示。若重发 manifest，宿主按 id+sourceHash 合并、变更单元重置为 missing（translation-store.ts:546–555），不会把旧译文挂到新段上。文本文档路径未动（ReadingView.tsx:999–1000，`planTextUnits`），777 测试覆盖。
- 若规划中途文档被释放：`readPageItems` 返回 undefined（pdf-page-items.ts:40–71 捕获），该页退回空行块（其后各页按各自读取结果），计划可呈混合粒度；未观察到测试覆盖，属低危观察。

## 六、契约与台账面（F2/F3 的定位）

- spec.md:53 三句 MUST 仅一句带 [C12]；文件头 spec.md:2 的约定与 05 tasks:7 的「一句一 id」被新 Requirement 破坏；claims s5 的机判只查 id 唯一/覆盖/悬空，不查句级绑定，故未红。
- claims.tsv:13（C12）的 test 字段仅覆盖规划器；01 tasks:6 的叶验证命令与 claims 命令一致（claims f「命令与叶一致」PASS，仅多 `--reporter=verbose`）。ORCHESTRATION.md:75 闭表把 `segments:`（inplace-geometry）列为 C12 承载，但该用例只验合成页（标题/两行段/页脚），不验真实页的区间自含、无重叠、段行框与层行框一致——这正是 F1 逃过验证的原因。
- 台账 ORCHESTRATION.md:55 称「真机计划已验」「层无需改动」；:56 只记层首开成本，未记规划成本；design.md:46 未记数学/图表页的碎片与重叠。D6 对「旧整页译文沿用旧粒度」是诚实的（与 interaction.ts:872–876、translation-store.ts:546–555 一致）。

## 七、未查面

- Desktop 真机未运行、零模型调用：F1 的「铺到段外行」由代码与纯函数探针证明，未做像素级截图；真实渲染下重叠补丁的视觉后果未取证。
- 探针是可复现的 Node/pdfjs 复刻（按 readPageItems 的归一逐项照做，页文本按抽取规则拼接），与实现共享同一 page-blocks 源码；9580 总段数与 122/123/287/60/120/733 页段数与实施者探针逐项相同，但探针不是浏览器 Worker 环境。
- 实施者完整 diff 不存在（文件未跟踪），F1 的归因依据是现行源码与探针，不是相对基线的变更面。
- 未跑 5.3 真机取样与 S1–S10；本轮不涉及。

## 八、写入后复核

- 本文件为唯一新增：写入后 436 个基线文件的 sha256 清单与基线逐一相同，差分仅有本文件一行；`git status --porcelain` 仍 116 条。
- 写入后 `validate.sh verify … s5`：exit 0（85 PASS / 0 FAIL，含 r14 六项结构）。注意：s5 阶段不要求末轮放行；若后续运行 `verify f`，本轮的 frontier 非空/不放行会如 round-2/round-13 所述成为预期红。
