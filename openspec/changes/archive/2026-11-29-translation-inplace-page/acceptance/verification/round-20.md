# round-20

verifier: 独立只读终审子代理（≠实施者；未改文件、未 commit、未调用模型）
scope: 契约、几何/切层/恢复/投影实现、指定测试及 r20/r18 样本
inputs: proposal/design/specs/claims、指定实现与测试、final-sample-r20.json、r18 截图与 runtime-evidence
not-given: round-1..19、ORCHESTRATION；未跑全书真机、Windows、彩底/扫描页及全部字体
commands:
- npx vitest run → exit 0，103 文件/803 用例
- npm run typecheck → exit 0
- runtime-evidence → exit 0，12/12 SHA 匹配，artifact 新于 source
- 生产函数+Chromium 组件探针 → exit 0；旧反例通过，样本4/4与patch-only残字0

frontier:
- r20 N1 C21：两槽8px、译文“中，”返回 fits=true，第二行单独“，”。→ 贪心断行在不可行时须拒绝整段。
- r20 N2 C20：Zapfino W 在8px槽 client8/scroll15/range15.09，全1em仍裁字。→ 需真实字体度量或保守拒绝。
- r20 N3 C22：单行两格表格线判 prose，补丁把黑线(85,97)覆盖为白。→ 单行两格也应入版式闸门。
- r20 N4 C19/C6：旧计划8000字截断，几何行范围0..8050，译文可放置却清空整行投影，尾部50字未译被覆盖。→ unit必须完整包含每个run/行，否则整体无block。
- r20 N5 文档：CHANGELOG 的表格保真/全em防裁字表述强于实现。→ 修复后改写并复验。

verdict: 不放行
