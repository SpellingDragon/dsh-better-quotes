# round-38 独立只读终审报告

verifier: 独立只读终审者 round-38（≠实施者）；只依据当前契约、源码、测试与自建探针，不采信历史验收结论。

scope: `translation-inplace-page` 的 C3/C5/C6/C24/C32/C33 与运行证据；复核 round-37 七项修复，检查彩色细竖图形、同文档换文本几何缓存和安全拒绝标记。

inputs: 当前 orchestration/spec、design、claims/runtime JSON；`src/client/reading/{inplace-background,InPlaceLayer}`、`src/client/pdf/{page-blocks,PdfPages,pdf-page-items}` 与对应测试；自建探针位于 `/tmp/dsh-r38-audit.uZgqLw/repo`。artifact/installed SHA-256 实测 `5dfbe707e33bfea9e2eff49f2ea80f84554edf7ebf2ee867834c0e6253307ae5`。

not-given: 不调用真实模型、不修改原仓、不操作浏览器/profile/桌面；未验证其他字体/PDF 引擎及 Windows。全量复跑另见范围外 `tests/share/export.spec.ts` 的 missing session log 红项，单跑仍失败，本轮未修改其源码。

commands:
- `/tmp/dsh-r38-audit.uZgqLw/repo` 自建 `npx vitest run tests/r38-counterexamples.spec.tsx --reporter=verbose` → exit 1，3 条反例按契约断言全红。
- 7 个聚焦测试文件 → exit 0，261/261。
- `validate.sh claims … f` → exit 0，33 claims、33/33 mutation killed。
- C32 单字段变异定向测试 → exit 1，旧 host 未断开，变异被杀。
- C33 单字段变异定向测试 → exit 1，旧 host 未断开，变异被杀。
- `npm run typecheck` → exit 0。
- `npm run build` → exit 0。
- 全量 `npx vitest run --exclude tests/r38-counterexamples.spec.tsx` → exit 1，921/922；唯一红为范围外 `tests/share/export.spec.ts` missing session log，单跑复验仍 exit 1。
- runtime-evidence → exit 0；closure → exit 0；sub/orch → exit 0。
- 原仓状态及源码/artifact 哈希复核 → exit 0，与本轮开始时一致。

frontier: 非空（F1–F3）

### F1 高 C24/C3：彩色细竖图形仍被当文字覆盖

- 文件：`src/client/reading/inplace-background.ts:381-384,675-689`；消费路径 `src/client/pdf/PdfPages.tsx:331-344`。
- 反例：120×30 白底行框、fontSize=20、quality=1、glyphBox=`(40,1,40,28)`；在 `x=60..61,y=3..28` 绘制 2×26 红色实心竖条。
- 实际：返回 `color`，白底、`ink: rgb(220,20,20)`，随后生成补丁并覆盖图形。期望：`refuse`，整单元保留原文。
- 根因：长竖线只要 `insideWord` 且不触缘就放行；实心组件又因长宽比超过 3 被排除，彩色窄条因此漏判。
- 建议：竖画豁免限制到可证明的 CJK/achromatic 文字笔画；彩色细长实心条直接拒绝。补纯函数和真实 `PdfPages` 负锚。

### F2 高 C33/C6：同文档换文本后原位层继续使用旧文字几何

- 文件：`src/client/pdf/pdf-page-items.ts:24,44-45,79`；`src/client/pdf/PdfPages.tsx:212-223,253-262`。
- 反例：同一 `PdfDocument`、pageNumber=1，源文 `Old` 改为 `New`，run 的 x 从 10 改为 100，unit range 保持 `[0,3)`。
- 实际：第二次 `readPageItems` 返回首次 Promise，文本仍为 `Old`、x 仍为 `10×PDF_PAGE_SCALE`；`CardInPlace` 的 geometry 身份也不含 text，旧补丁继续套在新投影上。
- 期望：读取 `New` 和 x=`100×PDF_PAGE_SCALE`，旧几何/补丁立即失效。
- 根因：页项缓存只按 document/pageNumber；geometry 有效性只按 document/pageNumber/rangesKey。C33 现有测试只验证原文定位 host，未启用 `inplace`。
- 建议：页项缓存与 geometry 身份加入页面 text/kind；C33 增加原位层换文本测试，断言旧补丁消失且新框落位。

### F3 中 C5：多数已知几何但不可安全绘制仍标成待译

- 文件：`src/client/pdf/page-blocks.ts:684-702`；`src/client/reading/InPlaceLayer.tsx:276-283`。
- 反例：文本 `A\nB`，两行宽分别为 1/20、em=10，ready unit 覆盖全文。首行低于 `MIN_SLOT_EM`。
- 实际：`blocks.size=0`、`unplaceable` 不含该 unit，界面显示“待译”。期望：按 orchestration spec 第 26 行及 02 design“ready 不可放”显示“未译（放不下）”。
- 根因：窄行、截断 run、边距行等拒绝只执行 `continue`，没有写入 `unplaceable`；渲染层只能猜待译。现有测试 `tests/inplace-pages.client.spec.tsx:609-615,631-636` 反而固化错误标记。
- 建议：所有已知几何的安全拒绝统一加入 `unplaceable`；无几何/unaligned 才保持待译，并同步修正测试。

verdict: 不放行

## 已检查且未发现问题

- gap 分组：对生产要求的源序、不相交 ranges，同一 `previousBottom/nextTop` 的交互切片处于同一 gap；`ordinal/count` 按源序细分，未构造出跨 gap 串命中。
- ranges 变化：`rangesKey` 同步使 geometry/ground 失效，异步 cleanup 与结果身份校验可阻止旧 `unplaceable` 残留。
- `UnitLine.text`：生产 `pageBlocksResult` 每行回填；无字母数字行只停用稀疏点阵/一维点阵，实心图形、二维交替和长横线检测仍有效。
- 组件缓存每次 scan 新建，按像素连通组件复用，无跨颜色或跨行误用。
- C32 document-only、C33 text-only 单字段变异均被独立击杀；pageNumber 由 `Fragment key` 重挂，既有重挂断言通过。
- round-35/36 的大型异形图形、点格、跨单元交叠、无 placed 切片、前缀、栅格异常路径聚焦回归通过。
- r48 台账与 JSON 的 240/240、995 像素耗时、36.11/36.40ms、全书补丁数一致；artifact/installed SHA-256 均为 `5dfbe707…`。
