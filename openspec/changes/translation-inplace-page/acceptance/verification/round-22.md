# round-22

verifier: 独立只读终审子代理（≠实施者；未改文件、未 commit、未触发模型）
scope: PDF原位层契约→规划/几何/回填/切层/投影/旧索引及验收证据
inputs: proposal/design/specs/claims、05 tasks、5域spec、final-sample-r24.json、r18六图、runtime-fullbook-r24.json
not-given: round-1..21、ORCHESTRATION结论、真实API；彩底/扫描页、嵌入字体加载时序、旧索引sourceHash重算、暂停跨完整重启持久性
commands:
- npx vitest run → exit 0，103文件/811测试
- npm run typecheck → exit 0
- runtime-evidence → exit 0，10 source哈希匹配，artifact=installed=9dc008…f94，artifact新于source
- Chromium 152生产函数+渲染探针、窄表格/像素检查 → exit 0

frontier:
- r22 N1 窄表格漏闸：2×2 gap2判prose、1 unit、2 patches，跨格补丁覆盖中央表格线；gap4才complex。→ 补<4长单元格反例并改闸门或收窄承诺。
- r22 N2 Zapfino W纵向裁字：em8、ascent.7/descent-.2、宽15.08，生产几何17.96×10.08且placed=true；Chrome行框18×10、scroll18×19，overflow hidden裁字。→ 补纵向度量/拒绝与真实浏览器负锚。
- r22 N3 S1–S10证据范围过宽：fullbook JSON明确S5原因横幅未触发、S8来自2页小样、S6仅验下一批标签且running=0，05 tasks却勾选完成。→ 降格表述并补跑未触发路径。

verdict: 不放行
