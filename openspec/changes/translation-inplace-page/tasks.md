# 任务（一级：只编排）

<!-- 只编排；启动门：W0 两页原型经用户目验后才进 W1；波次=汇报分组，解锁=依赖合入 main -->

```mermaid
graph TD
  W0[W0 两页原型] --> W1[01 几何 + 02 覆盖排版]
  W1 --> W2[03 切层不重建]
  W2 --> W3[04 引用与选区]
  W2 --> W4[05 验收]
  W3 --> W4
```

- [ ] changes/01-block-geometry —— 验证：bash $SKILL/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/01-block-geometry
- [ ] changes/02-inplace-render —— 验证：bash $SKILL/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/02-inplace-render
- [ ] changes/03-layer-switch —— 验证：bash $SKILL/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/03-layer-switch
- [ ] changes/04-quotes-selection —— 验证：bash $SKILL/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/04-quotes-selection
- [ ] changes/05-acceptance —— 验证：bash $SKILL/scripts/validate.sh sub openspec/changes/translation-inplace-page/changes/05-acceptance
- [x] F1 契约断言对账：specs/orchestration 每条 MUST/MUST NOT ↔ 一条会失败的断言 —— 验证：grep 断言名与 spec 条款逐条对照记录入 ORCHESTRATION
- [x] F2 全量门禁（当前 104 文件/983 测试通过；导出包使用宿主兼容版本 `0.2.2-rc.3`） —— 验证：npx vitest run && npm run typecheck && npm run build
- [x] F3 真机验收（原型→全书）与故事板逐格 ∧ 当前构建绑定（⚙runtime-evidence） ∧ 独立验证报告（⚙verify f：末轮 frontier 空＋verdict 放行） ∧ 承诺门（⚙claims f：无 pending/无 red、命令与叶一致、变异击杀） —— 验证：Desktop 9222 截图与像素比对记录 ∧ bash $SKILL/scripts/validate.sh runtime-evidence openspec/changes/translation-inplace-page/acceptance/runtime-evidence.tsv ∧ bash $SKILL/scripts/validate.sh verify openspec/changes/translation-inplace-page f ∧ bash $SKILL/scripts/validate.sh claims openspec/changes/translation-inplace-page f
- [ ] F4 归档 —— 验证：openspec archive translation-inplace-page --yes（需用户明示）
