# round-47 独立只读终审报告

verifier: round-47 独立只读终审；未复用实施者结论。原仓、node_modules、.git、桌面 profile、用户浏览器均未修改；探针仅在 `/tmp/bq-r47-*`。

scope: F5/F9/F10/F11、最终源码/artifact、echo 与像素门、33 份 mutations。

inputs: round-46、r56 五份 JSON、runtime-evidence.tsv、claims.tsv、全部 mutations、specs/design/tasks/ORCHESTRATION、指定源码与测试。

not-given: 未调用真实模型；未重跑全量 976、Windows、全部字体/DPI；未操作用户窗口或标签页。

commands:
- SHA/哈希审计 exit 0：14/14 匹配；隔离重建 `client.js` 与仓库逐字节相同，SHA 为 `3ded406…5045`。
- 最终源码 host/client typecheck exit 0；五文件聚焦 Vitest exit 0，216 passed。
- 33 份 `git apply --check`、`patch --dry-run` 均 exit 0；33 个变异树 host typecheck 均 exit 0，client 28 个 exit 0、5 个 exit 2。
- C24 聚焦测试 exit 1（2 failed，变异被击杀），C24 host/client typecheck exit 0。
- Chrome 158 真实 PDF/echo 探针 exit 0；小样 4/3，500 页 4 blocks/15 patches/waiting 5，复杂页 0 补丁。
- 去除未声明 helper 的隔离副本：build exit 0，`tests/share/export.spec.ts` exit 1。

frontier: 非空。

### F5 高：单像素可见异色仍被当异常吞掉

- 文件：`src/client/reading/inplace-background.ts:101-102,281-295`。
- 最小反例：`/tmp/bq-r47-real/red-dot-3.pdf`，同行 40pt 黑 `HHHH` 加 3pt 红 `.`。PDF.js mask 含 1 个红像素 `255,0,0,49`。
- 实际/期望：实际判 `color/white + ink/black`，绘制白补丁；截图像素 `(200,66)` 由 `[255,246,246]` 变白。期望整单元拒绝或按 run 保色。
- 根因：`>=2` 像素阈值无法区分真实小字形与孤立异常。
- 建议：按 run/字形盒归属判定；独立 run 的单像素异色也拒绝。

### F9 中：五个变异树并非类型洁净

- 文件：`openspec/changes/translation-inplace-page/acceptance/mutations/C1.diff:8`；同类为 C2/C12/C13/C19。
- 最小反例：C1 应用后 `PdfPages.tsx:331,333` TS2322/TS18048；C2 产生 `never` 属性错误，C12/C13/C19 亦报 TS2488/TS18048。
- 实际/期望：实际 client typecheck exit 2；期望 33/33 host/client exit 0。
- 根因：`false &&`、`[].map` 等变异改变 TypeScript 控制流窄化。
- 建议：重生成保持类型的行为变异。

### F11 低：fullbook 像素门“original”口径不实

- 文件：`openspec/changes/translation-inplace-page/acceptance/runtime-fullbook-echo-r56.json:88-110`；`/tmp/bq-r56-probe/run-fullbook-harness-r56.mjs:29`。
- 实际/期望：`originalDifference` 所用截图在译文层显示后采集，计的是译文字形而非原字形；门禁也只扫 patch 矩形，不扫 seam/框外。期望真实原文基线并覆盖 seam/框外。
- 根因：截图顺序与门禁区域不完整。独立隐藏层重跑 patchDifference 0、框外差异 0，故未形成当前产品假绿。
- 建议：先采集真实原文基线，再采集译文/patch-only；门禁覆盖 patch、seam 及框外不变区域。

正面证据: F10 框外蓝线核心 40→40，横邻线改判拒绝；新鲜 echo 的 286/500 patchDifference 0、排除标记后框外差异 0；C24 确实覆盖 mask 拒绝语义；最终 artifact/installed/源哈希均匹配。

verdict: 不放行。F5 为用户可见替换错误，F9 为验收链错误，F11 为证据口径缺陷。未声明 `@deepseek-ai/dsh-session-log-export` 未进入两个发布 bundle 且干净 build 通过，不单独阻断本次 PDF artifact；但整包 CI/干净安装门禁仍不可复现，须另单补清单。
