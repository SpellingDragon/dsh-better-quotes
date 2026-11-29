# round-36 独立只读终审报告

verifier: 独立只读终审者 round-36（≠实施者）；只依据当前契约、源码、测试与自建探针，不采信历史验收结论。

scope: `translation-inplace-page` 的 C3/C6/C7/C17/C24/C28 及换文档文字层生命周期；复核 round-35 六项修复，检查大型异形图形、稀疏点阵、跨单元补丁与同页号换文档。

inputs: 当前 orchestration/spec、design、claims/runtime-evidence；`src/client/reading/{inplace-background,InPlaceLayer}`、`src/client/pdf/{page-blocks,PdfPages}`、`usePdfReader` 与对应测试；自建探针位于 `/tmp/r36-audit/`。artifact/installed SHA-256 实测 `cec03193b719e2b5e1c05d78d6f235d26f9c8b3d601e241a8760f5ed3d2c5a1e`。

not-given: 不调用真实模型、不翻译大书、不修改原仓；未重跑 claims/mutation、全量测试或桌面验收。隔离副本聚焦回归首轮漏拷 `openspec`，一项文档夹具失败，补拷后单跑通过；该失败不归因于产品源码。未验证其他字体/PDF 引擎及 Windows。

commands:
- `/tmp/r36-audit/repo` 聚焦回归 → exit 1；244 项中 243 项通过，唯一失败为漏拷 `openspec` 的文档夹具；补拷后该用例单跑 exit 0。
- PDF lifecycle 原有 7 项 → exit 0。
- `bash /Users/pengweiye/.qoder/skills/openspec-multilevel-planning/scripts/validate.sh runtime-evidence openspec/changes/translation-inplace-page/acceptance/runtime-evidence.tsv` → exit 0；13 项绑定通过，artifact/installed 均为 `cec03193…`。

frontier: 非空（F1–F4）

### F1 高 C24/C3：超过 128 像素的非矩形连通图形漏判

- 文件：`src/client/reading/inplace-background.ts:559-599`。
- 反例：120×30 白底行框，字号 12、quality=1、glyphBox=`(42,5,36,20)`；在 `(60,15)` 绘制半径 `(8,6)` 的红色椭圆，满足 `((x-60)/8)^2+((y-15)/6)^2<=1`，颜色 `rgb(200,30,30)`。共 145 像素，最大横/纵连续 run 为 17/13，低于长线门槛 18/15。
- 实际：返回 `color`，白底、红色 ink；椭圆会被补丁覆盖，译文还会继承图形红色。期望：`refuse`、0 补丁、保留原文。
- 根因：完整矩形快速路径只覆盖满矩形；普通连通搜索在 `seen.size>128` 时直接 `false`，填充率、包围盒与三角形判据全部跳过。
- 建议：连通遍历达到上限后继续完成包围盒/填充率判定，或以可计算上界保守拒绝；补椭圆、大十字、大圆角块回归。

### F2 高 C24/C3：3×3 稀疏等距点阵漏判

- 文件：`src/client/reading/inplace-background.ts:316-338,383-394`。
- 反例：同行框、白底，在 `x={50,54,58}`、`y={10,14,18}` 绘制九个红色单像素点，即 3×3、4px 周期点阵。
- 实际：返回 `color`，点阵被白色补丁覆盖。期望：`refuse`、保留原文。
- 根因：稀疏检测要求同方向至少五个等距点；二维交替检测要求每行/列至少两个交替。3×3 点阵每行、每列只有三个点，同时低于两组门槛。
- 建议：增加至少 2×3 个等距孤立点的格点判据，或对小型重复孤立簇保守拒绝；补不同周期、行列数点阵用例。

### F3 高 C7/C17/C28：跨单元补丁重叠并劫持命中

- 文件：`src/client/pdf/page-blocks.ts:571-587,778-805`；`src/client/reading/InPlaceLayer.tsx:295-351`。
- 反例：页高 300，文本 `BIG\nsmall`。`BIG`：top-down baseline=100、em=20、ascent=.8、descent=-.2；`small`：baseline=111、em=10、ascent=.7、descent=-.2；均 x=10、width=60、serif、hasEOL。字号差使规划拆成两单元。
- 实际：补丁分别为 `y=80.4,h=27.2` 与 `y=102.2,h=12.6`，重叠 5.4 单位。真实 Chrome 中两单元均放置译文 `JJ`/`ssss`，重叠区中心命中 `u2`，后段白补丁覆盖前段下部。
- 根因：`tiledBoxes` 只在单元内部消缝；跨单元没有矩形不重叠闸门。两个 block 同为 `z-index:1`，后 DOM 段整体压住前段。
- 建议：绘制前对全页行框做统一边界划分，或发现跨单元交叠时拒绝相关单元；增加所有已绘补丁两两不重叠与重叠区命中归属断言。

### F4 高 C3/C6：换文档后定位文字层保留旧文档状态

- 文件：`src/client/pdf/PdfPages.tsx:451-499`。
- 反例：保持 `PdfPages/usePdfReader` 实例，先打开文档 A 并激活 page 1 的定位文字层；随后不卸载组件，将 `pages` 与 retained PDF document 换为仅含 `Replacement text` 的文档 B。
- 实际：B 的栅格已经出现，但 `.bq-pdf-text-host` 仍是 A 的 `Alpha line\nBeta line`，body 投影也仍是旧文本，可据错误文本建立引用。
- 根因：`upgraded` 状态未绑定 document/page/text 身份；旧值使升级 effect 直接返回，宿主移动 effect 又只依赖 `[upgraded]`，降级 effect 在 live/active 不变时也不会清理。
- 建议：升级状态与 staged 节点按文档和页身份作废，身份变化时同步恢复 plain 并重新对齐；增加同页号换文档回归。现有 claims 无对应断言。

verdict: 不放行

## 已检查且未发现新问题的边界

- round-35 六项修复对应的现有路径：12×12 满矩形、灰度空心框、跨段余槽、无 placed 切片、前缀边界、Canvas 三类抛错。
- 空译文、空白/零宽格式字符独占槽、截断 run、边距文字、窄行、旋转/未对齐页、复杂版式页均走整体保留或无块路径。
- 已绘单元源区间删除、源序混排、未覆盖切片分离及补丁端点选区未发现新反例。
- 模型 override 与暂停按 `translationId` 绑定；geometry/ground 状态按文档、页、ranges、raster 隔离。
- 当前 runtime-evidence 13 项通过，但哈希通过不能覆盖上述语义反例。
