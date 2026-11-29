# round-48 独立只读终审报告

verifier: round-48 独立只读终审；未复用实施者结论。原仓、node_modules、.git、桌面 profile、用户浏览器均未修改；实验仅在 `/tmp/bq-r48-audit`。

scope: F5/F9/F10/F11、最终源码/artifact、echo 像素门、33 份 mutations。

inputs: round-47、r56 五份 JSON、runtime-evidence.tsv、claims.tsv、全部 mutations、specs/design/tasks/ORCHESTRATION、指定源码与测试及既有探针。

not-given: 未调用真实模型；未重跑 104 文件/978 测试、Windows、全部字体/DPI；未操作用户窗口或标签页。

commands:
- SHA 审计 exit 0：TSV 实为 13 条，13/13 匹配；artifact/installed 均为 `5bcb09c4…b5e4b`。
- 隔离 `npm run build` exit 0；归一化 bundle 内嵌绝对路径后，与最终 `client.js` 逐字节相同。带宿主 helper 的 host/client typecheck exit 0。
- 聚焦 Vitest exit 0：8 文件、320 测试。
- 33 mutations：`git apply --check`、`patch --dry-run` 均 33/33 exit 0；host/client typecheck 均 33/33 exit 0；对应行为测试 33/33 非零击杀。
- 独立 fullbook echo exit 0：page500 为 4 blocks/15 patches/waiting 5；pixel gate exit 0：286/500 `originalDifference` 3175/47774，patch/seam/outside 均 0；page500 chrome 差异 1 仅报告。小样 4/3，patch/outside 0。
- F5 Chrome 探针及断言 exit 0；F11 负锚 gate exit 0，但本应失败。

frontier: 非空。

### F5 高：重叠 glyphBox 仍吞掉单像素异色

- 文件：`src/client/reading/inplace-background.ts:288-295,350-356`；`src/client/pdf/page-blocks.ts:354-375`。
- 最小反例：`/tmp/bq-r48-audit/red-dot-x126.pdf`，quality=1，40pt 黑 `HHHH` 旁 3pt 红点；红 mask 像素 `(195,66)` 同时落入主字形与小点的 padded glyphBox。
- 实际/期望：实际判 `color/white + ink/black`、画 1 块补丁，截图该像素由 `[255,206,206]` 变白；期望整单元 refuse、0 补丁。
- 根因：`glyphBoxAt` 取首个命中框，红点被归入主框；`hasOwnGlyphBox` 因共享框索引判假，单像素阈值又忽略它。
- 建议：重叠归属视为不确定；按源 run/字形身份区分，凡无法证明独立归属即拒绝。

### F11 中：补丁内部像素门仍可假绿

- 文件：`openspec/changes/translation-inplace-page/acceptance/runtime-fullbook-echo-r56.json:294-298`；`/tmp/bq-r56-probe/pixel-gate-r56.mjs:129-145,209`。
- 最小反例：`/tmp/bq-r48-audit/gate-negative/`，在 page500 补丁内注入 530×2 蓝线，patch-only 保持原声明地面。
- 实际/期望：gate exit 0、verdict=pass；`originalDifference` 47774→48036，patch/seam/outside 仍全 0。期望检出背景线被擦除并失败。
- 根因：补丁内只对“自己声明的 ground”比较，`originalDifference` 不门控，也未用原文 mask 证明变化像素全是字形。
- 建议：以真实原文 text mask 作独立白名单；任何非 mask 变化必须失败，并保留该负锚。

正面证据: F9 无新问题，C19 双 hunk、C24 mask 窄化均干净且击杀。F10 未发现新反例：0.22em 底衬、同色共享跨度 seam、0.05 倍率有界、跨 unit 交叠拒绝、横邻线拒绝、蓝线核心 40→40。最终哈希、fullbook/小样几何与像素值均独立复现。

verdict: 不放行。F5 为用户可见替换错误，F11 为验收假绿。未声明 helper 不阻断 PDF artifact（无 helper 的隔离 build exit 0），但会使整包 typecheck exit 2、share test exit 1；若放行范围包含整包 CI，则属独立阻断。
