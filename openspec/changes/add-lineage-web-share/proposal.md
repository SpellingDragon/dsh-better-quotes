## Why

核心变更 `add-fragment-fork-lineage` 已归档（01-data / 02-interaction / 03-visualization / 06-pdf 四片完成，367 测试绿，症状直译锚红→绿 + 回滚两次证据见其 `RUN-NOTES.md` F1–F3）。核心把 fragment quote → quote-fork → lineage tree 立在**本地 md/文本 + 会话转录 + PDF**，且整棵树只活在源机器。

用户裁定把核心未实施的两片拆为独立 follow-up，本变更承载：

- **04-web（网页）**：把 reading view + fragment anchoring 抽象为 ContentSource 策略，本地文件源行为保持重构，URL acquisition 入口 concrete，web 抓取适配器落地。**URL 路线已裁定 = browser-bridge**（browser-use CDP attach 保登录，experimental，需 Chrome `--remote-debugging-port` + dedicated profile）。
- **05-sharing（分享）**：把整棵 lineage forest 打包为**只读 share package**（snapshot YAML + 逐会话 canonical JSONL + 源文档 + 内容寻址媒体池），并提供**插件面板 viewer**。**分享语义已裁定 = view-only**（对方只能看，不能续跑 / resume；形态 A 插件 viewer，非 standalone-HTML）。

两片纯插件侧、零 dsh 核心改动，只消费核心冻结契约（D6/D7/D12/D14/D15）与 dsh 表面。术语严格用根 `GLOSSARY.md`（quote-fork / fragment quote / anchor / stale / reading view / lineage tree / lineage registry / lineage snapshot / lineage bridge / share package）。真相模型不变（`docs/adr/0001-lineage-truth-in-session-messages.md`）：share package 与 web 快照同为派生物，非真相、非 dsh session projection。

## What Changes

- **spec 下沉二级子变更**：领域能力全部下沉到 `changes/04-web/` 与 `changes/05-sharing/`（各自携带 `specs/<capability>/spec.md` 四件套，自核心变更原样移入）；一级 `specs/` 仅留 `orchestration` 编排契约。
- **04-web**：ContentSource 策略抽象 + LocalFileContentSource 行为保持重构 + URL acquisition 入口（地址判别 / `openContent` 统一分发 / `betterQuotes.openUrl` 命令 / URL 规范化，concrete）+ WebContentSource 骨架 + web fragment anchoring（TextQuoteSelector over 渲染投影 + 引用时快照）+ `source.kind='web'` D12 扩展。**URL 抓取适配器走 browser-bridge**（核心变更归档前 route TBD，本变更 D3 裁定）。
- **05-sharing**：lineage-share-export（Host 流式 ZIP + 冻结路由 + 确认弹窗，复用 session-log-export 公共 helpers，导出只读 / 缺失可见 / 同源确定）+ lineage-share-viewer（**插件面板 view-only viewer**，复用 03 `tidy-tree` / `forest-view` 纯映射，只读转录 / 文档视图，无 resume / 无本地会话身份 / 无 registry 写）。
- **并存非 BREAKING**：核心四片与现有 message quote / 转发行为不动；本变更纯新增 + 行为保持重构。
- **纯插件侧，零 dsh 核心改动**；floor 保 `0.2.1-rc.3`，不抬版本。

二级子变更（详见 design.md D2 子域表）：

- `changes/04-web/`（网页）：content-source-abstraction · web-fragment-anchoring。URL 入口 concrete；browser-bridge 适配器 + web 快照 write-channel 随 D3 裁定落地（desktop remote-inject 根因修复仍为前置）。
- `changes/05-sharing/`（分享）：lineage-share-export · lineage-share-viewer。view-only 插件 viewer（D4 裁定形态 A）；分享直译锚（roundtrip）由 05 拥有。

## Capabilities

### New Capabilities

- `orchestration`: 顶层编排契约——分享直译锚先于实现、URL browser-bridge 路线裁定、分享只读硬保证、Web/Share 子域下沉与共享面单写。领域能力全部下沉到二级子变更（`04-web` / `05-sharing`），各自携带 `specs/<capability>/spec.md`；一级 `specs/` 仅留本编排能力。核心变更已归档的 `orchestration` 通用契约（启动门 / 波次解锁 / 契约守护 / 三级验收 / 复跑凭据）由本变更继承。

### Modified Capabilities

无。核心四片能力不改；`source.kind='web'` 是对核心 `fragment-anchoring` / `fork-lineage`（D12）契约的**扩展**（非本变更自有能力），须编排者裁定后单写回 `src/lineage/*`（核心已归档/shipped，见 design D5）。03 `MindmapPanel` header 增「分享」按钮为 05-sharing 声明的 diff（编排者集成）。

## Impact

- **仓库**：dsh-better-quotes（社区插件）。04-web 新增 Client `src/client/content-source/*` / `src/client/web/*` 并重构 02 `src/client/reading/*` / `interaction.ts`；05-sharing 新增 Host + 共享 `src/share/*` 与 Client `src/client/share/*`。共享面（`src/index.ts` / `src/client/index.ts` / `locales.ts` / `styles.ts` / `package.json` / `script/build.mjs` / `src/lineage/types.ts`·`metadata.ts`·`registry.ts` / 03 `MindmapPanel.tsx`）编排者单写，两片只声明 diff。
- **dsh 集成面（只消费，不改核心）**：04-web browser-bridge 走 browser-use experimental providers（chrome-devtools-mcp / playwright-mcp / stagehand，CDP attach 保登录，需 `--remote-debugging-port` + dedicated profile 重启 Chrome，选区/锚经 raw `browser_evaluate` JS，无 stability promise）；本地源沿用 `remote.workspaceFiles.read`。05-sharing 走 `connection.fetch.register`（session-log-export 同款先例）+ `ctx.fs` + session-log-export 公共 helpers + `ctx.slots` / `layout.selectPanel` / MarkdownText。
- **依赖（编排者单写 package.json）**：04-web browser-bridge 需 browser-use experimental 包；05-sharing 需 `fflate` + `@deepseek-ai/dsh-session-log-export` + `dsh-session-persistence` + `dsh-client-connection`（Host inject += connection / sessionPersistence）。`yaml` 已在。不抬 engines。
- **远程前置（未决）**：desktop 客户端 `ctx.remote` "without inject" 根因修复（核心真机试用发现，归编排者/dsh 侧）——04-web browser-bridge 适配器 runtime 腿依赖此修复；入口架构 / 地址判别 / URL 规范化 / web 锚点语义为纯 client 逻辑可先行。
- **测试与规范**：vitest，每 leaf 三锚（正锚 + 负锚硬门 + 消费者锚）；分享直译锚（roundtrip）第一天 failing 断言、红转绿 + 回滚两次证据入 run notes；遵循插件现有 vitest/esbuild/README/CHANGELOG 约定 + dsh 集成契约（slots 纪律、locale-owned copy、model-visible ⟺ logged、registrations are effects）。