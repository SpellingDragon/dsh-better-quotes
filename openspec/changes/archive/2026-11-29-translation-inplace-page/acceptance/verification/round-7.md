# round-7
verifier: general-purpose subagent（独立，≠实施者，只读）
scope: openspec/changes/translation-inplace-page 全树（proposal/design/tasks/ORCHESTRATION、specs/orchestration、5 域四件套与 specs、acceptance/claims.tsv、red/C1–C10.log、mutations/C1–C10.diff、verification/round-1..6 与 TEMPLATE）；src/client/styles.interaction.ts、src/client/pdf/PdfPages.tsx、src/client/pdf/page-blocks.ts、src/client/reading/{InPlaceLayer.tsx,inplace-fit.ts,inplace-projection.ts,translation.ts}、src/client/selection/observe-translation-selection.ts；tests/inplace-render.client.spec.tsx、tests/inplace-geometry.spec.ts、tests/inplace-pages.client.spec.tsx、tests/reading-view.client.spec.tsx；skill 的 claims.py/verify.py/validate.sh；仓外 /tmp/bq-w5-probe 的 286/287 截图、tr-14117fdb 的计划与译文 JSON，以及 /tmp 沙箱对 claims.py 清理逻辑的实测。
inputs: round-6 报告；ORCHESTRATION 第四、五节；六份 spec/design 与 5 域 tasks；claims.tsv/red/mutations；仓库源码与测试、全量门禁；/tmp/bq-w5-probe/final-original-286.png、final-translation-286.png、final-translation-287.png、final-original-287.png；/Users/pengweiye/Documents/codes/tagent/.better-quotes/translations/tr-14117fdb/page-287-block-1.json 与 index.json；claims.py/verify.py/validate.sh。
not-given: 未运行桌面应用（按指令）；05#5.2/5.3 未执行；无用户 ◉ 目判；实现文件均未跟踪，无基线提交可 diff；真机 A/B 的命中/caret 仅台账自述、仓内无产物；final-original-287.png 是 w0-original-287.png 的逐字节副本；实际拖动与 plain pre 的字形级对齐无仓内证据。
commands:
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh claims openspec/changes/translation-inplace-page f → exit 0（66 PASS / 0 FAIL，0 处“首日”、10 处“红日志”）
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh verify openspec/changes/translation-inplace-page s5 → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh selftest → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh review openspec/changes/translation-inplace-page → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/01-block-geometry → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/02-inplace-render → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/03-layer-switch → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/04-quotes-selection → exit 0
- ~/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/05-acceptance → exit 0
- npx vitest run → exit 0（103 文件 / 769 测试全绿）
- npm run typecheck → exit 0（tsconfig.host + tsconfig.client）
- npx vitest run tests/inplace-render.client.spec.tsx tests/inplace-geometry.spec.ts ×10 → 全部 exit 0（每次 12 passed）
- find src -name '*.orig' -o -name '*.rej' → exit 0（0 文件；claims f 之后复核）
frontier: 空
verdict: 放行

## 一、round-6 处置核实

| # | round-6 项 | 处置 | 核实（文件:行） | 判定 |
|---|---|---|---|---|
| F1 | 原位层整页 div 拦命，保留原文不可鼠标选区 | layer 根 `pointer-events:none`、`.bq-inplace-text` 置 `auto`，规则断言入 cover；真机命中/caret A/B；实际拖动留 ◉ | `styles.interaction.ts:1164-1171`（none 与注释）、`:1183-1190`（auto）；`tests/inplace-render.client.spec.tsx:55-59`（patch 纸色 + layer none + text auto）；ORCHESTRATION:44 的 A/B 叙述；04 spec `page-quotes/spec.md:7,14-17` | 实。A/B 只证“命中原文 PRE、caret 入原文”，未证“在可见保留字形上拖动”的端到端；台账明写“实际拖动留 ◉ 人验”、以原文层同样为空作对照，未把 A/B 冒充拖动，诚实。（字形级对齐见 N13） |
| F2 | `.orig` 残留仍在而台账称已清 | claims.py 清理本次运行新生成的 `.orig/.rej`，记录运行前存在集；残留已删 | `claims.py:177-200`（residue/preexisting/finally unlink）；claims f 后 `find src` 0 命中；沙箱实测：预存 `.orig` 保留、运行期新建 `.orig/.rej` 删除、目标文件 cmp 还原 | 实。附注：本机 `patch -p1 -s -i`（Apple patch 2.0）不生成 `.orig`，故“根因是 patch 运行残留”无法由当前命令复现；防护对任何 patch 备份/拒绝产物仍有效，且不会删预存文件。 |
| N1 | 02 design 标记归属与实现相反 | 改为“放不下段落在其段框左上角标记，无几何段落在页角” | `changes/02-inplace-render/design.md:6`；`InPlaceLayer.tsx:80-99`；`tests/inplace-render.client.spec.tsx:100-131`（blocked 在 30,40，其余按序堆叠） | 实 |
| N2 | C7 行仍写“二分缩放” | 改为 0.85–1× 的 4 个等距档线性尝试 | ORCHESTRATION:56；`inplace-fit.ts:18,79-85`（FIT_STEPS=4，含两端 5 个候选）；02 design:5 | 实 |
| N3 | 域 spec 的 MUST 未引用 [Cn] | 01/02/03/04 补齐 | `changes/01-block-geometry/specs/block-geometry/spec.md:7`（[C8]）；`changes/02-inplace-render/specs/inplace-render/spec.md:7`（[C2][C7]）、`:17`（[C8]）；`changes/03-layer-switch/specs/layer-switch/spec.md:7`（[C1][C4]）；`changes/04-quotes-selection/specs/page-quotes/spec.md:7`（[C6]） | 实；但 ORCHESTRATION:32 的映射写“02→[C7][C8]”漏了 [C2]，round-6 行称“5.5 行同步”过实（见 N11）。 |
| N4 | “扫描件/彩底页退化”句与 design 相反 | 改为“扫描件保留原文；彩底页仍以纸色覆盖并留纸色条带；只承诺数字白底页” | ORCHESTRATION:29；`design.md:46`（彩底/扫描页决策行） | 实 |
| N5 | `final-original-287.png` 不存在；D6 未写纸色条带 | 补文件；D6 增纸色条带 | /tmp/bq-w5-probe/final-original-287.png 存在（2560x1640，811723B），final-translation-287.png 为 19:48 新捕获；`design.md:46` 已写“被覆盖的原文字区呈现纸色条带”；ORCHESTRATION:42 四张齐 | 实（文件与 D6 均到位）。附注：final-original-287.png 与 w0-original-287.png sha 相同（631180…），是副本而非“补拍”（见 N12）。 |
| N6 | 边距用例名含“and its leading”名不副实 | 用例名改为“keep out of the covered boxes” | `tests/inplace-geometry.spec.ts:77`；行高仍作为输出值断言于 `:101`，边距咬合面是 `:100-106` 的 rects 与块底界 | 实 |
| N7 | 01 design 行高回退条件写宽了 | 改为“整段没有任何带内基线差时取 1.2×字号” | `changes/01-block-geometry/design.md:5`；`page-blocks.ts:275-277`（gaps.length==0 → fontSize*1.2） | 实 |
| N8 | “未译（放不下）”标记压标题，需并入 ◉ 目判 | 记录于 round-6 行 | ORCHESTRATION:44 记“N8 … 一并列入 ◉ 目判”；截图 `/tmp/bq-w5-probe/final-translation-286.png` 可见标记压在 “Part III” 上 | 记录在账；但 W0 待判行（ORCHESTRATION:46）未复述该项，◉ 读表时易漏（观察，不另立 frontier）。 |
| N9 | 首开成本未记 | 记录 | ORCHESTRATION:45；`PdfPages.tsx:179-229`（WeakMap(document)→Map(page)→Promise 缓存）、`:247-260`（每卡一次取几何）、`:426-428`（挂载即取） | 实（5.3 未跑，仍无法量化） |

## 二、新发现与残余（均非 frontier）

- N10（新，台账失真）ORCHESTRATION:42 的“蓝底横幅等图形化文字不在抽取面内、保持原像素”与证据相反：`tr-14117fdb/page-287-block-1.json` 的 unit 译文第 4 行即横幅句“GAS 关联——面向大型推理模型的 RL”、末行为页脚“287”，说明横幅文字在抽取面内并被翻译；final-translation-287.png 中横幅蓝底被纸色补丁覆盖，仅余蓝色边框（同一页裁切内暗蓝像素抽样 6192→2762，剩余为边框线）。实际行为落在 `design.md:46` 的彩底限制内，应把该句改写为“横幅文字被抽取并覆盖，蓝底按彩底限制呈纸色条带”，删去“保持原像素”。
- N11（新，台账失真）ORCHESTRATION:32 的映射“02→[C7][C8]”与 02 spec 的实际引用不符：要求句为 [C2][C7]（`spec.md:7`），[C8] 在“放不下”场景（`:17`）；round-6 行“5.5 行同步”未做到（映射应含 C2）。
- N12（观察）final-original-287.png 与 w0-original-287.png 逐字节相同（sha 631180…），ORCHESTRATION:44 的“补拍”实为复制；作为原件基线仍有效，仅措辞不实。
- N13（观察，待 ◉；推断非实测）F1 的 A/B 是“命中 PRE + caret 文本”的对照，不是拖动；translation 层可选的原文是 `.bq-pdf-text-plain` 的近似文本流（`styles.interaction.ts:1237-1249`；`PdfPages.tsx:267-272`），按 CSS 估算（内边距 9%/8%、字号 baseWidth/46、行高 1.5），286 标题页的 pre 文本在页顶而可见标题在页中，字形级对齐未证。该语料每页恰一个 unit（tr-14117fdb 有 682 个 page-N-block-1、0 个 block-2），故没有同页“部分覆盖”造成的文本流位移；仍需 ◉ 实拖确认“选中的可见原文”与引文一致。
- N14（观察）claims.py 的清理以“运行前存在集”为界，只删本次运行在变异目标旁新建的 `.orig/.rej`，不触及其他文件；本机当前 `patch` 调用不产 `.orig`（实测），F2 的根因描述（“patch 运行残留”）来自更早的带备份的 patch 运行，防护范围仍覆盖该形态。

本轮未修改任何源码、测试、台账或 skill 脚本；仓库内只落盘本报告。仓外只写 /tmp 的探针与沙箱（r7-*），不涉及被验证树。
