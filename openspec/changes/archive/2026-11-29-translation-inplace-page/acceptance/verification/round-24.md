# round-24

verifier: 独立只读终审子代理（≠实施者；未改文件、未 commit、未调用模型）
scope: proposal/design/spec/claims、PDF几何/规划/回填/投影、相关测试与r27证据
inputs: final-sample-r27.json、r18六图、runtime-fullbook-r24.json
not-given: 精确半行距基线回归用例、仪器化残字计数、新段计划全书真机样本；全书S5原因横幅未触发
commands:
- npx vitest run → exit 0，103文件/824测试
- npm run typecheck → exit 0
- claims f → exit 0
- runtime-evidence → exit 0，source/artifact/installed哈希一致

frontier:
- r24 N1 C18：无正文页仅含大数字标题+小页码时bodyEm=0，两者均被FOLIO_PATTERN排除，标题静默漏译。→ 无正文时按页面相对字号识别大标题。
- r24 N2 C20/D6：真实墨迹校验只在首个fit后执行一次，溢出即拒绝，不回退重试；Times @在0.925档可容纳却被拒。→ 把墨迹校验接入每次缩档尝试。
- r24 N3 全书证据仅五页暂停旧索引零覆盖，不能证明新段计划全书效果。→ 补733页新计划离线全覆盖审计，明确不等同全书真机翻译。

verdict: 不放行
