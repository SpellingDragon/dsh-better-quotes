# round-19

verifier: 独立只读终审子代理（≠实施者；未改文件、未 commit、未调用模型）
scope: 几何切段、原位回填、切层恢复、引用投影及 r19 验收证据
inputs: proposal/design/specs/claims、指定实现与测试、final-sample-r19.json、r18 截图与 runtime-evidence
not-given: round-1..18、ORCHESTRATION 结论；未重建 artifact、未触发新翻译、未做全书真机复跑
commands:
- npx vitest run → exit 0，103 文件/800 用例
- npm run typecheck → exit 0
- runtime-evidence checker → exit 0，12/12 哈希匹配，artifact 新于 source
- 生产函数+React 渲染探针 → exit 0；极短译/WWWW/禁则/2×2/重叠页五类旧反例通过
- Chromium 生产渲染与表格/窄行探针 → exit 0
- 截图像素核对 → exit 0；4/4、1+3/1+2 行、补丁=译文行、切层一致、patch-only 残字0

frontier:
- r19 N1 C20 仍不成立：@ 固定0.65em，20.81px/8px 的 @@@@ 被判 fits，Chromium client21/scroll29 裁字；785次字体测量216次低估。→ 阻断；改为真实度量或全字符保守估计。
- r19 N2 C22 漏闸：右列 x=100/110 的2×2表因左缘簇不稳判 prose，跨栏沟铺补丁。→ 阻断；按行内非重叠单元格识别，补错位右列反例。
- r19 N3 C19 部分覆盖：3px/10px 窄行 I 被踢出槽位但单元仍含它，首行覆盖、I 留投影且无 blocked。→ 阻断；单元含不可放行时整体保留原文。
- r19 N4 claims C20/C22 仍 green，与上述反例冲突。→ 退回 pending，修复后重录红/绿与变异。

verdict: 不放行
