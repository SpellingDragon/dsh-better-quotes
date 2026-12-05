# harden-lineage-e2e 编排文档

## 一、结论

抵达 DoD 的唯一路径是“生产注册入口三锚绿 → 真机嵌套/回父与入口矩阵绿 → 独立审者 frontier 空”。当前最大风险是组件和 helper 已有实现但真实会话注册链仍未被证明，且 02 的共享装配面必须由编排者保持单一写入。

## 二、编排四问

### 2.1 次序

| 叶 | 前置 | 状态 | 触碰集 | 派发单 |
|----|------|------|--------|--------|
| 1.1 桥响应式与 watch | 症状已复现 | 已落地待独立复核 | interaction.ts、lineage-bridge、测试壳 | 编排者 |
| 1.2 DOM commit 后测量 | 症状已复现 | 已落地待独立复核 | ReadingView、reading-lineage spec | 编排者 |
| 2.1 会话浮层 | 共享 slot 已声明 | ready | SessionSelection.tsx + 新组件 spec | A |
| 2.2 父链纯模块 | 桥读接口已存在 | ready | session-lineage.ts + 新纯 spec | B |
| 2.3 注册入口测试 | 共享 fixture/locale/装配已就绪 | ready | 新 session-fork-registration spec | C |
| 2.4 真机嵌套/回父 | 2.1–2.3 集成绿 | 已绿 | 仅 /tmp 脚本与证据 | 编排者 |
| 2.5 重复选段 occurrence | r1 审出 | ready | session-selection.ts + 两测试文件 | G |
| 1.3 最后页 abort | r1 审出 | ready | lineage-bridge.ts + 其 spec | H |
| 2.6 在途草稿隔离 | r1 审出 | ready | 两个组件 + 各自测试 | I |
| 1.4/1.5/2.7 共享交互簇 | r1 审出 | ready；ReadingView 等 I 释放 | interaction.ts + 注册测试 + ReadingView | 编排者 |
| 3.1–3.5 入口矩阵 | 对应实现已存在 | 部分已有证据 | 3080 端口与浏览器 | 编排者 |
| 3.6 分析会话 cwd | 真机 `_no-cwd` 已复现 | 真机重开已绿 | analysis.ts + analysis.spec.ts | D |
| 3.7 分析模型路由 | 真机 has no provider/model 已复现 | 真机 MISSING_CREDENTIAL 已绿 | analysis.ts + analysis.spec.ts | E |
| 3.8 分析文件消息呈现 | 真机 Unknown content block 已复现 | ready | analysis.ts + analysis.spec.ts | F |

并发准入=A/B/C 改写文件互不相交，且均禁止全仓写与 git 操作；3080 与真机浏览器不授予任何代理。关键路径=02 集成→2.4 真机→独立放行。本轮不做附件 ContentSource、URL fetch 或图片区域锚。

### 2.2 授权

- A 只写 `src/client/selection/SessionSelection.tsx`、`tests/session-selection-overlay.client.spec.tsx`；可审查相关依赖，不改其他文件。
- B 只写 `src/client/selection/session-lineage.ts`、`tests/session-lineage.spec.ts`；生产接入由编排者完成。
- C 只写 `tests/session-fork-registration.client.spec.tsx`；若测试壳缺能力，只回报所需共享 diff，不直接修改。
- D 只写 `src/lineage/analysis.ts`、`tests/lineage/analysis.spec.ts`；使用 CreateAgentOptions.meta.cwd，不改 dsh 核心。
- E 在 D 完成后只写同两文件；使用 invocation.agent.model.current() 与 CreateAgentOptions.agentOptions，不改 dsh 核心。
- F 在 E 完成后只写 `src/lineage/analysis.ts`、`tests/lineage/analysis.spec.ts`；把用户触发的快照消息改为 user source，不改 dsh 核心。
- r1 G 只写 `selection/session-selection.ts`、`tests/selection-session.client.spec.ts`、`tests/session-fork-registration.client.spec.tsx`；H 只写 `lineage-bridge.ts` 与其 spec；I 只写 `SessionSelection.tsx`、`ReadingView.tsx` 及两者组件测试。共享 interaction.ts 由编排者处理。
- 编排者独占 `interaction.ts`、locale、styles、`interaction-fixture.client.ts`、一级/二级账目。所有代理禁 commit/checkout、禁安装依赖、过程件只落 `/tmp`。

### 2.3 凭据

每单五查=勾选真实性、白名单产物、数字溯源、遗漏检测、生产消费者。A/B/C 必须逐条运行 tasks 冻结的正锚和负锚，输出实际 passed 数；C 的生产消费者证据必须来自 `registerInteraction` 注册的 `conversation.input.overlay`，不是直接 new component 或 helper。编排者亲验真机行数、边注数、来源钉、分析附件名与字节数。

### 2.4 释放

| 锁/资源 | 占用者 | 释放条件 | 等待表 |
|---------|--------|----------|--------|
| interaction.ts 与测试壳 | 编排者 | 02 共享面接线完成 | 立即派 C 的注册验证 |
| 3080/浏览器 | 编排者 | 每场景截图与日志已保存 | 嵌套→回父→右侧血缘→剩余入口 |
| A/B 新模块 | 各代理 | 正/负锚 exit 0 | 编排者集成后立即解 2.3/2.4 |

## 三、明细

- A=叶 2.1；B=叶 2.2；C=叶 2.3；D=叶 3.6。拆单收益：组件行为、纯父链算法、生产消费者证据可并行，且 C 能独立拦截“组件绿但未接线”；D 与前三单文件/构建面不相交。
- 同文件或同 spec 场景才合单；本批无跨域合单。预算仅限本地 CPU 测试，无付费 API 调用；模型无凭据时记录 MISSING_CREDENTIAL，不发起真实计费请求。
- 真机脚本只在 `/tmp`，不入库。工作区证据不冒充提交树证据。

## 四、台账

- W0：真机已证桥文件 5 边而阅读页 0 行，滚动后 5 行；会话 `session-selection.ts` 生产引用为 0。根因分别为 render 测旧 DOM/无自动刷新与生产消费者缺失。
- 01：43 项聚焦测试与双端 typecheck 绿；真机新建 fork后来源钉、7 行、2 边注、讨论、跳转和来源返回绿。待独立复核。
- 03：PDF 733 文本页与文本 fork 绿；拖放 7 行绿；脑图 8 节点、节点导航和分析派发绿；分析日志含 `lineage-analyze-snapshot.yaml` 5064 bytes。Desktop 与附件入口尚待本变更复核。
- 03 真机回写：分析会话落 `_no-cwd`，原工作区打开报 session/not-found；3.6 增列并派 D。修复后真实会话 `lineage-analyze-b25518e7…` 记录默认工作区 cwd 并可重开，快照 11776 bytes。
- 03 真机回写：新分析会话未继承模型路由，报 has no provider/model；3.7 增列并派 E。最终 `lineage-analyze-f71f445c…` 同 cwd、正式 user/message 文件块、MISSING_CREDENTIAL 均获证据。
- 03 真机回写：自定义 lineage-analysis source 被 Chat 当注入，展开显示 Unknown content block；3.8 增列并派 F 改 user source。
- 规划审 r0：生产父链已切换到独立模块，C 白名单 `.tsx` 已纠正，原生桥空路径已并入负锚；Desktop 实机与真实 Turn-tail 仍未获证据，不提前勾选。
- 症状反证：禁用 DOM commit 后重测，指定回归 1 failed；恢复后 1 passed。禁用文件 change 通知，空桥后来源钉回归 1 failed；恢复后 1 passed。嵌套/分析叶另有代理变异红绿记录。
- 02：A/B/C 聚焦与集成共 48 项绿。真机 parent `session-27a65674…`→nested `session-aec0bd9e…`，桥 from/to、messageId/seq anchor、root→parent 父链、同 cwd 与 Lineage 回父均一致；期间发现 Lineage 无 guide 入口，已补并加注册回归。
- 独立审 r1：7 项全部成立并重开对应域——来源定位无导航(2.7)、同消息 indexOf 串锚(2.5)、下游重复引文串位(2.7)、在途旧请求覆盖新草稿(2.6)、render 重建/无 target 不清理(1.4)、Lineage viewport 取锚点并集(1.5)、最后页 abort 漏检(1.3)。G/H/I 与共享交互簇已入队列，未放行。
- r1 修复：G/H/I 与共享组件复跑 49 项绿；重复选段按真实 Range 映射且不能对齐时拒绝，最后页 abort 已红绿反证，在途 A/B 草稿按 token 隔离；边注按 quote+实测位置分组，重复出现不再合并。
- r1 共享测试叶 J：interaction-registration 新增 6 frozen 场景，整文件 43 项连跑 10 次绿；桥 reconcile 移出 render、无 target 清理、真实 scrollport 视口、来源先导航后定位、重复引文按位置全部覆盖。acquisition-probe/attachment 断言改按目标路径过滤（不再把桥读算进文档读）。
- r1 全量：`npm test` 80 文件 492 项绿、`npm run typecheck` 双端绿、`npm run build` 绿；真机最终包 rowsBeforeScroll=13（原症状消除）、重复段落两边注 61/201px、Show position 导航绿。
- r2：模型切换后重派全新只读审者（上一轮因模型服务错误中断），待结论。
- 全流程复测（最终包）：无滚动 13 行、拖放 14 行、嵌套 parent→child→回父、脑图节点导航+分析（仅 MISSING_CREDENTIAL）、附件 YAML 卡片+Turn-tail 按钮、PDF 733 文本页+文本锚 fork，均无 console error。
- 复测发现并修复回归：G 的“有损投影+多次出现即 fail closed”使 quote-fork 子会话首条消息（envelope 重复引用文本）选段不出浮层，嵌套入口断。改为出现序号映射（投影第 k 次→源第 k 次），既恢复嵌套又使 reformatted 重复锚到读者所选出现；全量 493 项绿。
- r2 审者报 3 处仍成立缺陷，全部修复并补回归：①跨面共享 inFlight 吞确认→文档/会话各独立标志（回归断言两次 create）；②beginLoad 不清旧草稿→重置 selection/question/focusedFragment/breadcrumb + ReadingView 镜像随投影失效（store 回归）；③contentHash 误用投影→QuoteForkRequest 携带 sourceText，哈希源字节（markdown 回归 + 真机 envelope contentHash=源文件 SHA256 3d82630c…）。全量 496 项绿、typecheck/build 绿；真机嵌套与 markdown fork 复测无错误。
- r3 审者报 3 处，全部修复并补回归：①状态文案在测量根内可被选区引用→移出 body + confirm 守卫 load ready（回归：失败文案不可选）；②相对路径身份不一致→absolutePath 透传链(load-document/load-content/content-source/loadReading/ReadingView)，提交用解析绝对路径（回归：相对路径键控绝对身份；夹具 read 报 absolutePath）；③切语言 t 换引用 abort 在途加载致卡死→tRef + deps 去 t（回归：locale 变更不中断加载）。全量 499 项绿、typecheck 绿；真机嵌套/重复段落/markdown fork 复测无错误。r4 终审待结论。
- r4 审者报 2 处，修复并补回归：①已落定失败提示未随改选清除→observeSelection !sameFragment 与投影失效处 setFailure(undefined)（回归：失败后改选无 alert）；②normalizeDocumentPath 把 Windows 盘符折成 /C:\…→保留盘符 C:/ 与 UNC //（回归：盘符/UNC 规范化）。全量 501 项绿、typecheck 绿。
- Desktop 原生对话框(3.4)实测：dev profile 已装 0.6.1，host bridge __DSH_HOST_PATHS__.pathFor 存在；但 Playwright 合成 File 经 webUtils.getPathForFile 返回空串（只认真实原生对话框选出的文件），且插件快捷键 key 事件经自动化不进 Electron handler。结论：picker→pathFor→openDocument 插件链已单测覆盖，真实 OS 文件→路径最后一环需用户在 Desktop 手动点选一次（自动化不可替代）。r5 终审待结论。
- r5 审者报 2 处，修复并补回归：①busy 守卫静默 return 被当成功→改 throw t('selection.busy')，调用方 .catch 保留草稿（回归：在途二次确认一创建一拒绝）；②locate 守卫用原始 absolutePath 对比规范化 id→改比 String(address.rootDocumentId)===request.path（Windows 拼写差异不再漏定位）。全量 501 项绿、typecheck 绿。r6 定向复核 r5 两面待结论。
- 用户 UX 反馈修复：阅读视图空路径点“打开”无反应→空 Open 提交改触发原生选择器，并新增“浏览文件”按钮（文件夹图标，内联 SVG 避免波及最小 primitives mock）；pickDocument 经 inject face 接到 open-any-file picker。web 与 Desktop 真机均验证按钮弹出文件选择器（filechooser fired）。502 项绿。
- PDF 阅读器重做（参考 poco-ai/Agentero 的渲染/解析分离）：真实页面栅格化成白色页卡片+folio 徽章+暖中性背景，IntersectionObserver 懒渲染+限并发栅格队列（733 页只栅格化可见 3 页），pdf.js TextLayer 划词层仅当逐字符匹配提取文本才升级（保锚点投影），工具栏翻页/缩放/文本层开关，无 live 文档降级为可读文本页。真机：live 模式、733 卡片、3 图像、缩放到 150%、选段→fork→来源钉全绿。522 项绿。
- r6 定向复核：frontier 空（限 busy 守卫 + 定位/身份两面）。两标志先检后置无 await 间隙、try/finally 全释放，两生产调用方双 handler 保留草稿；normalizeDocumentPath 18 例实测幂等，parseContentAddress 接受 C:/ 与 //，bridge/registry/share 各比对点皆规范化对规范化。代码审查收敛：r1–r5 共修复 17 处，r6 确认末批修复面干净。唯一未验：3.4 Desktop 真实 OS 文件→路径（待用户手动点选）。
