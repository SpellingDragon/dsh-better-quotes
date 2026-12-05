# Tasks — refine-lineage-ux

> 一级只编排；实现叶在各子域 tasks。波次仅为汇报分组，解锁以依赖产物落地且验证通过为准，不等整波。

```mermaid
graph LR
  W0[W0 症状红证据] --> T[02 tree model+UI]
  W0 --> H[01 header]
  W0 --> M[04 mindmap canvas]
  T --> I[W2 共享面集成]
  H --> I
  M --> I
  I --> F[W3 真机+独立审问+DoD]
  I --> K[03 fork flow]
  K --> F
  F:::critical
  K:::critical
  classDef critical stroke:#d33,stroke-width:2px
```

## 子变更清单

- [x] 01 `changes/01-slim-reading-header/`：单行头部与溢出菜单（叶 1.1–1.5）。
- [x] 02 `changes/02-lineage-tree/`：完整树模型、树组件、阅读分栏两页与会话标签（叶 2.1–2.6）。
- [x] 03 `changes/03-fork-flow/`：文档 fork 不跳转、toast、自动展开标签与会话 fork 分流（叶 3.1–3.5）。
- [x] 04 `changes/04-mindmap-overlay/`：脑图宽画布、缩放/适应、当前高亮与树头入口（叶 4.1–4.5）。

## 收尾

- [x] F1 契约零改动：确认未改 dsh 核心、session 格式、lineage truth/registry/桥文件格式与既有 quote-fork 协议。
- [x] F2 全量门禁：`npm run typecheck`（exit 0）、`npm test`（87 文件 / 571 项）、`npm run build`（exit 0），分别独立执行。
- [x] F3 DoD：症状红证据（W0 六条失败原文）+ 全绿；真机 `/tmp/bq-w3-final-doc.png`、`/tmp/bq-w3-final-idle.png`、`/tmp/bq-w3-child.png`、`/tmp/bq-w3-mindmap.png`、`/tmp/bq-w3-forked2.png`；fork 会话体验复验 `/tmp/bq-child-now.png`（前：175px 来源块+协议前言）→ `/tmp/bq-child-final3.png`（后：76px 单行来源+来源卡片+片段标题）、`/tmp/bq-fork-new-reading.png`（真实 fork 留驻与新节点）；独立审 r1–r4：r1–r3 的 P1/P2 已修；r4 仅余 P3（store 注释、ready 文档遇 seed 被清空、台账历史数）并已修；P0–P2 frontier 空。
- [ ] F4 用户明示后归档，并更新 CHANGELOG 与 RUN-NOTES。
