# round-17

verifier: general-purpose 独立只读子代理（≠实施者；另由 Ω 真机复现）
scope: translation-inplace-page 的 proposal/design/spec/claims、PDF 几何/规划/渲染/投影/ReadingView 接线、2 页小样真机结果
inputs: 当前仓库与用户目标“除文字外页卡、版心、缩放、滚动、配图、页码不变；按布局段切单元并回填段内行框”
not-given: 未向审者提供 round-16 放行结论；审者未修改文件
commands:
- Ω：node /tmp/bq-w5-probe/inspect-sample.mjs → exit 0；新构建离线计划 3 单元
- Ω：Desktop 9222 新路径小样 → exit 0；3/3；p1 标题/正文分开，p2 标题仍英文
- Ω：runtime-evidence checker → exit 1；artifact_mtime=1795452467 older than source_latest=1795453526
- Ω：fresh sample DOM → exit 0；p1 正文 3 补丁/2 译文行，无 overflow；复杂页零单元标记与投影精确区间已有负锚
- Ω：capacity 修复后同一小样 → exit 0；4/4，p1 正文 3/3 行、p2 标题+正文 1/2 行，补丁数=译文行数
- Ω：两页 patch-only 像素门 → exit 0；补丁内原字形像素均 0
- Ω：npx vitest run → exit 0；103 文件/793 测试；npm run typecheck → exit 0
- Ω：claims f → exit 0；18 条 claim 全绿、变异全杀

frontier:
- r17 N1 真机证据脱离构建树：桌面 profile 加载旧 lib，2/2 旧整页计划被误当分段结果。处置：重建部署；新增 R40 哈希+ mtime 门与 5.7。
- r17 N2 当前新构建仍有原字形抗锯齿残影、可避免尾部空槽、中文逗号行首。处置：行框外扩、短译文分布、行首禁则；修复待真机复验。
- r17 N3 块缓存不随 ranges 更新；投影按整 unit 删未覆盖行；复杂页零单元无标记。处置：删块结果缓存、按绘制行区间投影、复杂页页级标记；已有负锚。
- r17 N4 源字体族未传入译文行。处置：UnitLine 透出 fontFamily 并接入渲染；待 2.7。
- r17 N5 顶部 5% 边距一刀切吞掉大字号页标题。处置：只排除小字号书眉/数字页码；待 1.10。
- r17 N6 按段数触发整页回退，使干净多小段仍近似。处置：删除段数回退，只保留源序不可靠回退；待 1.11。
- r17 N7 变宽行槽仍留尾空槽：真机 p1 源宽 532/457/260，等字符数均分在窄槽失败并退回贪心两行。处置：新增 2.8 按容量分配与变宽负锚；修复待复验。

verdict: 不放行
