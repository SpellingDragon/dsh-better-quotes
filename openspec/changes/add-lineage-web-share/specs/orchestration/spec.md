## ADDED Requirements

### Requirement: 分享直译锚先于实现
The change SHALL establish the share-roundtrip symptom-direct-translation test (owned by 05-sharing, `tests/share-roundtrip.spec.ts`) as the change-level acceptance anchor before implementation begins. It SHALL be red on day one as failing assertions (not skipped or `it.todo`), driving the real Host export → ZIP bytes → real parse-package → forest/transcript/document view models, and turn green only when the read-only share roundtrip works end to end. 04-web SHALL NOT add a new orchestration-level symptom leg (the core symptom anchor is already fulfilled); any web end-to-end leg is orchestrator-single-written after the browser-bridge adapter lands.

#### Scenario: 立案时分享锚已存在且红
- **WHEN** implementation starts after the start gate passes
- **THEN** the share-roundtrip test exists and fails (red) with failing assertions driving the real export and parse-package production path, not as `it.todo` or skipped placeholders

#### Scenario: 归档时红转绿且有回滚证据
- **WHEN** the change is complete and archived
- **THEN** the share-roundtrip test passes (green), AND run notes record both rollback-must-red and fix-must-green evidence, AND the archive gate answers「本变更全绿归档后用户那句话还会发生吗？→ 不会；证据＝分享 roundtrip 完整回滚必红、修复必绿两次入 run notes」

### Requirement: URL 路线裁定为 browser-bridge
The web content source SHALL use the browser-bridge route (browser-use CDP attach, preserving login and JS-rendered content) as ruled by the user, superseding the route-TBD framing in the moved 04-web draft. The public-fetch route SHALL NOT be implemented. The browser-bridge adapter is experimental (no stability promise) and SHALL require Chrome `--remote-debugging-port` plus a dedicated profile; its runtime leg depends on the desktop remote-inject root-cause fix. Until the adapter is registered, opening a URL SHALL fail loud with a locale-owned message and SHALL NOT fall back to local file read or render an empty document.

#### Scenario: 选定 browser-bridge 而非 public-fetch
- **WHEN** the web fetch adapter is implemented
- **THEN** it attaches through browser-use CDP (browser-bridge), and no public-fetch (`ctx.web.fetch`) adapter is shipped

#### Scenario: 适配器未注册时 URL 打开 fail loud
- **WHEN** a URL is opened before the browser-bridge adapter is registered
- **THEN** the entry fails loud with a locale-owned failure message, without falling back to local file read and without rendering an empty document

### Requirement: 分享只读硬保证
The share package SHALL be view-only: the recipient can view the lineage tree, discussion transcripts, and document content but SHALL NOT resume or continue any session. The viewer SHALL be client-only and SHALL NOT inject Host session services (sessions / agents / sessionQuery / uiWorkspace), SHALL NOT call `sessions.create` / `agents.create` / `openSession` / `sessions.using`, SHALL NOT write the registry (`recordFork` / `tombstone` / `rebuild`), and SHALL NOT offer a resume or analysis entry. Source-machine session ids SHALL be opaque labels only; no cross-machine session identity SHALL be minted. The viewer form SHALL be the plugin panel (form A), not standalone-HTML.

#### Scenario: 浏览分享包不写 registry 不进本地会话
- **WHEN** a recipient browses a shared package in the plugin viewer
- **THEN** no registry write occurs and no local session is entered or created, and the read-only banner shows with no resume affordance

#### Scenario: 无本地会话服务仍渲染
- **WHEN** the viewer renders without Host session services mounted
- **THEN** it still renders the forest, transcript, and document views from the package alone

### Requirement: Web/Share 子域下沉与共享面单写
Domain capabilities SHALL sink to the second-level sub-changes `changes/04-web/` and `changes/05-sharing/`, each carrying its own `specs/<capability>/spec.md`; the top-level `specs/` SHALL hold only the `orchestration` capability. Shared plugin surfaces (`src/index.ts`, `src/client/index.ts`, `locales.ts`, `styles.ts`, `package.json`, `script/build.mjs`, `src/lineage/types.ts`·`metadata.ts`·`registry.ts`, 03 `MindmapPanel.tsx`) SHALL be single-writer (orchestrator); the sub-changes only declare required diffs. The `source.kind='web'` extension to the frozen core D12 contract SHALL be ruled and single-written by the orchestrator (core 01-data is archived/shipped), not unilaterally rewritten by 04-web. The change SHALL NOT modify dsh core packages.

#### Scenario: 一级 specs 仅编排
- **WHEN** the change artifacts are inspected
- **THEN** the top-level `specs/` contains only `orchestration`, and each domain capability spec lives under its sub-change `changes/<NN-domain>/specs/<capability>/spec.md`

#### Scenario: D12 web 扩展由编排者单写
- **WHEN** 04-web needs the `source.kind='web'` structural extension to the frozen D12 contract
- **THEN** it declares the required diff only, and the orchestrator rules and single-writes the extension into `src/lineage/*` and the GLOSSARY Document entry

#### Scenario: 核心零改动
- **WHEN** the change is complete
- **THEN** the F1 assertion `git diff <baseline>..HEAD -- <dsh core paths>` is empty