# round-21

verifier: 独立只读终审子代理（≠实施者；未改文件、未 commit、未调用模型）
scope: 指定实现、5组测试与r22/r18样本
inputs: proposal/design/specs/claims、runtime-evidence、final-sample-r22.json、r18截图
not-given: round-1..20/ORCHESTRATION；全书及S1–S10未验；完整栅格哈希未提供
commands:
- npx vitest run → exit 0，103文件/807测试
- npm run typecheck → exit 0
- runtime-evidence → exit 0，12/12哈希匹配，artifact新于source
- 生产函数+浏览器渲染 → exit 0；旧反例均通过
- 样本核对 → exit 0；4/4、1+3/1+2、补丁=译文行、切层一致、patch-only残字0

frontier:
- r21 N1 窄表格漏闸：gap5的两格判prose并铺128.6px跨栏补丁。→ 缩小gutter阈值并补gap5负锚。
- r21 N2 数字大标题误判页码：边距带“2026”em28/正文em14被pageMarginRanges排除，无单元无标记。→ 大字号数字标题按正文，只有小字号/无正文数字才作folio。
- r21 N3 验收未闭合：F3、全书取样、S1–S10、断言对账仍未勾选。→ 补证据后终审，不能仅凭小样放行。

verdict: 不放行
