# 01 共享阅读位置

## 为什么

原文与译文位置不互通：译文 286 返回原文落 1/673。本域建立单一 `ReadingLocation`，让语言层、树入口、返回共享页码与锚点。

## 做什么

- `ReadingLocation {page?, unitId?, offset?, scroll?}` 作为单一真相。
- 原文/译文层切换、树译文层入口、返回原文都读写同一位置；PDF 用页，文本用 unit。
- PDF lease 保留；返回原文直接恢复原页，不重载。

## 边界与依赖

- 依赖：`load.pages`/`load.text`、索引 unit 的 `page/sourceOffset`、PDF reader 的页跳转能力。
- 被依赖方：02 头部、03 渲染、04 树入口、05 验收。
- 接口面：`ReadingLocation`、`setLocation`、`switchLayer`、`openLayerAt(location)`。
- 禁止：改译文渲染/头部/树显示；重载 PDF；引入双模式。

## 验收

S1/S9 与 L1 通过；原文 286↔译文 286 三次往返不变。
