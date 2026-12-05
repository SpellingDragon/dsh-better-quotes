# Tasks — add-lineage-web-share（顶层只编排）

> 只编排：本文件不含 leaf 实现任务，leaf 在二级子变更 `changes/<NN-domain>/tasks.md`（四件套自核心 `add-fragment-fork-lineage` 原样移入）。
> 启动门：分享直译锚（roundtrip）存在且红 + D2 子域边界冻结 + 每 leaf verify 三锚冻结。
> 波次语义：波次仅汇报分组，解锁 = 依赖入 main（非栅栏）。核心四片已归档入 main，本变更两片前置已满足（D3/D4 裁定完成）。
> 裁定：URL 路线 = browser-bridge（design D3，取代 04-web route TBD）；分享 = view-only 插件 viewer 形态 A（design D4，取代 05-sharing 形态待仲裁）。

## 跟踪图（关键路径红标）

```mermaid
graph TD
  CORE[add-fragment-fork-lineage 核心四片<br/>已归档入 main]
  subgraph W1[波次 W1 · 待实施]
    W[04-web 网页<br/>browser-bridge]
    S[05-sharing 分享<br/>view-only viewer]
  end
  F[F1–F4 收尾]
  CORE --> W
  CORE --> S
  W --> F
  S --> F
  classDef critical fill:#fdd,stroke:#c00;
  class S critical;
```

关键路径：05-sharing 分享直译锚（roundtrip）红转绿（变更级 DoD 症状锚，05 拥有）。04-web 与 05-sharing 触碰集不相交，独立可并行；04-web browser-bridge 适配器 runtime 腿另需 desktop remote-inject 根因修复（design D3）。

## 子变更清单（checkbox 跟踪；CLI 不识别嵌套，进度人工更新）

- [ ] **04-web**（`changes/04-web/`）— content-source-abstraction · web-fragment-anchoring（ContentSource 抽象 + 本地文件行为保持重构 + URL acquisition 入口 concrete + web 锚点/快照语义 + browser-bridge 适配器 + `source.kind='web'` D12 扩展）
  - 前置：核心 01/02 接口 shipped（已归档入 main）；**URL 路线已裁定 browser-bridge（D3）**——tasks 4.10 为选定路径、4.9 public-fetch 被否不实施、4.11 随 4.10 落地；4.6（D12 web 扩展）须编排者裁定单写回 `src/lineage/*`（D5）；browser-bridge 适配器 runtime 腿（4.10/4.11）另需 desktop remote-inject 根因修复（未决前置）；纯 client 入口逻辑（4.1–4.8）可先行。leaf 详见 `changes/04-web/tasks.md`（4.1–4.11 + 4.G）
- [ ] **05-sharing**（`changes/05-sharing/`）— lineage-share-export · lineage-share-viewer（只读 share package + 插件面板 view-only viewer，对方只能看不能续聊）
  - 前置：核心 01 registry/snapshot/纯函数 + 03 tidy-tree/forest-view shipped（已归档入 main）；**分享语义已裁定 view-only、viewer 形态 A 插件面板（D4）**——tasks 5.7/5.8 viewer 承载面解锁开工；导出端（5.2–5.4/5.9）与解包/投影纯函数（5.5/5.6）不受承载面影响可先行；分享直译锚（roundtrip，5.1/5.10）由 05 拥有。leaf 详见 `changes/05-sharing/tasks.md`（5.1–5.10 + 5.G）

## 收尾 F（一级直管）

- [ ] **F1 契约零改动断言**：`git diff <基线>..HEAD -- <dsh core 路径>` 为空（纯插件侧，核心不动）
- [ ] **F2 全量门禁**：`npm run build && npm run typecheck && npm test` exit 0（三条独立语句，不与 commit 串联）
- [ ] **F3 DoD 逐项核验入 run notes**：含分享直译锚（roundtrip）红转绿（完整回滚必红、修复必绿，两次证据）；归档前必答（B8）：「本变更全绿归档后用户那句话还会发生吗？→ 不会；证据＝分享 roundtrip 完整回滚必红、修复必绿两次入 run notes」
- [ ] **F4 archive + 导览**：`openspec archive add-lineage-web-share --yes` + 导览文档（域 → 证据链接）；DoD 未过不得归档