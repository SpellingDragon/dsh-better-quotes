# orchestration Specification

## Purpose
TBD - created by archiving change add-fragment-fork-lineage. Update Purpose after archive.
## Requirements
### Requirement: 症状直译锚先于实现
The change SHALL establish the symptom-direct-translation test as the first acceptance row before implementation begins. It SHALL be red on day one as failing assertions (including the UI legs), not as skipped or `it.todo` placeholders, and turn green only when the full feature works end to end: open a local md document, select a fragment, quote-fork a child session whose first message carries the quote and source, scroll back to that fragment and see the child in the lineage panel with jump, and enter a node from the document-rooted mindmap when the mindmap is active (not in session view).

#### Scenario: 立案时锚已存在且红
- **WHEN** implementation starts after the start gate passes
- **THEN** the symptom-direct-translation test exists and fails (red) with failing assertions (including UI legs), not as `it.todo` or skipped placeholders

#### Scenario: 归档时红转绿且有回滚证据
- **WHEN** the change is complete and archived
- **THEN** the symptom test passes (green), AND run notes record both rollback-must-red and fix-must-green evidence, AND the archive gate answers「本变更全绿归档后用户那句话还会发生吗？→ 不会；证据＝症状测试完整回滚必红、修复必绿两次入 run notes」

### Requirement: 启动门
Implementation SHALL NOT begin until the symptom anchor exists and is red, the D2 subdomain boundaries are frozen, and each leaf task's verify triple (positive anchor, negative anchor, consumer anchor) is frozen on its task line.

#### Scenario: 缺锚不得开工
- **WHEN** a sub-change is dispatched whose leaf tasks lack a frozen verify triple
- **THEN** dispatch is blocked until the anchors are frozen on the task lines

### Requirement: 波次解锁依依赖
Sub-changes SHALL unlock when their dependencies are merged into main, not by wave barriers. Waves are reporting groups only.

#### Scenario: 01-data 入 main 解锁 W2
- **WHEN** 01-data interfaces are merged into main
- **THEN** 02-interaction and 03-visualization become eligible, parallel if their touch-sets are disjoint, otherwise serialized or merged

### Requirement: 契约守护
The change SHALL NOT modify dsh core packages. Shared plugin surfaces (client registration, storageDomain schema, lineage metadata format, lineage snapshot schema) SHALL be single-writer (orchestrator) or dispatched only after a frozen signature-level contract.

#### Scenario: 核心零改动
- **WHEN** the change is complete
- **THEN** the F1 assertion `git diff <baseline>..HEAD -- <dsh core paths>` is empty

#### Scenario: 同文件簇串行
- **WHEN** two leaf tasks touch the same file cluster
- **THEN** they are merged into one dispatch unit or serialized so touch-sets are disjoint

### Requirement: 三级验收
Each leaf task SHALL pass its vitest verify triple (exit 0). Each sub-domain SHALL pass its spec scenarios. The change SHALL pass its DoD including the symptom anchor red-to-green and the F1–F4 closeout tasks.

#### Scenario: 孙任务完成凭据
- **WHEN** a leaf task is reported complete
- **THEN** its positive, negative, and consumer anchor commands are re-run and exit 0

#### Scenario: 消费者锚真实入口
- **WHEN** a leaf produces a public artifact
- **THEN** a real public-entry or production-path call proves the consumer; a green component test alone is insufficient

### Requirement: 完成以复跑凭据为准
All completion SHALL be judged by re-run evidence against the original task-line acceptance surface, not by agent reports. Each wave close SHALL dispatch an independent read-only reviewer to assess deviation against the original (not shrunk) acceptance surface.

#### Scenario: 波后偏差评估
- **WHEN** a wave closes
- **THEN** an independent reviewer compares results against the original task-line acceptance surface and records deviations; rework stays within the wave

### Requirement: 同一批页卡

译文层 SHALL 显示原文层的同一批页卡（[C1]）；语言切换 MUST NOT 重建页面，且 MUST 保留页高、版心、缩放与滚动位置（[C4]）。译文节点直接切换 MUST 重置模型 override 与暂停状态，不得继承上一节点（[C31]）。

#### Scenario: 切层不重建

- **WHEN** 读者在第 286 页从原文切到译文
- **THEN** 同一页卡元素仍在（[C1]），页高、版心、缩放与滚动位置不变（[C4]）

### Requirement: 覆盖与排版

已译段 MUST 以采样页面底色覆盖其原文字块（[C2]）；覆盖行框顶部与左右 MUST 外扩 0.18×字号、底部 MUST 保留完整 0.22×字号底衬，覆盖原字形抗锯齿与下伸部；跨单元交叠仍 MUST 安全拒绝（[C17]）。覆盖 MUST 保留文字下方背景与线条：只有不透明底色按采样原色覆盖；非不透明底色、四角非纯色、原文字范围外存在非地面像素、原文字范围内存在可判定实心（含 2×2 彩色块、3×3 实心块、3×4/3×5 灰度空心框、5px 彩条、9×9 与 12×12 完整实心矩形、超过连通分量上限但完整填充的轴对齐矩形与小型三角）、二维交替纹理、稀疏等距点阵（含至少 2×3 的等距孤立点格）、超过连通分量上限的异形连通图形或一维多色图形，或整框存在长横/纵线的区域 MUST 整体保留原文（[C24]）。纯标点/盲文点字 MUST NOT 仅因点阵形状被拒绝，字范围内的粗体 CJK 连通竖画 MUST NOT 仅因长度或矩形包围盒被拒绝；彩色细长实心条即使长宽比超过 3 或缺口导致非满填充也 MUST 拒绝覆盖，薄 achromatic 竖规则 MUST 拒绝；单字 Han 或拉丁字形 MUST NOT 仅因正常组件形状或抗锯齿色相变化被误拒；能够解释为单笔横/竖画的组件可豁免，但新增实心块（含与字形同色连通或大于字形的组件）、彩色细条、薄 achromatic 规则与重复纹理仍 MUST 拒绝；连通体判定 MUST 复用同一组件结果，避免重复遍历（[C24]）。仅译文层 MUST 按需生成透明文本掩膜，按 document、页码与栅格质量缓存并随离屏释放（[C24]）。掩膜外的非地面墨迹，或实际像素与掩膜在任一方向不能按 alpha 合成一致，MUST 拒绝覆盖；遮挡、裁剪、不可见文字、多色、pattern 或 soft mask 无法证明时也 MUST 安全拒绝（[C24]）。源墨色 MUST 取掩膜不透明核心；无 opaque core 时，MUST 先证明跨所有 alpha 层不存在第二种有意义源色（独立 glyphBox 内的单像素异色与无 glyphBox 的少数异色也算，重叠归属不确定时拒绝），再应用最高有效 alpha 的该源色与 `rgba` 透明度（全局单一有意义源色已证明时，每个 alpha 层仅 1 像素也允许该源色作为候选；不同源色仍拒绝），多色或异常 alpha MUST 拒绝，不得伪装成不透明核心（[C29]）。译文 MUST 使用该段原文行框、源字体族与字号，字号 MUST NOT 大于原字号；字重与斜体不保证一致（[C7]）。译文短于段内行容量时，排版 MUST 分布到该段行框，避免贪心断行留下可避免的尾部空槽；比例分配失败时 MUST 有界回试合法断点，前段无法分布的余槽 MUST 可迁给后段（[C16]）。无法填满段内全部行槽或 unit 未完整包含其覆盖 run/行时 MUST 按放不下保留原文，不得部分覆盖或删除未覆盖行的投影；跨单元行框交叠时相关单元 MUST 全部保留原文，包括已被窄行/截断/边距条件拒绝的已知几何单元（[C19]）。每个译文行槽 MUST 包含非空白且非不可见格式字符；纯空白或零宽格式字符独占槽 MUST 使整个 unit 按放不下保留原文（[C25]）。译文行 MUST 使用源字体真实度量字宽与左右/上下实际墨迹边界；未命名字体，或页面声明 Canvas 但获取上下文、字体设置或度量抛错时，MUST 保留原文，不得以预留宽度假设适配，更不得裁掉已放置文字（[C20]）。源栅格可采样文字颜色时，译文行 MUST 应用文本掩膜不透明核心的源填充色；无掩膜的提取/测试路径按距地面距离加权代表墨色，不得取浅色抗锯齿众数，不得改用主题文字色（[C29]）。中文行首禁则 MUST 选择可行断点，不得把单个闭标点单独成行（[C21]）。

#### Scenario: 已译段

- **WHEN** 某段译文已就绪且有可用几何
- **THEN** 原文字块被覆盖（[C2]），译文在原框内排版（[C7]）

### Requirement: 未译与失败

未译与失败段 MUST NOT 被覆盖，MUST 带标记（[C5]）；几何已知但不可安全绘制（含窄行、截断 run、边距行、跨单元交叠或已采样背景拒绝）的 ready unit MUST 标为放不下而非待译（[C5]）；无几何、放不下或页内非轴对齐文字的段 MUST 按未译处理，保留原文并标记；栅格未成功渲染，或采样画布的上下文获取、图像绘制、像素读取抛错时 MUST 保留原文且不覆盖，不得产生未处理的异步拒绝（[C8]）。

#### Scenario: 未译、失败与退化

- **WHEN** 某段待译、失败、无框或放不下
- **THEN** 原文可见、带标记、无覆盖色块（[C5] [C8]）

### Requirement: 页面其余元素

配图、表格、线条、页眉页脚与书自印页码 MUST 保持原样（[C3]）；每页 MUST NOT 再出现第二个页码徽标（[C9]）。同一页卡实例的 document 身份变化时，旧定位文字层 host 与 staged 节点 MUST 同步作废，投影 MUST NOT 保留旧文档文本（[C32]）；同一 document/page 的 text 身份变化时 MUST 同步作废并显示新文本，页项缓存与原位几何 MUST 随 text/kind 及 page 对象修订身份失效（[C33]）；pageNumber 变化时页卡 MUST 重挂，旧 host MUST NOT 残留（[C32]）。

#### Scenario: 含图页

- **WHEN** 读者切到一页含图的译文层
- **THEN** 图的像素与位置不变（[C3]），页内只有一个页码（[C9]）

### Requirement: 版式闸门

非单栏正文的页面（多栏、表格、代码）MUST NOT 灌排译文：MUST 保留原文与配图，并标记为未译（[C11]）。单行或两行两列表格 MUST 同样触发版式闸门（[C22]）。栏沟阈值 MUST 按整行最大字号缩放，普通词距在大字号下或中间大字号 run 之后 MUST NOT 误判为表格（[C30]）。

#### Scenario: 复杂版式页

- **WHEN** 读者切到一页双栏、表格或代码页
- **THEN** 页面保持原像素，页角标记说出版式复杂（[C11]）

### Requirement: 布局段单元

新建翻译计划中，可干净切段的页 MUST 以布局段为译文单元，段 MUST 携带其源区间与行框，该段译文 MUST 填回该段行框（[C12]）；显式 `hasEOL` 行尾 MUST 保留为独立行槽，不得因小字号基线差落入固定容差而并线（[C26]）；既有翻译节点保留其已记录粒度，不承诺重排为布局段。源序重叠等切段不可靠的页 MUST 回退为减去边距后的单页正文单元（[C13]）；非单栏正文页 MUST NOT 出译文单元（[C14]）。页边距内的小字号书眉与阿拉伯数字书印页码 MUST NOT 进入任何单元（[C15]）；分段单元 MUST 同样应用边距排除，内容序交错的边距文字不得被段跨度吞入（[C27]）；无正文页的罗马数字书印页码 MUST NOT 进入任何单元（[C23]）；大字号标题 MUST 仍按正文切段（[C18]）。持续缩进且随后回到正文左缘的框内文字 MUST 与前后正文独立成段，正文左缘取该组最左行，单行首行缩进 MUST NOT 拆段（[C12]）。

#### Scenario: 段落切分

- **WHEN** 一页含标题、正文与框内文字
- **THEN** 每个布局段成为一个单元，其译文落在该段的行框内（[C12]）

### Requirement: 引用投影

覆盖后的原文文字 MUST 离开译文层的引用投影，投影 MUST 先按源偏移规范化 unit 顺序，混译时源片段与译文 MUST 按源区间顺序排列（[C6]）；覆盖矩形 MUST NOT 进入投影（[C10]）。已绘译文块与补丁 MUST 位于后续原文切片之上并接管指针，未覆盖原文区域 MUST 保持可选取；补丁端点 MUST 与可见译文属于同一 unit 选区，不得静默丢失；多个未覆盖源切片的指针命中区域 MUST 互不重叠；没有已绘 unit 时各源切片 MUST 按 unit 源序占有各自的命中区域，页首未覆盖切片 MUST 停在下个 unit 行框顶部，不得与其重叠；同一前后块 gap 内的多个可交互源切片 MUST 按源序细分该 gap；跨带 unit 的未覆盖源切片 MUST 按实际行框分别定位，不得使用 block 并集命中区；源切片定位 MUST 使用投影携带的源偏移，MUST NOT 按文本内容反查（[C28]）。部分重叠的前切片 MUST 保留可见文字与独占命中区，并从命中区挖除重叠矩形（[C28]）。完全重叠的前切片 MUST 移出布局与命中，但文本 MUST 留在引用投影中，后切片 MUST 保持可见和可选择（[C28]）。

#### Scenario: 译文层引用

- **WHEN** 读者在译文层选中一段已译文字并引用
- **THEN** 引用文本只含译文（[C6]），不含覆盖矩形（[C10]）
