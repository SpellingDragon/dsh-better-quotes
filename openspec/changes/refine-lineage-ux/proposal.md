# Proposal — refine-lineage-ux

## Why

阅读视图顶部目前占三行（标题/路径/返回、路径输入+浏览+打开、PDF 翻页/缩放/文本层），而 fork 之后右侧只能看到“视口内”的平铺子会话，会话右栏的血缘标签也不会自动出现。用户原话：“我感觉现在交互体验不太好，上方内容太多了，之前约定的 fork 会话后能从右侧能够查看节点关系的需求也没有实现。” 四张交互草图已确认，本变更按确认后的交互落地。

## What Changes

- 阅读视图顶部压成一行：文档标题、PDF 翻页/缩放/文本层、⋯ 溢出菜单；路径/URL 输入、浏览文件、返回会话、复制路径进菜单；空文档仍由中央“打开文件”大按钮承接。
- 右侧从“视口内子会话”改为完整节点关系树：文档根 → 父会话 → 当前会话 → 子会话；阅读内部分栏与会话右栏标签共用同一棵树；分“节点关系 / 讨论”两页。
- 文档片段 fork 不再跳走：留在阅读视图，提示“已创建子会话”并提供“查看”；新节点由既有响应式桥自动入树。打开 fork 子会话时自动展开“血缘”标签；会话内 fork 仍进入子会话。
- 脑图 overlay 升级为宽画布图形（节点标题+片段摘录、当前高亮、失效虚线、缩放/适应），并从关系树头部“展开”直达当前文档；保留原有分析、刷新、侧栏入口与快捷键。
- 既有能力不回退：原生文件选择器、拖放、PDF、URL/网页、边注、讨论、会话嵌套 fork、脏守卫与错误提示全部保留。

## Capabilities

### New Capabilities

- `orchestration`: 症状直译验收、共享面单写、三锚验证与独立放行。

四个领域能力下沉到二级子变更，一级 `specs/` 只保留编排契约：

- `changes/01-slim-reading-header/specs/reading-chrome/spec.md`
- `changes/02-lineage-tree/specs/lineage-tree/spec.md`
- `changes/03-fork-flow/specs/quote-fork-flow/spec.md`
- `changes/04-mindmap-overlay/specs/lineage-mindmap/spec.md`

### Modified Capabilities

无。`openspec/specs/` 当前仅有 `orchestration`；本变更对其新增增量要求，其余能力为本插件新立。

## Impact

影响插件的浏览器端注册面（`interaction.ts`、`index.ts`）、阅读视图与右栏组件、血缘面板、脑图面板、locale、样式与测试；复用既有 lineage bridge、session catalog、`sidebarRight.openTabIn`、`Toast` 原语和 `shell.overlay`。不改变 dsh 核心、session 格式、模型可见协议、quote-fork 首消息 truth 或 registry 结构。`harden-lineage-e2e` 保持未归档，本变更只可能为其 03.6/03.7 提供回归证据，不代替其收尾。
