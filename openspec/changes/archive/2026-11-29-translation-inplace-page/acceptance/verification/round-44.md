# round-44 独立只读终审报告

verifier: round-44 独立只读终审者；未复用实施者结论。仓库、node_modules、.git、桌面 profile 与用户浏览器均未修改；探针及独立 Chrome profile 仅位于 `/tmp/bq-r44-audit.Y902Ay/`。

scope: 生产 PDF.js 文本掩膜、C24 图形判定、C29 源墨色、C28/C6 源切片与指针、页面生命周期、性能与验收证据。

inputs: 已读 round-43 报告、r54 四份 runtime JSON、runtime-evidence.tsv、当前 specs/design/tasks/claims、C3/C6/C24/C28/C29 mutations 与 red logs，以及指定 PDF/reading 源码和对应测试。

not-given: 未调用真实模型、未翻译书籍、未安装依赖、未运行 claims/mutation、未跑全量测试或仓库构建、未操作桌面应用。未穷举字体、DPI/viewport、PDF 引擎、Windows 或全书页面。

commands:
- 聚焦 Vitest：8 个 PDF/in-place 测试文件 → exit 0，208 passed。
- `npm run typecheck` → exit 0。
- reading-view 聚焦 Vitest：in-place/identity/geometry/other elements/complex/node switch → exit 0，10 passed、76 skipped。
- 合成 mask 探针 esbuild + Node → exit 0。
- PDF 夹具生成 → exit 0。
- PDF.js runtime esbuild + 独立 Chrome CDP → 最终 exit 0；首轮因探针未定义 `__DSH_PDFJS_ASSETS__` 得到应用级错误，补齐后复跑。
- pointer React 探针：bare React 解析 → exit 1；ESM dynamic require → exit 1；改用 workspace `NODE_PATH` + CJS → exit 0。
- 14 行 runtime-evidence SHA-256 对账 → exit 0，0 mismatch。
- 最终五文件哈希、Git status、node_modules 审计窗口复核 → exit 0；指定哈希全部 MATCH，node_modules 新增/修改文件为 0。

frontier: 非空。

### F1 高：生产 textMask 实际为不透明黑底，掩膜判定与源墨色同时失效

- 文件：`src/client/pdf/pdf-runtime.ts:175-184`；`src/client/reading/inplace-background.ts:245-268,270-297,312-323`。
- 最小反例：独立 Chrome 使用当前 `pdfjs-dist@6.3.289` 和 production `browserPdfRuntime`。200×200 PDF 的 mask 为 70,756/70,756 像素 `alpha=255`；真实两页 sample 为 891,662/891,662 全不透明。红色正文 `HHHH` 的分类结果为 `ink: rgb(0,0,0)`；20% 透明度黑字的分类结果也为 `rgb(0,0,0)`。
- 实际/期望：实际黑底成为掩膜众数，所有译文墨色变黑，掩膜外排除退化为全页 1px 支撑；期望掩膜文字外透明、图形拒绝、源墨色取文字核心。
- 根因：仅向 `page.render` 传 canvas 时，PDF.js 以 `alpha:false` 获取 2D context；`background:'transparent'` 不能把已有不透明 backing store 变透明。分类又从不透明像素众数取 `maskColor`，黑底自然占绝对多数。
- 建议：mask 必须显式使用 `alpha:true` 的 canvasContext/OffscreenCanvas，并加入真实 PDF.js 运行时断言“文字外 alpha=0”。不得继续把 `background:'transparent'` 当作透明保证。

### F2 高：operationsFilter 未隔离 Form XObject，图形仍进入文本掩膜

- 文件：`src/client/pdf/pdf-runtime.ts:164-184`，关键为 blocked 集合与 `paintXObject`。
- 最小反例：单页 PDF 的全部内容位于 Form XObject：黑色 `FORM` 文字加 50×20 红色矩形。生产 mask 中实际出现 1,716 个红色像素；矩形本应不是文字。
- 实际/期望：实际 Form 内图形被当作掩膜源色；期望 mask 只含文字绘制，Form 图形不得进入。
- 根因：PDF.js 6 将 Form 展开为 `paintFormXObjectBegin/End` 加嵌套操作，并非顶层 `paintXObject`；逐操作 filter 也不能仅靠过滤 begin/end 跳过整个嵌套区间。此外 filter 索引取自首次 display operator list，而 mask render 使用 annotation-disabled 的另一份列表。
- 建议：按实际执行 operator list 维护 Form/group 嵌套区间并整段过滤，或使用明确的文字绘制通道；页面与掩膜必须采用一致 annotation/list 身份。补 Form 文字+图形、annotation、OC、pattern、Type3 的真实运行时负锚。

### F3 高：即使提供理想透明 mask，1px 支撑、颜色区间与半透明回退仍可绕过

- 文件：`src/client/reading/inplace-background.ts:270-297,312-323`。
- 最小反例：透明 mask 只画 1px 竖笔，实际页面增加贴附 3×3 空心框 → 返回 `color`；黑字旁相邻红色像素 → 返回 `color`；`alpha=128` 的纯黑字 → 返回 `ink: rgb(0,0,0)`。附加红色多色区域面积更大时，众数直接改选红色。
- 实际/期望：实际附加图形可被覆盖，半透明字被改成不透明黑，众数可被附加/多色文字劫持；期望 C24 拒绝附加图形，C29 无 opaque core 时不得宣称已恢复源填充色。
- 根因：邻域任一 mask 像素即视为支撑；黑字白底时 `[ground,source]±24` 覆盖整个 RGB 立方；mask 分支跳过图形启发式；无 opaque core 仍回退最强 alpha 像素。
- 建议：区分同坐标掩膜、抗锯齿合成与邻域容差；不确定像素不得扩张认定为文字。图形检测应覆盖 mask 外/不确定像素；无 opaque core 时保留原文或按合成色与 alpha 建模，不能取最强像素冒充实心核心。

### F4 中：最终碰撞通过关闭可见原文指针，违背可选择契约

- 文件：`src/client/reading/InPlaceLayer.tsx:515-533`，关键为 `528-530`；当前测试 `tests/inplace-render.client.spec.tsx:449-469` 明确断言后切片 `pointer-events:none`。
- 最小反例：两个未译 unit `AAAA`、`BBBB` 使用同一真实行框；投影保留两段可见文字，但后切片 `BBBB` 的 pointer-events 为 `none`。
- 实际/期望：实际可见 `BBBB` 不能通过该区域命中选区；期望未覆盖原文保持可选择，且命中文本与可见内容一致。
- 根因：碰撞解决方式是禁用后切片，而不是拆分/裁剪命中几何；这把“指针不重叠”变成了“可见文字不可选”。
- 建议：按真实行框裁剪或细分命中区；真正叠印时按可见绘制顺序映射，并保留键盘/DOM 选区路径。补 `elementFromPoint` 与真实 Selection 负锚，不能只断言 `pointer-events:none`。

证据与契约:

- 五份指定哈希与全部 14 行 runtime-evidence 均匹配；`lib/client.js` 含当前掩膜、sourceLines 与碰撞实现。
- r54 `mask-probe-r54.json` 未记录源码/artifact SHA 或精确命令；runtime interaction 的 `sourceHit/sourceSelection` 均为 false，未证明未覆盖原文可选。
- C24 mutation 仅关闭 `maskMatchesAt`；C29 仅让 mask 分支返回 null；均未覆盖生产 mask 透明度、Form 过滤、半透明核心和众数劫持。C28 虽变异碰撞，但测试把“关闭可见原文指针”固化为预期。
- 连续第二次 `renderPage` 在真实 PDF.js 中成功且图像/mask 一致；未确认清理泄漏。sample 第二次 render 约 33.8ms，双 render 与 mask data URL 的额外 CPU/内存成本仍存在。r54 bench 只测无 mask 分类，约 28.46ms/3.63M 像素，不能证明端到端性能。
- spec 的“透明文本掩膜”“掩膜不透明核心”“未覆盖原文保持可选取”均被上述实测推翻。

verdict: 不放行
