# round-16
verifier: general-purpose subagent（独立，≠实施者，只读；唯一写入为本文件）
scope: openspec/changes/translation-inplace-page（ORCHESTRATION.md、specs/orchestration/spec.md:53、design.md:46、changes/01-block-geometry/{tasks.md:6-9,design.md:9}、changes/05-acceptance/tasks.md:7、acceptance/claims.tsv:13-16、acceptance/mutations/{C12,C13,C14,C15}.diff、acceptance/red/{C12,C13,C14,C15}.log、verification/round-15.md）；src/client/pdf/page-blocks.ts（pageMarginRanges 530-546、pageSegments 457-519、边距带 129-130/399-402/466-468、碎片闸门 482-485、重叠闸门 509-517）、src/client/reading/translation.ts（planPdfUnits 90-154、planPdfDocumentUnits 246-263）、src/client/pdf/PdfPages.tsx:195/228、src/client/reading/ReadingView.tsx:736-756；tests/translation-model.spec.ts:50-147、tests/inplace-geometry.spec.ts:189-209；全量 npx vitest run、npm run typecheck；真实书 /tmp/agentic_ai_guide.pdf（733 页）经仓外 esbuild 打包探针（/tmp/r16，读取真实 planPdfDocumentUnits 与 readPageItems 归一）；仓外副本 /tmp/r16/repo（rsync 副本 + node_modules 软链）做闸门与变异实验。
inputs: 用户第十七轮（round-16）派发令：round-15 三项（F1 回退档带页眉/页码、F2 C13 用例走 unaligned 且删闸门全量仍绿、F3 闭表未拆四 id）的修复转述；声明书内契约源（spec.md:53、claims.tsv:13-16、01 tasks:6-9、ORCHESTRATION.md:56/57/77-80、design.md:46）；闸门期望 claims f 96 PASS、15 变异击杀、全量 780。
not-given: 实施者完整 diff（实现文件均未跟踪，无 git 基线）；Desktop 真机与任何模型调用；5.3 真机取样与 S1-S10 未重跑；探针为 Node/pdfjs 复刻，非浏览器 Worker。
commands:
- npx vitest run → exit 0（103 文件 / 780 测试全绿）
- npm run typecheck → exit 0（tsconfig.host + tsconfig.client）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0（49 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（96 PASS / 0 FAIL；C1-C15 共 15 条「变异击杀 (failed=2)」）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0（写前 91 PASS / 0 FAIL）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0（7 PASS，含反例 FAIL=4）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review openspec/changes/translation-inplace-page → exit 0（92 PASS / 0 FAIL）
- validate.sh sub openspec/changes/translation-inplace-page/changes/{01-block-geometry,02-inplace-render,03-layer-switch,04-quotes-selection,05-acceptance} → 各 exit 0（各 14 PASS / 0 FAIL）
- find . -path ./node_modules -prune -o -path ./.git -prune -o \( -name '*.orig' -o -name '*.rej' \) -print → exit 0（0 行）
- grep -rn "console\.\(log\|debug\|warn\|info\)\|debugger" src → exit 1（无匹配，预期）
- cd /tmp/r16/repo 且 patch -p1 --dry-run -i .../acceptance/mutations/{C13,C14,C15}.diff → 各 exit 0（C13 1 文件 2 hunk，C14/C15 各 1 hunk）
- cd /tmp/r16/repo 应用 C13.diff 后 npx vitest run tests/translation-model.spec.ts → exit 1（2 failed：C13 用例 :89、碎片用例 :124；还原后 shasum 回 3ebcf84a…）
- cd /tmp/r16/repo 仅关重叠闸门（:514 前加 false &&）npx vitest run tests/translation-model.spec.ts → exit 1（C13 用例 expected [page-1-block-1,page-1-block-2] to deeply equal [page-1-block-1]）
- cd /tmp/r16/repo 仅关碎片闸门（:484 前加 false &&）npx vitest run tests/translation-model.spec.ts → exit 1（碎片用例 expected 18 to be 1）
- cd /tmp/r16/repo 应用 C14.diff 后 npx vitest run tests/translation-model.spec.ts -t "plan: a page that is not prose" → exit 1（:146 expected [page-1-block-1 …] to deeply equal []；还原后 shasum 回 daebdbb2…）
- cd /tmp/r16/repo 应用 C15.diff 后同一命令 -t "fallback blocks subtract" → exit 1（:124 expected 'RUN HEAD\nline 0…' not to contain 'RUN HEAD'；还原后 shasum 回 daebdbb2…）
- cd /tmp/r16/repo 同时关两闸门后 npx vitest run（全量）→ exit 1（仅 translation-model 两条红），还原后 page-blocks.ts sha256 = 3ebcf84a…
- node /tmp/r16/probe-book.mjs /tmp/agentic_ai_guide.pdf → exit 0（733 页：prose 233 / fragmented 363 / complex 137 / unaligned 0；1586 单元；单元区间与边距区间相交 0；边距 run 整段落入单元 0；prose 页命中 0）
- node /tmp/r16/probe-completeness.mjs /tmp/agentic_ai_guide.pdf → exit 0（fragmented 页 51388 个正文 run 全部落在某单元区间内，未覆盖 0；prose 无单元页 0、complex 有单元页 0）
- node /tmp/r16/probe-shape.mjs /tmp/agentic_ai_guide.pdf → exit 0（fragmented 385 单元：351 页 1 单元、12 页 2-5 单元；单元首/尾换行 371/381；结束于行中的单元 3）
- node /tmp/r16/probe-slots.mjs /tmp/agentic_ai_guide.pdf → exit 0（24146 个已放槽位与边距 run 字体框相交 9 处、4 页；同一检查在修复前整页块计划下为 21 处）
- node /tmp/r16/probe-synthetic.mjs → exit 0（C13 夹具 layout=fragmented、边距 [0,2][10,11]；碎片夹具 layout=fragmented、边距 3 段；块切分边界例：整块被边距覆盖→0 单元、块内多边距→逐段切片、跨块边距→正确截断、空白切片不占 id）
- node /tmp/r16/probe-rotation.mjs /tmp/agentic_ai_guide.pdf → exit 0（733 页 rotation 非 0：0）
- find . 全树 615 个文件 sha256 清单（跑前/跑后）diff → exit 0；mtime+size 清单 diff → exit 0；git status --porcelain -uall 前后均 445 条、HEAD 仍 708163b
frontier: 空
verdict: 放行

## 一、冻结证据

- 基线（任何闸门之前）：`git rev-parse HEAD` = 708163b；`git status --porcelain -uall` 445 条；全树（排除 .git 与 node_modules）615 个文件各取 sha256 与 (mtime,size)。
- 全部闸门（claims f 内含 15 次变异应用/还原）、仓外副本实验与七个探针之后复取：615 个文件 sha256 清单逐行相同（`diff` exit 0），mtime+size 清单逐行相同（`diff` exit 0），status 仍 445 条，HEAD 未动。claims f 的两个目标文件跑前/跑后同哈希：`src/client/pdf/page-blocks.ts` 3ebcf84a…、`src/client/reading/translation.ts` daebdbb2…，mtime 亦未被改写（claims.py 以 `copy2` 还原）。
- 唯一的新增文件是本报告；全树无 `.orig/.rej`，src 无 `console.log/debug/warn/info`、无 `debugger`。
- 唯一的非源码写入：`node_modules/.vite/vitest/…/results.json`——vitest 自身的运行缓存，由本轮 `npx vitest run` 与 claims f 的测试命令产生，不属工作树源码（node_modules 不在 615 文件清单内）。我的探针与去闸门实验全部在仓外 /tmp/r16 与 /tmp/r16/repo，未写入工作树。

## 二、闸门复跑（与声明值逐项一致）

- claims s5：exit 0，49 PASS / 0 FAIL（表头/id 唯一/[Cn] 双向闭合/非空转/点名/绿）。
- claims f：exit 0，96 PASS / 0 FAIL；C1-C15 共 15 条「变异击杀 (failed=2)」齐全；C12-C15 另各过「命令与叶一致、非空转、点名用例在场、绿、红日志在档、变异击杀」。
- verify s5：exit 0，91 PASS / 0 FAIL；selftest：exit 0，7 项（含反例 FAIL=4）；review：exit 0，92 PASS / 0 FAIL；五个域 sub：各 exit 0、各 14 PASS。
- 全量 `npx vitest run`：103 文件 / 780 测试全绿（round-15 为 779，增量 1 即新增碎片/边距用例）；`npm run typecheck`：exit 0。残留与调试日志：0。

## 三、C13/C14/C15 变异：应用、断言击杀、字节还原

- 三条补丁在仓外副本（/tmp/r16/repo，rsync 副本 + node_modules 软链）`patch -p1 --dry-run` 各 exit 0；C13.diff 两个 hunk 分别落在碎片闸门（page-blocks.ts:484）与重叠闸门（:514），C14/C15 各 1 hunk 落在 translation.ts:259 与 :262。
- C13.diff 实跑全文件：两条断言红——`plan: a page that does not segment cleanly keeps its whole-page blocks` 在 tests/translation-model.spec.ts:89 以 `expected [ 'page-1-block-1', 'page-1-block-2' ] to deeply equal [ 'page-1-block-1' ]` 击杀（门关后该页变 prose、按两段出单元）；碎片用例在 :124 以 `expected 18 to be 1` 击杀（门关后 18 个段各自成单元）。与 acceptance/red/C13.log:23/:33 同断言、同读数。
- C14.diff：`plan: a page that is not prose plans no units` 在 :146 以 `expected [ { id: 'page-1-block-1', …(6) } ] to deeply equal []` 击杀（红日志 C14.log:23/:42 一致），确为「complex→[]」这一现行档位映射。C15.diff：碎片用例在 :124 以 `not.toContain('RUN HEAD')` 击杀（C15.log:23/:50 一致），确为 excludes 接线的咬合面。
- 三条补丁跑后用基线源文件覆盖还原，sha256 与基线相同（3ebcf84a…、daebdbb2…）；仓外副本无 `.orig/.rej`。

## 四、F1 复检：回退档与层都不再带边距文字（真实书 733 页）

- 探针直接调用真实的 `planPdfDocumentUnits`（/tmp/r16/probe-book.mjs 用假的 PdfDocument 提供 pageTextLayer，页面文本按 pdf-content.textOf 的规则拼接，与原代码同一路径：readPageItems 归一 46-65、pageSegments、pageMarginRanges、excludes 接线 translation.ts:246-263）。结果：733 页 → prose 233 / fragmented 363 / complex 137 / unaligned 0（与台账 ORCHESTRATION.md:56 逐项相同）；1586 单元 = 1201 个段单元 + 385 个回退单元。
- 边距与单元的字符级关系：全册 5461 个边距 run，其中 fragmented 页 362 页共 2904 个（38,538 字符）——**单元区间与任一边距区间相交 0 处**，**任一边距 run 的字符区间整段落在某单元内 0 处**（round-15 的 362/362 页、2904 run 全部命中已不复现）；prose 页 233 页命中 0；单元文本内无边距字符串例（examples 空）。样例：p12 的单元为 `\n13.4.3 Inference-Time Compute…`（头 `H. Roitman — …` 与页脚 `12` 均不在单元内），p12 边距区间 [0,78]/[4326,4418]/[4419,4421]。
- 覆盖完整性（新减法不丢正文）：fragmented 页全部 51,388 个正文 run（基线在 5%–93% 之间）都落在某个单元区间内，未覆盖 0；prose 页无单元 0、complex 页有单元 0、fragmented 页无单元 0。每个单元 `PROJECTION.slice(offset, offset+length) === sourceText` 全等（badSlice 0），id 无重复、无空白单元。
- 层的逐单元放置仍排除边距：以计划里的单元区间调 pageBlocks（与 PdfPages.tsx:195 同参），全册 24,146 个已放槽位与边距 run 的字体框（pageBlocks 同一算法：ascent 缺省取 em、descent 取带符号值）相交 9 处、仅 4 页（p63 的 block-2/block-4 各 3、p297/p320/p324 各 1），全部是底边距边界附近的数学公式行：正文行降部框与边距 run 的上伸框重叠约 2–3 点。**这是修复前既有的层几何性质**：同一检查在修复前的整页块计划下为 21 处（/tmp/r16/probe-slots.mjs 内对照），本变更反而把可覆盖的边距字形 run 从单元里移走后降到 9；不属本轮引入，见第八节。
- 回退块切分逻辑边界（仓外合成探针）：块首/块尾各一边距 → 单单元 `\nbody text\n`；一块内两个边距 → 逐段切片（`a `/` b `/` c`）；边距覆盖整块 → 0 单元；边距起点落在前一块、终点在本块内 → 只截本块头部；边距终点越过块尾 → 截断后正确收尾；相邻边距 → 拼合；空行夹住的纯边距块 → 该块丢弃、前后正文各成一单元；超过 TRANSLATION_UNIT_MAX 的边距 → 不越过截断点。排除列表按 pageMarginRanges（530-546，已排序合并）产出；planPdfUnits 依赖有序输入、无第二个调用方。
- 真实书上的回退单元形态：363 个 fragmented 页中 351 页 1 个单元、12 页 2-5 个（p63/p72/p140/p193/p232/p295/p297/p306/p320/p324/p480/p690，因底边距区间落在页尾公式行中间而把块切成连续无边界段）。切片互不重叠、不丢正文（见上），层按各切片自己的行框放置；较 round-15 的 1564 单元多 22 个，皆这 12 页的切片。

## 五、F2 复检：两道闸门各自被断言咬住，夹具真为 fragmented

- C13 夹具（tests/translation-model.spec.ts:69-94）经探针复算（按 readPageItems 归一后直接调 pageSegments）：layout = **fragmented**（非 unaligned），内容序 aa/cc 同基线夹住 bb、段区间 [3,9] 与 [5,7] 重叠；边距 [0,2]（HF）与 [10,11]（9）。断言 :89/:91-93 同时覆盖「回退成整页块」与「边距不入单元」。
- 两闸门独立实验（仓外副本）：**只关重叠闸门** → 仅 C13 用例红（`expected [page-1-block-1,page-1-block-2] to deeply equal [page-1-block-1]`），碎片用例绿；**只关碎片闸门** → 仅碎片用例红（`expected 18 to be 1`），C13 用例绿；两闸门同关 → 两条皆红（全量跑也只有这两条红）。round-15 的「删两道闸门全量仍绿」已不复现。
- 碎片夹具（:96-125）：layout = fragmented，边距 3 段（`RUN HEAD` 于顶边距、`line 18`/`line 19` 的基线落入底边距带 989/1023 于 1056 高的 93% 阈值外），断言 units.length=1 与不含 `RUN HEAD` 分别咬住碎片闸门与 excludes 接线。

## 六、契约/claims/叶/闭表一致性（四 id 拆分后）

- 一句一 id：spec.md:53 四句四个 id（C12 切段/带区间行框/回填，C13 回退整页块，C14 非单栏正文不出单元，C15 边距不入任何单元），claims 无悬空、无未登记（claims s5 49 PASS）。
- claims.tsv:13-16 四行各自 kind（MUST/MUST-NOT）、叶 01#1.4/1.5/1.6/1.7、测试名、命令、红日志、变异一一对应；命令与 01 tasks.md:6-9 的验证串逐字一致（claims f「命令与叶一致」四行 PASS）。红日志 C12/C14/C15 为现行 8 用例模型、C13 为现行夹具（:89/:124），失败面与本节第三部分实跑相同。
- 闭表 ORCHESTRATION.md:77-80 已拆 C12/C13/C14/C15 四行，各有自己的承载测试；C12 行不再夹带 C14/C15 的义务（round-15 F3 的第二半已消）。C13 行只列重叠夹具用例，碎片夹具的「回退且不出分段」由 C15 行的碎片用例承载——两行合起来覆盖两道闸门，但闭表本身没写明这一点（观察，见第八节）。
- 01 design:9 的「无几何的页回退空行块」现仅在回退档额外减去边距区间这一层未写；闭表 C13 行「减去边距」与台账 :57 已写。D6（design.md:46）「页边距的文字不进单元」在 prose 与 fragmented 两档上成立（第四节实测）。

## 七、台账诚实性

- round-15 行（ORCHESTRATION.md:57）逐项复现：pageMarginRanges 导出并在 530-546 处合并区间；planPdfUnits 的 excludes 参数（translation.ts:93/124-150）；planPdfDocumentUnits 逐页接入（:260/262）；新用例与 C15 变异击杀；C13 夹具改为内容序/基线序交错；C13 变异同关两闸门、两用例均红；闭表四行；「全量 780 绿、claims f 96 PASS、typecheck 0」本轮逐项复跑一致。「362 页 / 2904 run」与 round-15 报告相符。
- 一处数字不精确：:57 写「碎片页用例（20 行成 20 段→fragmented）」，实测该页 20 个正文行中最后两行的基线落入底边距带，被正文过滤后为 **18 段**（关闸门时 `expected 18 to be 1`）；tests/translation-model.spec.ts:97 的注释「each its own segment by a size change」也不准确——这些 run 的 `transform` 无缩放，`em` 取范数为 1.33，段是按「行距 >3×em」与「左缘位移 >1.5×em」切开的，不是字号变化。18 仍远大于碎片闸门阈值 max(16, 6)，闸门语义与咬合不受影响。按 round-13 对陈旧括注的处理惯例，记为观察，不立 frontier。
- 其它统计：:56 的 233/363/137 与 733 页可复现；「每页读一次页项（与展示共享缓存）」仍属实（pageMarginRanges 会第二次走 placeItems，但页项读取仍只一次）；:55 的 9580 单元为历史读数，:56 未给新单元数，本轮实测为 1586（本报告补充，不改台账）。

## 八、观察（不立 frontier）

1. 无几何页的 C15 缺口：`placeItems` 失真（unaligned）或页旋转（readPageItems 返回 undefined）时 pageMarginRanges 为空、规划器回退空行块不含 excludes，边距文字会进入单元。本书 unaligned 0/733、rotation 非 0 0/733，且这类页层无几何、原文不动（无像素后果），01 design:9 本就规定无几何页回退空行块；C15 的绝对措辞未写这一前提。
2. 回退块被边距切成多段的措辞：C13 与闭表仍写「整页块」，实测 12 页为 2-5 个连续切片（文本仍为自身、切片不重叠、正文 run 全覆盖）。C15 要求边距不入单元，切片是唯一自洽实现；建议在闭表 C13 行或 D6 注明「回退块可按边距切成连续段」。
3. 闭表 C12 行的断言列含「层把该段译文放回该段行框」，所列两个测试只覆盖规划器与段行框；层的回填由 `cover`/`fit` 以一般块覆盖（inplace-render），无「段计划→层」的专门用例。round-15 未就此立条。
4. 层几何的既有残余：底边距阈值附近的公式行，其正文槽位字体框与边距 run 上伸框相交（9 处/4 页，修复前 21 处）。要看最终像素需真机；本轮只证几何。
5. `planPdfUnits` 新增的 `excludesOf` 参数在 90-94 的 JSDoc 中没有 `@param`，且实现假设排除区间已排序（unsorted 输入会漏减）；仓内唯一调用方 pageMarginRanges 保证有序。
6. `pageMarginRanges` 对每页再走一次 `placeItems`（与 pageSegments 重复），733 页成本为一次额外的 run 遍历，台账未记；首开成本行仍成立。

## 九、未查面

- Desktop 真机未运行、零模型调用：边距不入单元由真实规划器的纯函数路径证明（同一 planPdfDocumentUnits），未做真机译文取样；第三节 9 处槽位与边距框的几何相交未在真机像素上判读。
- 5.3 真机取样与 S1-S10 未重跑；本轮不涉及这些面的改动。
- 探针是 Node/pdfjs 的复刻（按 readPageItems 的归一逐项照做，页文本按 textOf 拼接），不是浏览器 Worker 环境；与实现共享同一 page-blocks 源码。
- 实现文件全部未跟踪，无 git 基线可 diff；归因依据是现行源码、哈希与探针，不是相对基线的变更面。

## 十、写入后复核

- 本文件为唯一新增：写入后复取 615 个基线文件 sha256 与 mtime，除本文件外零差异；`git status --porcelain -uall` 较基线仅多本文件一条，HEAD 仍 708163b。
- 写入后 `validate.sh verify … s5`：exit 0（97 PASS / 0 FAIL，含本报告字段结构）；`validate.sh verify … f`：exit 0（99 PASS / 0 FAIL，末轮 frontier 空、verdict 放行）。
