# 任务（一级：只编排）

只编排：本文件不写实现，实现下沉各域 tasks。启动门：01 的共享位置与验收夹具骨架先合，02/03/04 按波次解锁。波次=汇报分组，解锁=依赖合入 main。

```mermaid
graph TD
  W1[01 shared-location + 05 harness] --> W2[03 language-layer-render]
  W1 --> W3[02 unified-header]
  W2 --> W4[04 identity-status]
  W3 --> W4
  W4 --> W5[真机 S1-S10 / L1-L5 + 清理]
```

- [x] changes/01-shared-location —— 验证：validate.sh sub changes/01-shared-location
- [x] changes/02-unified-header —— 验证：validate.sh sub changes/02-unified-header
- [x] changes/03-language-layer-render —— 验证：validate.sh sub changes/03-language-layer-render
- [x] changes/04-identity-status —— 验证：validate.sh sub changes/04-identity-status
- [x] changes/05-acceptance-harness —— 验证：validate.sh sub changes/05-acceptance-harness
- [x] F1 契约 diff 对照 —— 验证：openspec diff 的 specs 与 acceptance/interaction-checklist.md 逐条对照
- [x] F2 全量门禁 —— 验证：npx vitest run && npm run typecheck && npm run build
- [x] F3 冻结验收 —— 验证：Desktop 9222 按 S1–S10、L1–L5 逐步截图；故事板同基线
- [ ] F4 归档 —— 验证：openspec archive translation-language-layer --yes，run-id 逐字符核对
