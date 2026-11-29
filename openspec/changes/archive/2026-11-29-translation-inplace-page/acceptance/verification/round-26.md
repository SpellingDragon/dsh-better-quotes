# round-26

verifier: general-purpose 独立只读子代理（≠实施者；未修改文件、未调用模型、未操作 UI）
scope: `/Users/pengweiye/Documents/codes/dsh-better-quotes/{src/client,tests,openspec/changes/translation-inplace-page}` 冻结面。
inputs: design/tasks/ORCHESTRATION/specs/changes、claims/runtime-evidence/r32 JSON；artifact `/Users/pengweiye/Documents/codes/dsh-better-quotes/lib/client.js` SHA-256 `6d76c943966946a3f07e30ff2d83c4e846dd0e2eb681eff59d9630861a498ee7`。
not-given: 真实模型译文、Windows、全 733 页视觉、桌面 UI、claims 变异/build/deploy；未复跑 842 全量。α 合成探针显示 `a=128/9` 会丢透明度，但 PDF.js 生产 canvas 为 `alpha:false` 且填白，当前不可达；名义 quality 坐标一致，fractional canvas floor 偏移未穷举。
commands:
- `npx vitest run tests/inplace-background.spec.ts tests/inplace-pages.client.spec.tsx tests/inplace-geometry.spec.ts tests/inplace-render.client.spec.tsx tests/reading-view.client.spec.tsx tests/translation-model.spec.ts --reporter=dot` → exit 0（6 文件/174 测试）
- `npm run typecheck` → exit 0
- `shasum -a 256`（artifact/installed）及 Node 逐行 hash → exit 0（13/13 匹配，两产物同哈希）
- `node --input-type=module -e`（esbuild `write:false` 内存探针）→ exit 0：N1/N2/N5/N7/N8
- `node --input-type=module -e`（jsdom + flushSync 生产组件 harness）→ exit 0：N1/N3/N4/N5/N6

frontier:
- N1 场景：角点间短划线、虚线、曲线、图标、渐变。证据：120×20 白底行中 20px 短划线、20/30 虚线、曲线、81 采样图标均被判白色；PdfPages harness 确认补丁盖住 20 个原像素。230–250 渐变返回 `rgb240`，整框 2400 采样被均色。根因：四角多数加长横/纵连续 run 不证明整框平坦，`SAME_GROUND=24` 均值抹平渐变。影响：直接违反 C3/C24 与用户目标。建议：整框前景分割，或保守拒绝无法排除文字的非地面成分，补短/虚/曲/渐变负锚。
- N2 场景：页内旋转/斜切文字。证据：生产 `readPageItems` 将 `[0,1,-1,0,50,50]` 归一成水平 transform，`pageBlocksResult` 给出 `x66.43,y132.03,w40.48,h1.81` 水平薄框。根因：仅检查 viewport rotation，丢弃 item transform a–d。影响：旋转标签、水印等会盖错像素或残留原文。建议：非轴对齐 transform 整体拒绝，或计算变换后四边形。
- N3 场景：计划区间变更。证据：同页 range `0:10→0:22`，flushSync 首帧仍为 1 补丁、新译文“二”配旧框、旧投影；随后才清空重算。根因：`CardInPlace` 的 result/grounded 未随 rangesKey 同步失效，取消标志只挡晚到 Promise。影响：重译、换计划、raster 更新时闪错块/错投影。建议：状态按 ranges/raster/document key 派生，或 layout effect 绘前清空，并补首帧断言。
- N4 场景：栅格渲染失败。证据：`renderPage` 拒绝后卡片 `status=failed, ink=text`，仍有 1 个纸色补丁、`plain=""`、译文可见。根因：`raster===undefined` 混淆待渲染、失败和无栅格。影响：失败页原文回退被遮，违背“不可读不覆盖”。建议：传入 raster 状态，失败/待定保留原文，仅成功解码后分类。
- N5 场景：多段混译投影。证据：“译/原/译”实际 `textContent` 为 `\nGamma delta\n第一段译文第三段译文`，文档序应为 `第一段译文\nGamma delta\n第三段译文`。根因：先渲染全部 uncovered pre，再渲染全部翻译层。影响：引用 offset、跨层选区、锚点和阅读顺序错误。建议：按源区间交错插入翻译节点，或维护独立有序投影。
- N6 场景：译文层切换。证据：tr1→tr2 且 tr2 index 延迟时，variant 已为 tr2，正文仍显示 tr1；tr1 有缺失单元时批次调用从 `[tr1]` 变 `[tr1,tr1]`。根因：variant 变化未清 translationData，队列读取旧 index，watch effect 又清空 inFlight。影响：错文展示、串层状态、真实环境重复模型调用/计费。建议：data 绑定 translationId，切换即清；队列只接受当前 id，并保留或取消旧请求。
- N7 场景：高密度页性能。证据：quality=3、24 行、3.63M 像素/页，Node v20 十次分类中位 69ms，未含 PNG 解码/getImageData；无全书时延门。根因：逐像素对象加逐行逐列扫描在主线程同步执行。影响：高 DPI/宽页打开、缩放卡顿。建议：typed array、一次整页采样或 worker，并补 p95 门。
- N8 场景：规格/验收过宽。证据：C3/C24 称全部配图、线条、非纯色不变，被 N1 推翻；C3 只验 img 节点/src，C24 变异只关闭 refuse 分支。C12 要求干净页一律按段，但旧整页计划实测 2 段仍回填 1 块；design/ORCHESTRATION 承认近似，spec/claims 无例外。建议：收窄断言或修实现；旧计划标明粒度例外并补消费者锚。

verdict: 不放行
