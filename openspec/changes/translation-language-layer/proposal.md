# 译文语言层（交互优化）

## Why

上一变更把译文做成了第二个阅读模式：原文是分页 PDF + PDF 工具栏，译文是连续流 + 另一套头部；位置不互通（译文 286 返回原文落 1/673），工具栏重复，树里出现多个译文行和模型 id，文案仍是 `quote-fork`。阅读被拆成两个应用。旧计划已归档为 `2026-11-22-translation-reader-variant`，其 6 项未完成任务和跳过的 specs 不回填、不视为完成。

## What Changes

- 同一阅读面、两个语言层：原文与译文共用页宽、页边距、页码、缩放和位置；语言切换不换页、不重载 PDF、不开会话。
- 共享阅读位置：`{page, anchor, scroll}` 单一真相；原文↔译文、树入口、返回都按同一位置。
- 统一工具栏：标题行 + 一条工具行 + 一个 `⋯`；PDF 控件与译文模型/状态/暂停/失败同栏；T/页码/缩放有可读标签。
- 译文层按原页几何渲染：同一页宽/页码/缩放；未译段保留原文并标“待译”，已译段原位替换；不再另起连续流。
- 树只有一个“译文 · 中文”层：模型只在头部，引擎会话只在侧栏；引用挂所在层；文案为“引用此段”。
- 失败、进度、自动暂停在两层可见；干净首屏，一个译文层、零测试残渣。

## Capabilities

| 能力 | 域 |
|---|---|
| 共享阅读位置与语言层切换 | 01-shared-location |
| 统一头部/工具栏与可访问性 | 02-unified-header |
| 原页几何内的译文层渲染 | 03-language-layer-render |
| 树身份、模型副信息、跨层状态、引用 | 04-identity-status |
| 冻结验收清单/故事板与路径测试 | 05-acceptance-harness |

## Impact

- 归档旧计划（specs 跳过），新计划接管；旧两项模式代码被替换，不保留双模式。
- 不改 dsh 核心；主要改 `src/client/reading/`、`src/client/panel/`、`src/client/interaction.ts`、`src/client/locales.interaction.ts`、`src/client/styles.interaction.ts` 与测试。
- 验收以 `acceptance/interaction-checklist.md` 和 `design/interaction-storyboard.png` 为唯一冻结项。
