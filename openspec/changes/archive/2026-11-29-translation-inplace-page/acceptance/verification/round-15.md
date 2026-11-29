# round-15
verifier: general-purpose subagent（独立，≠实施者，只读；唯一写入为本文件）
scope: openspec/changes/translation-inplace-page（ORCHESTRATION.md、design.md、specs/orchestration/spec.md、changes/01-block-geometry/{tasks,design}.md、changes/05-acceptance/tasks.md、acceptance/claims.tsv、acceptance/mutations/{C12,C13,C14,C15}.diff、acceptance/red/{C12,C13,C14,C15}.log、verification/round-14.md）；src/client/pdf/page-blocks.ts（pageSegments 457–519、linesWithItems 267–293、pageBlocksResult 383–426、MIN_SLOT_EM 418）、src/client/pdf/pdf-page-items.ts（24–74）、src/client/reading/translation.ts（90–137、229–244）、src/client/reading/ReadingView.tsx（980–1040）、src/client/pdf/PdfPages.tsx（183–243）、src/client/reading/InPlaceLayer.tsx（46–52）；tests/translation-model.spec.ts、tests/inplace-geometry.spec.ts；全量 npx vitest run、npm run typecheck；真实书 /tmp/agentic_ai_guide.pdf（733 页）经 esbuild 打包的只读 Node 探针（/tmp/r15-probe，仓外）复跑 pageSegments/planPdfUnits 与页边距、层槽位不变量；另在仓外副本 /tmp/r15-probe/repo 做「删闸门」回归实验。
inputs: 用户第十六轮（round-15）派发令：round-14 三项（F1 段区间夹带/重叠/碎片页未闸门、F2 一句多 MUST 无 id、F3 台账称层无需改动）的修复转述；声明书内契约源（spec.md:53、claims.tsv:13–16、01 tasks:6–9、ORCHESTRATION.md:55/56/63–76、design.md:46、01 design:7/9）；闸门期望 claims f 96 PASS、15 变异击杀、全量 779。
not-given: 实施者完整 diff（实现文件均未跟踪，无 git 基线）；Desktop 真机与任何模型调用；Ω 的内部假设未提供；round-14 报告在档可读，但本轮裁决只以其定位上轮已查面，不以结论为依据。
commands:
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0（49 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（96 PASS / 0 FAIL；15 条「变异击杀 (failed=2)」）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5（写前）→ exit 0（85 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0（7 PASS，含反例 FAIL=4）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review openspec/changes/translation-inplace-page → exit 0（92 PASS / 0 FAIL）
- validate.sh sub openspec/changes/translation-inplace-page/changes/{01-block-geometry,02-inplace-render,03-layer-switch,04-quotes-selection,05-acceptance} → 各 exit 0（各 14 PASS）
- npx vitest run → exit 0（103 文件 / 779 测试全绿）
- npm run typecheck → exit 0（tsconfig.host + tsconfig.client）
- find . -path ./node_modules -prune -o -path ./.git -prune -o \( -name '*.orig' -o -name '*.rej' \) -print → exit 0（0 行）
- grep -rn "console\.\(log\|debug\|warn\|info\)\|debugger" src → exit 1（无匹配，预期）
- patch -p1 --dry-run -i acceptance/mutations/{C13,C14,C15}.diff → 各 exit 0（各 1/1 patching file）
- shasum -a 256 对 443 个在场「modified+untracked」文件（另 1 个为已删除的 tsconfig.build.json）跑前/跑后 diff → exit 0（内容按文件全同）；(mtime,size) 清单仅差「absent」占位
- node /tmp/r15-probe/probe.mjs /tmp/agentic_ai_guide.pdf → exit 0（733 页：prose 233 / fragmented 363 / complex 137 / unaligned 0；1201 段；相邻重叠 0；段矩形外行文字 0；prose 段内边距字符 0；层槽位 1176 等 / 25 少 35 行 / 0 增）
- node /tmp/r15-probe/probe2.mjs /tmp/agentic_ai_guide.pdf → exit 0（1564 单元、id 唯一、切片全等；fragmented 每页恰 1 整页块、complex 0 单元、prose 页均有单元；24 组 fragmented→prose→fragmented 混合段保留段 id/偏移）
- node /tmp/r15-probe/probe3.mjs /tmp/agentic_ai_guide.pdf → exit 0（含边距 run 的 362 个 fragmented 页全部 362/362 在整页块内命中边距 run，共 2904 个；另 1 个 fragmented 页无边距 run；prose 页 233 个，单元内命中 0）
- node /tmp/r15-probe/probe4.mjs /tmp/agentic_ai_guide.pdf → exit 0（仓外去闸门副本：重叠页 320 + 碎片页 231，并集 363 = 现行 fragmented 页数）
- node /tmp/r15-probe/probe5.mjs /tmp/agentic_ai_guide.pdf → exit 0（prose 1201 段：不足 5 字符 10 段、不足 12 字符 74 段、最短 1）
- /tmp/r15-probe/repo（仓外副本，删 page-blocks.ts:482–485 与 509–517 两处 fragmented 闸门）npx vitest run → exit 0（103 文件 / 779 测试仍全绿）
frontier:
- F1（阻断；C15 与回退档直接冲突）：fragmented 页的整页块单元文本包含页眉/书印页码——probe3 全册含边距 run 的 362 个 fragmented 页全部（362/362）在单元内含边距 run（共 2904 个；另 1 个 fragmented 页无边距 run；例 p12 单元含 "H. Roitman"、"The Hitchhiker's"、"320"、"12"）。spec.md:53 的「页边距内的书印页码/页眉 MUST NOT 进入任何单元（[C15]）」与 design.md:46「页边距的文字不进单元」在此类页上不成立；根因是 translation.ts:241 令 fragmented/unaligned 走空行块回退，translation.ts:118–133 对整页 source 切块，而 page-blocks.ts:466–468 的边距过滤只在 pageSegments 内。C15 的点头测试与叶只验「边距不入段」（tests/inplace-geometry.spec.ts:189–209、01 tasks:9），回退单元不在断言面内；台账 ORCHESTRATION.md:56 仅写「回退整页块（近似，文本仍是自己的）」，未披露边距随之入单元。
- F2（阻断；C13 点名用例不走 fragmented 档）：tests/translation-model.spec.ts:72–77 的 text='aa bb cc' 与 items 'aa'/'bb'/'cc' 不能复现抽取（page-blocks.ts:200–201 返回 undefined），probe 判 layout='unaligned'；把 text 换成 'aabbcc'（同 items）才得 'fragmented'。tests 全树无 'fragmented' 引用；仓外副本删掉 page-blocks.ts:482–485、509–517 两处闸门后全量 779 仍绿。故 C13 变异（translation.ts:241 的 else 分支）实际经 unaligned 分支击杀，round-14 要求的新增「重叠/碎片」判据没有任何断言咬合。
- F3（契约面；闭表未随四 id 拆分更新）：ORCHESTRATION.md:63–76 的「断言面闭合对账」仍只有 C1–C12 行；C13/C14/C15 无行，且 C12 行（:76）仍写「页边距不入单元，复杂版式页不出单元」并把 `segments:` 计为 C12 承载测试，与同档 :56「C12 拆为四句四个 id」及 05 tasks:7 的「逐 [Cn] 条与断言名一一对应」矛盾；design.md:46 D6 亦仍为无边距例外的绝对表述。
verdict: 不放行

## 一、冻结证据

- 开始前与全部闸门、变异、探针之后各取一次「modified+untracked」444 个条目（443 个在场文件 + 1 个 tracked-deleted 的 tsconfig.build.json）的 sha256 清单：两份逐行相同（`diff` exit 0）；(mtime,size) 清单逐行相同，唯一差异是第二次把已删除文件写成 `absent`。`git status --porcelain` 前后均 116 条，HEAD 未动（708163b）。
- claims f 对 15 个变异逐个「备份→patch→跑→还原」，claims.py 以 `cmp` 复核；两个目标文件 `src/client/reading/translation.ts`（2ea934f6…）与 `src/client/pdf/page-blocks.ts`（d0001461…）跑前/跑后 sha256 相同，mtime 亦相同。C13/C14/C15 的 `patch -p1 --dry-run` 各 1/1 成功。
- 我的探针全部在仓外：/tmp/r15-probe（esbuild 打包的 page-blocks 纯函数 + pdfjs 读 /tmp/agentic_ai_guide.pdf）与 /tmp/r15-probe/repo（仓外副本 + node_modules 软链，做删闸门实验）。工作树未被这些操作写入；全树无 `.orig/.rej`，src 无 console/debugger。
- 唯一新增文件是本报告（写入后复核见第八节）。

## 二、闸门复跑（与声明值逐项一致）

- claims s5：exit 0，49 PASS / 0 FAIL（表头/id 唯一/双向闭合/15 行非空转且点名/绿）。
- claims f：exit 0，96 PASS / 0 FAIL；C1–C15 共 15 条「变异击杀 (failed=2)」齐全；C12–C15 另各过「命令与叶一致、非空转、点名用例在场、绿、红日志在档」。
- verify s5（写前）：exit 0，85 PASS / 0 FAIL；selftest：exit 0，7 项含正反例；review：exit 0，92 PASS / 0 FAIL；五个 sub：各 exit 0、各 14 PASS。
- 全量 `npx vitest run`：103 文件 / 779 测试全绿（与声明 779 一致；round-14 为 777，增量 2 即 C13/C14 两个 planner 用例，C15 复用既有 segments 用例）。`npm run typecheck`：exit 0。残留与调试日志：0。

## 三、C12–C15 变异与红日志

- C12.diff：把 `segmentsOf?.(page.pageNumber)` 改为 `undefined`（translation.ts:98）。红日志 C12.log 在 tests/translation-model.spec.ts:59 以 AssertionError 击杀（多出 page-3 的两块），点名用例正确。
- C13.diff：把 `result.layout === 'complex' ? [] : … : undefined` 的 else 改为 `[]`（translation.ts:241）。红日志 C13.log 在 tests/translation-model.spec.ts:87 断言 `expected [] to deeply equal [ 'page-1-block-1' ]` 击杀——但该用例的页在 probe 中是 `unaligned`，变异击杀走的是 unaligned 分支，不是新增的 fragmented 判据（见 F2）。
- C14.diff：把 complex 的 `[]` 改为 `undefined`（translation.ts:241），使非正文页回退块；C14.log 在 :110 以 `expected [ { id: 'page-1-block-1', … } ] to deeply equal []` 击杀，确为正文闸门分支。
- C15.diff：删去 pageSegments 的边距过滤（page-blocks.ts:466–468），C15.log 在 tests/inplace-geometry.spec.ts:205 以 `expected [ 'Running head', …(4) ] to deeply equal [ 'Chapter title', …(2) ]` 击杀，确为段级边距分支；该断言只覆盖段，不覆盖 F1 的整页回退单元。
- 三条补丁均 1/1 应用；claims.py 的 cmp 与本节开头的工作树 sha256 证明还原字节一致。

## 四、分段与三档（对 round-14 的复核）

- 段区间现在恰为自身成员字符的 min/max（page-blocks.ts:488–491），且新增的相邻单调检查（:509–517）在通过时保证区间内不含他段字符：数学上若某字符属于另一段，其段的 start 必落进相邻区间，必被 `current.start < previous.end` 捕获。真实书复跑：1201 个 prose 段，相邻重叠 0，落段矩形外的行文字 0（probe）。
- 碎片闸门（:482–485，segments > max(16, round(lines/3))) 与重叠闸门共同产生 363 个 fragmented 页；仓外去闸门副本显示：重叠页 320 + 碎片页 231、并集 363，与现行统计一致。round-14 的 2830 处重叠、1917 段外行文字、1275 个 <5 字符段已不复现（现 prose 段 <5 字符仅 10 个、<12 字符 74 个、最短 1；例 p55 "#\n#"、p137 "}" 两段、p398 "}]}"）。
- 层槽位与段行框：1176/1201 段完全相同；25 段（35 行）层槽位更少，全部由 MIN_SLOT_EM（page-blocks.ts:418，行宽 < 0.85em）丢行造成（p137 的两个 "}" 段为 0 行块，按 blocked 标记保留原文）；无一段层槽位多于段行框，即 round-14 的「铺到段外行」已消除。属既有放不下策略，但 spec.md:53 的「该段译文 MUST 填回该段行框」是无例外的绝对句，建议在 spec 或台账注明窄行例外（本轮未计 frontier，因不产生越段覆盖）。
- 三档统计：prose 233 / fragmented 363 / complex 137 / unaligned 0（733 页），与台账 ORCHESTRATION.md:56 逐项相同；1201 个 prose 段单元 + 363 个整页回退单元 = 1564 单元。

## 五、规划器三档与混合页（正常面）

- planPdfUnits 的段分支（translation.ts:99–116）逐段出单元，空段只跳过不占 id，无段页仍推进偏移；planPdfDocumentUnits 的映射（:241）complex→[]、prose→segments、fragmented/unaligned→undefined（空行块）。真实书复跑：1564 单元、id 唯一、每单元 `PROJECTION.slice(offset, offset+length) === sourceText` 全等；fragmented 页恰 1 个整页块，complex 页 0 单元，prose 页均有 ≥1 单元；24 组 fragmented→prose→fragmented 混合串中 prose 页仍用自己的段 id 与偏移。偏移/id 在混合页上成立。
- 异步开始保持：`setTranslateBusy(true)` 在 await 规划之前同步执行（ReadingView.tsx:1005–1006），`catch` 把原因写入 `translationFailure`（:1036–1037），`finally` 清忙态（:1038）；`currentPage` 在规划 settle 后读取（:1010–1012），对话框 busy 时禁用开始。与 round-14 观察一致，本轮该段无改动。
- 既有整页粒度译文：旧单元仍按 `sourceOffset/sourceLength` 求页内区间、层照旧近似回填；台账 ORCHESTRATION.md:56 的「既有整页粒度译文仍近似」与实现一致。

## 六、契约/claims/叶/台账一致性（F1–F3 定位）

- 一句一 id：spec.md:53 三个句子的每个 MUST/MUST NOT 子句均携带唯一 id（C12/C13/C14/C15）；C12 一句含三段 MUST（切分、带区间与行框、回填），与既有 C4/C7 的「一 id 一契约单元」写法同型，round-14 的无 id 子句已消除。
- command ⊆ 叶：claims.tsv:13–16 的 leaf 为 01#1.4–1.7，claims f 逐行「命令与叶一致」PASS；四条命令与 01 tasks:6–9 的验证串逐字包含。
- C15 的叶面比契约窄：01 tasks:9 写「页边距的页眉/页脚不入段」，C15 写「MUST NOT 进入任何单元」；tests/inplace-geometry.spec.ts:189–209 只断言 `pageSegments` 的 slices。回退整页块不受此断言约束，故 F1 逃过 claims f（与 round-14 F2 同型：测试不咬合契约覆盖面）。
- C13 的叶/用例覆盖不到 fragmented：见 F2；claims 行本身（kind=MUST、test 名、命令） mechanically 成立，但点名用例的场景是 unaligned。
- 台账：ORCHESTRATION.md:56 的 233/363/137 与 1564 单元可复现；「每页读一次页项（与展示共享缓存）」属实（readPageItems 的 WeakMap 缓存，pdf-page-items.ts:24/32–39，PdfPages.tsx:192 与 translation.ts:236 共用）。实测 733 页抽取 2.3 s、切段 123 ms（Node/pdfjs 顺序读），台账只记结构成本、未记毫秒数；不构成虚假陈述。旧行 :55 的「9580 单元」是上一轮切法的历史数（现行 1564），由 :56 追补，但 :56 未给新单元数。:56 的「严格重叠一票否决会判死 500/733 页」无法用现行判据复现（去闸门副本为重叠 320 页 + 碎片 231 页、并集 363）；该数应指更严的「内容序/基线序交错」规则，台账未定义该规则。
- 闭表缺口：见 F3。

## 七、未查面

- Desktop 真机未运行、零模型调用：F1 的「回退单元文本含页眉/页码」由 planPdfUnits 的纯函数探针证明，未做真机译文取样；模型把页码译进正文槽的视觉后果未取证（W0 台账 :46 已有同类残余记录）。
- 探针是 Node/pdfjs 的复刻（按 readPageItems 的归一逐项照做，页文本按抽取规则拼接），与实现共享同一 page-blocks 源码；不是浏览器 Worker 环境。
- 实施者完整 diff 不存在（文件未跟踪），归因依据是现行源码与探针，不是相对基线的变更面。
- 5.3 真机取样与 S1–S10 未重跑，本轮不涉及。

## 八、写入后复核

- 本文件为唯一新增：写入后 443 个基线文件的 sha256 清单与基线逐一相同，差分仅有本文件；`git status --porcelain` 仍 116 条、HEAD 仍 708163b。
- 写入后 `validate.sh verify … s5`：exit 0（91 PASS / 0 FAIL，含 r15 字段结构）。注意：s5 阶段不要求末轮放行；若后续运行 `verify f`，本轮 frontier 非空/不放行会如 round-14 所述成为预期红。
