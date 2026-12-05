# Design — 04-mindmap-overlay

## Context

现有 `MindmapPanel` 是分栏：左文档列表（`MindmapTreeList`）与右树画布（`MindmapGraph`），置于 `Modal headless` 内；实测宽度约 600px。头部仅有“开启分析 / 刷新 / 关闭”。`MindmapGraph` 已能绘制节点与 stale 虚线，但节点卡片信息少、没有缩放/适应、没有当前会话高亮。`registerMindmap` 持有 store 与 toggle，但目前不向其他域暴露 summon。

## Goals / Non-Goals

**Goals:** 与草图 4 对齐的宽画布；节点关系可读；缩放/适应；从关系树直达当前文档；保留既有分析/刷新/侧栏/快捷键。

**Non-Goals:** 不重写 tidy-tree 布局；不做拖拽编辑；不做缩放/选中持久化；不新增 Host 读取；不改分析命令与 bridge。

## Decisions

- **M1 宽画布。** `.bq-mindmap-overlay` 改为 `width: min(1120px, 94vw); height: min(660px, 88vh)`；头部固定高度，画布占满剩余空间，保留 Modal 的焦点陷阱与 Escape。
- **M2 头部。** 标题、当前文档名、文档选择（根数 > 1 时用原生 select 或菜单）、缩放 `− / 80% / +`、适应、刷新、开启分析、关闭。按钮沿用 `bq-mindmap` 样式与 tooltip；不新增第二行 chrome。
- **M3 节点与边。** 卡片显示标题 + 片段摘录（截断）；文档根用深色描边，当前会话用强调色描边，墓碑降灰；stale 边用琥珀虚线并保留提示；普通边用既有连接线。点击节点仍先关闭 overlay 再进入会话（沿用“避免对话框悬在新会话上”的既有顺序）。
- **M4 缩放/适应。** 引入纯模块 `mindmap/zoom.ts`：缩放档位、上/下一档、对给定内容边界与视口计算 fit（下限与上限）；组件只持有当前档位/比例与滚动位置。画布外层 `overflow: auto` 负责平移；内层 `transform: scale()` 以左上角为原点。适应=按内容 bbox 计算比例并重置滚动。滚轮缩放可选，若实现须阻止默认滚动并在档位内取最近值。
- **M5 summon。** `registerMindmap` 返回 `{ dispose, summon }`。`summon(root)`：若 store 已有森林且包含该 root，先 `selectRoot`；否则写入 selected，等 `commitForest` 时保留有效 root；随后 `openPanel`（不 toggle）。侧栏/快捷键继续用内部 toggle。`index.ts` 先注册 mindmap，再把 summon 传给 `registerInteraction`。
- **M6 入口。** 关系树头部“展开”调用注入的 `openMindmap(rootDocumentId)`；无文档根时禁用。会话标签中的“展开”传当前链的文档根。
- **M7 保留。** “开启分析”、刷新、空态、失败态、文档根数量为零时的说明、stale 图例都保留；文档列表移除后，多根选择由头部承担。

## Risks / Trade-offs

- [大图缩放后的可读性] → 默认适应宽度但不低于可读下限；用户可放大并滚动平移。
- [头部拥挤] → 文档选择用紧凑菜单，分析/刷新用图标按钮；窄宽下文档名截断。
- [现有测试断言 `.bq-mindmap-split`] → 按新结构重写为画布与头部控件断言；保留导航与 stale 测试。
- [summon 与 toggle 语义混淆] → 树头用 summon（只开不关），侧栏/快捷键保留 toggle；测试分别断言。

## Migration Plan

纯展示层重构，store 与桥数据不变。回滚恢复旧分栏面板与窄弹窗；入口/分析/刷新语义保持。
