# orchestration Specification

## Purpose
TBD - created by archiving change add-fragment-fork-lineage. Update Purpose after archive.
## Requirements
### Requirement: 症状直译锚先于实现
The change SHALL establish the symptom-direct-translation test as the first acceptance row before implementation begins. It SHALL be red on day one as failing assertions (including the UI legs), not as skipped or `it.todo` placeholders, and turn green only when the full feature works end to end: open a local md document, select a fragment, quote-fork a child session whose first message carries the quote and source, scroll back to that fragment and see the child in the lineage panel with jump, and enter a node from the document-rooted mindmap when the mindmap is active (not in session view).

#### Scenario: 立案时锚已存在且红
- **WHEN** implementation starts after the start gate passes
- **THEN** the symptom-direct-translation test exists and fails (red) with failing assertions (including UI legs), not as `it.todo` or skipped placeholders

#### Scenario: 归档时红转绿且有回滚证据
- **WHEN** the change is complete and archived
- **THEN** the symptom test passes (green), AND run notes record both rollback-must-red and fix-must-green evidence, AND the archive gate answers「本变更全绿归档后用户那句话还会发生吗？→ 不会；证据＝症状测试完整回滚必红、修复必绿两次入 run notes」

### Requirement: 启动门
Implementation SHALL NOT begin until the symptom anchor exists and is red, the D2 subdomain boundaries are frozen, and each leaf task's verify triple (positive anchor, negative anchor, consumer anchor) is frozen on its task line.

#### Scenario: 缺锚不得开工
- **WHEN** a sub-change is dispatched whose leaf tasks lack a frozen verify triple
- **THEN** dispatch is blocked until the anchors are frozen on the task lines

### Requirement: 波次解锁依依赖
Sub-changes SHALL unlock when their dependencies are merged into main, not by wave barriers. Waves are reporting groups only.

#### Scenario: 01-data 入 main 解锁 W2
- **WHEN** 01-data interfaces are merged into main
- **THEN** 02-interaction and 03-visualization become eligible, parallel if their touch-sets are disjoint, otherwise serialized or merged

### Requirement: 契约守护
The change SHALL NOT modify dsh core packages. Shared plugin surfaces (client registration, storageDomain schema, lineage metadata format, lineage snapshot schema) SHALL be single-writer (orchestrator) or dispatched only after a frozen signature-level contract.

#### Scenario: 核心零改动
- **WHEN** the change is complete
- **THEN** the F1 assertion `git diff <baseline>..HEAD -- <dsh core paths>` is empty

#### Scenario: 同文件簇串行
- **WHEN** two leaf tasks touch the same file cluster
- **THEN** they are merged into one dispatch unit or serialized so touch-sets are disjoint

### Requirement: 三级验收
Each leaf task SHALL pass its vitest verify triple (exit 0). Each sub-domain SHALL pass its spec scenarios. The change SHALL pass its DoD including the symptom anchor red-to-green and the F1–F4 closeout tasks.

#### Scenario: 孙任务完成凭据
- **WHEN** a leaf task is reported complete
- **THEN** its positive, negative, and consumer anchor commands are re-run and exit 0

#### Scenario: 消费者锚真实入口
- **WHEN** a leaf produces a public artifact
- **THEN** a real public-entry or production-path call proves the consumer; a green component test alone is insufficient

### Requirement: 完成以复跑凭据为准
All completion SHALL be judged by re-run evidence against the original task-line acceptance surface, not by agent reports. Each wave close SHALL dispatch an independent read-only reviewer to assess deviation against the original (not shrunk) acceptance surface.

#### Scenario: 波后偏差评估
- **WHEN** a wave closes
- **THEN** an independent reviewer compares results against the original task-line acceptance surface and records deviations; rework stays within the wave
