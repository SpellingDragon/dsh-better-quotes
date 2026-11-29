# round-23

verifier: 独立只读终审子代理（≠实施者；HEAD 708163b；未改仓文件、未 commit、未触发模型）
scope: 契约→分段/几何→回填→切层/投影→测试及真机证据
inputs: translation-inplace-page契约与claims、final-sample-r26.json、r18六图、runtime-fullbook-r24.json
not-given: round-1..22/ORCHESTRATION结论未作为证据；Windows、彩底/扫描页、完整重启、延迟字体加载未验
commands:
- npx vitest run → exit 0，103文件/817测试
- npm run typecheck → exit 0
- runtime-evidence.sh/validate.sh runtime-evidence → exit 0；claims s5 → exit 0
- stat/shasum → exit 0，artifact=installed=9bbde4…f26，artifact新于source
- Chromium生产探针/JSON断言/两页patch-only与coverage检查 → exit 0

frontier:
- r23 N1 纵裁：只比较ascent+descent，未计CSS基线半行距；Zapfino W/8px/12px高与Times New Roman @/8px高仍上下裁字。→ 按font metrics与实际墨迹定位基线，超框拒绝。
- r23 N2 连续闭标点：两槽24px、8px、中文，。渲染为中文/，。，下一行仍以闭标点开头。→ 连续闭标点整体回退。
- r23 N3 短表格：No宽12/Yes宽15、em10、gap1/2，单行/双行判prose并跨沟覆盖。→ 补短格判据或收窄承诺。
- r23 N4 罗马页码：仅Title+xii的无正文页pageMarginRanges=[]，xii被规划。→ folio判据扩展罗马数字。
- r23 N5 字重丢失：pdf-page-items丢fontName/字重，r18标题原图粗体、译图常规。PDF.js TextStyle不暴露字重；→ 查真实字体载体，否则明确降格样式保证。
- r23 N6 验收表述：S8仅小样、S6仅标签/树/页且零在飞、S5原因未触发；旧索引五样本零补丁是安全降级，不是733页译文通过。→ 降格表述。

verdict: 不放行
