# Tasks — harden-lineage-e2e

> 一级只编排；实现叶在各子域 tasks。启动门=W0 症状证据已记录。波次仅为汇报分组，解锁以依赖产物落地且验证通过为准。

```mermaid
graph LR
  W0[症状直译锚] --> L[01 live-lineage]
  W0 --> S[02 session-nested-fork]
  L --> E[03 entry-regression]
  S --> E
  E --> R[独立审问与 DoD]
  S:::critical
  R:::critical
  classDef critical stroke:#d33,stroke-width:2px
```

## 子变更清单

- [x] 01 `changes/01-live-lineage/`：桥 watch、响应式消费者、DOM commit 后测量、最后页 abort、target reconcile 清理、真实 scrollport（叶 1.1–1.5 全绿）。
- [x] 02 `changes/02-session-nested-fork/`：会话浮层、父链、真实注册、真机嵌套回父、重复选段、在途草稿隔离、来源导航（叶 2.1–2.7 全绿）。
- [ ] 03 `changes/03-entry-regression/`：PDF/拖放/脑图已有真机凭据；真机回写新增分析 cwd 与模型路由叶 3.6/3.7；Desktop 原生选择器与附件边界复核，失败即新开对应修复叶。

## 收尾

- [x] F1 契约零改动：确认未改 dsh 核心、session 事件格式和既有整消息引用契约。
- [x] F2 全量门禁：`npm run typecheck`、`npm test`（80 文件 492 项）、`npm run build` 分别独立执行且 exit 0。
- [ ] F3 DoD：记录症状回滚即红/恢复即绿、真实浏览器场景、分析 YAML 附件和核心场景 Mermaid 泳道图；待独立放行与 Desktop 边界裁定。
- [ ] F4 用户明示后归档，并更新 RUN-NOTES 与导览。
