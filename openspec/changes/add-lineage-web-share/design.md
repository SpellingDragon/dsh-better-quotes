## Context

核心变更 `add-fragment-fork-lineage` 已归档入 main：01-data（lineage registry / snapshot / bridge / quote-fork / analysis Host 链）、02-interaction（reading view / 选区 / lineage panel / D16 文档常驻升级 / D17 自由文件访问）、03-visualization（mindmap `tidy-tree` / `forest-view` 纯映射 + 「开启分析」按钮）、06-pdf（magic bytes 检测 + pdfjs 抽文本 + 截图兜底）四片完成，367 测试绿，F1–F3 凭据见核心 `RUN-NOTES.md`。

本变更为核心未实施两片的 follow-up，承载 04-web（网页）与 05-sharing（分享）。两片四件套自核心 `changes/` 原样移入本变更 `changes/`，内容不改；核心归档前留待裁定的两项（04-web URL route TBD、05-sharing viewer 形态 A/B 待仲裁）由本变更 D3 / D4 裁定。

继承的冻结契约（核心 design，只消费不改写）：D6 quote-fork 机制（`sessions.create` 空会话 + 首条消息，非 native fork）、D7 锚点模型（TextQuoteSelector over 渲染投影，contentHash over 源码文本，两基准不混用）、D12 lineage metadata / registry / snapshot 结构、D14 Host→client 文件桥、D15 定稿常量与归属。术语见根 `GLOSSARY.md`；真相模型见 `docs/adr/0001-lineage-truth-in-session-messages.md`。

## Goals / Non-Goals

**Goals:**
- 04-web：ContentSource 策略抽象 + 本地文件源行为保持重构 + URL acquisition 入口（concrete）+ web fragment anchoring + browser-bridge 抓取适配器 + `source.kind='web'` D12 扩展。
- 05-sharing：只读 share package 导出（Host 流式 ZIP + 冻结路由）+ 插件面板 view-only viewer（复用 03 纯映射）+ 分享直译锚红转绿。

**Non-Goals:**
- 不改 dsh 核心包；不抬 floor（保 `0.2.1-rc.3`）。
- 不做 public-fetch web 路线（D3 裁定 browser-bridge，public-fetch 为被否替代）。
- 不做 resumable import / 跨机器会话身份（D4 裁定 view-only）；不做 standalone-HTML viewer（形态 B 被否）。
- 不做 DAG / 多父；不改核心 quote-fork / 锚点 / 真相模型语义。
- 04-web 不新增编排级症状腿（核心症状锚已兑现）；web 端到端症状腿若扩由编排者单写（B5）。

## Decisions

### D1 真相模型不变（继承核心 ADR-0001 / D12）
lineage 真相 = quote-fork 子会话首条消息的 lineage metadata（logged、model-visible）＋ lineage registry（storageDomain 索引，可重建）。web 快照与 share package 同为**派生物**，非真相、非 dsh session projection，不回写任何上游。
_被否_：web 快照 / share package 作真相（sidecar，文件丢 = 树丢）；share package 回写 registry（派生物污染真相）。

### D2 子域表（二级子变更）

| # | 子域 | spec 能力 | 一句话边界 | 外部依赖 |
|---|------|----------|-----------|---------|
| 04-web | 网页 | content-source-abstraction · web-fragment-anchoring | ContentSource 策略（本地文件先行，行为保持）+ URL acquisition 入口 concrete + web 锚点/快照语义 + browser-bridge 抓取适配器（D3）+ `source.kind='web'` D12 扩展 | 核心 01/02 接口 · browser-use experimental（CDP attach）· remote.workspaceFiles.read · desktop remote-inject 修复（前置） |
| 05-sharing | 分享 | lineage-share-export · lineage-share-viewer | 只读 share package（snapshot YAML + 逐会话 canonical JSONL + 源文档 + 媒体池）+ 插件面板 view-only viewer（D4，复用 03 纯映射）；对方只能看不能续聊 | 核心 01 registry/snapshot/纯函数 · 03 tidy-tree/forest-view · session-log-export helpers · connection.fetch · fs · fflate |

spec 下沉二级：一级 `specs/` 仅 `orchestration`；各域 `changes/<NN-domain>/specs/<capability>/spec.md`（四件套自核心原样移入）。

### D3 URL 路线裁定 = browser-bridge（用户裁定，取代 04-web route TBD）

04-web 起草时 route 未锁死（public-fetch vs browser-bridge 均候选，concrete 适配器 DEFERRED）。**用户裁定走 browser-bridge**：

- **消费面**：browser-use experimental providers（chrome-devtools-mcp / playwright-mcp / stagehand），CDP attach 用户 Chrome **保登录**，能 quote 登录页 / JS-rendered 动态内容、保真 DOM；选区 / 锚经 raw `browser_evaluate` JS。
- **代价（experimental 约束）**：无 stability promise；需 Chrome `--remote-debugging-port` + **dedicated profile** 重启；browser-use 为 experimental 包，编排者单写 `package.json` devDeps/inject 行。
- **落地映射**：04-web tasks 4.10（browser-bridge 适配器）为选定路径；4.9（public-fetch）为被否替代，不实施；4.11（web 快照 write-channel + HTML 投影渲染 + 端到端症状腿）随 4.10 落地。
- **仍存前置（未由本裁定解除）**：desktop 客户端 `ctx.remote` "without inject" 根因修复（核心真机试用发现，归编排者/dsh 侧）——browser-bridge 适配器 runtime 腿依赖此修复；入口架构 / 地址判别 / URL 规范化 / web 锚点语义为纯 client 逻辑可先行（4.1–4.8）。
- **入口 shipped 态**：browser-bridge 适配器未注册前，URL 打开 MUST fail loud（locale-owned 失败提示，不回退本地文件读、不渲染空）；适配器落地后同一 `openContent` 入口直接可用，不改入口代码。

_被否_：public-fetch（`ctx.web.fetch`，closed union `html|text`，no credentials/JS）——不能 quote 登录页 / JS-rendered 内容，html 经 turndown 丢部分结构；用户裁定要保登录/动态内容，故取 browser-bridge。
_不钩 ui-sidebar-browser_：opaque iframe/webview 无插件内容访问（核心 04-web 实测 rc.3），web quote 走插件自有 center main panel（full DOM）+ browser-bridge。

### D4 分享语义裁定 = view-only 插件 viewer（用户裁定，取代 05-sharing 形态待仲裁）

05-sharing 起草时 viewer 形态 A（插件 viewer）/ B（standalone-HTML）待用户仲裁。**用户裁定 = view-only，形态 A 插件面板 viewer**：

- **只读硬保证**：收件人可看 lineage tree + 讨论转录 + 文档内容，**不能续跑 / resume**。viewer client-only，不注入 Host 会话服务（sessions / agents / sessionQuery / uiWorkspace），不调 `sessions.create` / `agents.create` / `openSession` / `sessions.using`，不写 registry（`recordFork` / `tombstone` / `rebuild`），不提供 resume / 「开启分析」入口。源机器会话 id 仅作不透明标签展示，不造跨机器身份。
- **形态 A（选定）**：插件 root 作用域 main panel（key `better-quotes-share`）+ 左栏启动器，浏览器内解压（fflate）→ 校验 manifest/snapshot/条目交叉一致 → 复用 03 `tidy-tree` / `forest-view` 纯映射渲染 lineage tree → 只读转录 / 文档视图。收件人需装 dsh + 本插件。理由：复用 mindmap 布局引擎 / MarkdownText / 01 纯函数锚点，零第二套渲染代码，与核心同一注册面 / locale / styles 纪律。
- **落地映射**：05-sharing tasks 5.7 / 5.8（viewer 承载面）由本裁定解锁开工；导出端（5.2–5.4 / 5.9）与解包/投影纯函数（5.5 / 5.6）不受承载面影响。
- **现实约束佐证**：dsh 无会话 import API，resume 依赖本地持久化，header `cwd` / `agentPreset` 为源机器值，导入会话 model-reads 被 cwd 匹配拦截（核心编排者核实 @ rc.3）——view-only 是用户裁定亦是 dsh 现实必然。

_被否_：形态 B standalone-HTML viewer（收件人零安装，但第二套树/转录/文档渲染代码 + 导出端内联渲染器，维护面翻倍，违结构不自证）；resumable import（无 import API + cwd 拦截，强行导入 = 造跨机器身份假象且续跑必坏）。

### D5 合并规则 / 共享面单写 / D12 扩展治理
- 二级子变更按依赖顺序合入 main；解锁 = 依赖入 main，非波次栅栏。04-web 与 05-sharing 触碰集不相交，独立可并行。
- **共享面编排者单写**：`src/index.ts`（Host 接线）/ `src/client/index.ts`（注册）/ `locales.ts` / `styles.ts` / `package.json`（deps/inject）/ `script/build.mjs`（external）/ `src/lineage/types.ts`·`metadata.ts`·`registry.ts`（D12 冻结契约）/ 03 `MindmapPanel.tsx`（分享按钮 diff）。两片只声明所需 diff，不独占改写。
- **D12 web 扩展治理**：`source.kind='web'`（`{kind:'web',url,contentHash,snapshotRef}`）+ `rootDocumentId`=规范化 URL 是对核心冻结 D12 契约的**结构扩展**。核心 01-data 已归档/shipped，扩展由**本变更编排者裁定并单写**回 `src/lineage/*`（判别守卫 / `parseLineageMetadata` / `buildParentChain` / registry 根枚举）+ `GLOSSARY.md`「Document」条目扩展含 web 文档根；04-web 只声明 diff（tasks 4.6），不独占改写。机制复用 D6/D12 不变。
- 契约零改动：dsh 核心不动（F1 断言 `git diff` 为空）。

### D6 三级验收 / 症状锚
- **孙任务级**：每 leaf vitest 三锚 exit 0（正锚点名 `-t` 逐字符一致 + 负锚具名错误路径硬门 + 消费者锚真实公共入口调用，组件绿 ≠ 消费者成立）。
- **子域级**：该域 `specs/<capability>/spec.md` scenarios 全绿 + spec↔测试映射全覆盖。
- **变更级 DoD**：**分享直译锚（roundtrip，05 拥有 `tests/share-roundtrip.spec.ts`）红转绿**（第一天 failing 断言，完整回滚必红、修复必绿，两次证据入 run notes）+ F1–F4 收尾。04-web 不新增编排级症状腿（核心症状锚已兑现）；web 端到端症状腿若扩由编排者单写（B5），随 browser-bridge 适配器落地。归档前必答（B8）：「本变更全绿归档后用户那句话还会发生吗？→ 不会；证据＝分享 roundtrip 完整回滚必红、修复必绿两次入 run notes」。

### D7 波次 / 依赖
- 核心四片已入 main（归档），本变更两片前置 = 核心接口 shipped + 各自裁定完成（D3 / D4 已裁定）。
- 04-web 与 05-sharing 独立可并行（触碰集不相交）。04-web browser-bridge 适配器 runtime 腿另需 desktop remote-inject 修复（D3）；05-sharing viewer 承载面（5.7/5.8）由 D4 解锁。
- 共享面按 D5 编排者单写或冻结签名后派发。

## Risks / Trade-offs

- [browser-use experimental 无 stability promise + Chrome 重启摩擦] → D3 裁定接受代价（保登录/动态内容）；dedicated profile + `--remote-debugging-port` 前置明示；入口 fail-loud 直至适配器落地。
- [desktop remote-inject 根因未修] → 04-web 纯 client 入口逻辑先行（4.1–4.8），适配器 runtime 腿 DEFERRED 双前置（route 已裁定 + remote-inject 修复）；修复归编排者/dsh 侧。
- [D12 web 扩展须裁定回写] → D5 编排者单写，04-web 只声明 diff（4.6），未裁定前不独占改写冻结契约。
- [ContentSource 单使用方抽象风险] → 第二使用方 web 由用户裁定真实存在（D3 已定路线）；接口最小，本地重构行为零 diff；若最终不做 web 按 §五.1 回卷抽象。
- [分享只读越界（误调 openSession/registry 写）] → D4 不注入 Host 会话面 + 负锚硬门 + roundtrip 只读负锚钉住。
- [client bundle 体积（fflate + yaml + browser-use）] → 编排者按既有体积策略定 external/内联；列为体积待办。
- [大包 / zip bomb / 隐私（forest 全量）] → viewer 解压前检尺寸 + 解压后上限 + 路径逃逸拒绝；导出确认弹窗列计数/范围，用户手势确认后下载。
- [03 forest-view 签名分叉] → 03 已 shipped，以 `LineageDocumentTree[]` 输入为消费契约；分叉上报编排者裁定，不静默自建第二套映射。

## Migration Plan

纯新增并存：核心四片与旧 message quote / 转发不动。回滚 = 移除本变更注册（ContentSource / open-URL 命令 / registerShare / Host 分享路由），核心行为与基线零 diff；web 快照 / share package 为新增派生工件，回滚不影响既有会话数据。分享直译锚（roundtrip）完整回滚必红、修复必绿（两次证据入 run notes）。

## Open Questions

- desktop remote-inject 根因修复时机（归编排者/dsh 侧，04-web 适配器 runtime 腿前置）。
- web 快照 write-channel 具体载体（session/event 携快照 vs Host 命令，04-web 决策 8，随 browser-bridge 适配器落地细化）。
- 04-web 是否扩端到端 web 症状腿（编排者 B5 单写裁定，随适配器落地）。