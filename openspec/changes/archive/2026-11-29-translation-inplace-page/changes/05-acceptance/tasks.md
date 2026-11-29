# 任务

- [x] 5.1 写直译锚并确认红（切层同一页卡/原框内译文/覆盖/未译不遮/图不变） —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "in-place"
- [x] 5.2 W0 两页原型真机截图与故事板逐格 —— 验证：Desktop 9222 截图 + 像素比对记录（用户目判“ok”）
- [x] 5.3 全书取样与 S1–S10 可执行路径复跑（暂停态，不触发大书重译） —— 验证：acceptance/runtime-fullbook-r24.json（120/500/733/287/60；S1/S2/S3/S4/S9/S10 全书通过，S6 模型切换标签/树/页通过且零在飞，S7 全书原文选区通过，S8 小样译文选区通过；S5 仅失败计数/重试控件，当前索引无 lastError，原因横幅未触发）
- [x] 5.4 断言面闭合对账（spec 条款↔断言名，逐条；C1–C33） —— 验证：ORCHESTRATION 台账逐条核对行
- [x] 5.5 断言面全量对账：每条 MUST/MUST NOT 一句一 id；域 spec 的 MUST 纳入登记或显式降格为对 [Cn] 的引用 —— 验证：bash $SKILL/scripts/validate.sh claims openspec/changes/translation-inplace-page s5 ∧ 本表逐句清单
- [x] 5.6 空几何退化断言：无 TextContent/无框→不覆盖、保留原文并标记；锚须断言 data-bq-rect 与译文字面 —— 验证：npx vitest run tests/reading-view.client.spec.tsx -t "in-place"
- [x] 5.7 真机证据绑定当前构建：记录源码/lib/桌面 profile 的 SHA-256，使用新路径小样避免旧索引；截图逐页核对原卡片几何、空槽、标题与边距，并隐藏译文文字检查补丁内无原字形残影 —— 验证：bash openspec/changes/translation-inplace-page/acceptance/runtime-evidence.sh <desktop-profile> ∧ bash $SKILL/scripts/validate.sh runtime-evidence openspec/changes/translation-inplace-page/acceptance/runtime-evidence.tsv ∧ Desktop 9222 截图与 DOM/补丁像素探针
- [x] 5.8 733页新分段计划离线全覆盖审计：每页判定、单元源区间、边距交集、块完整覆盖计数 —— 验证：node /tmp/bq-w5-probe/audit-fullbook-plan.mjs → acceptance/runtime-fullbook-plan-r27.json
- [x] 5.9 真实PdfPages组件+PDF.js echo渲染60/120/286/500/733，背景/线条像素门为零 —— 验证：acceptance/runtime-fullbook-echo-r56.json

- [x] 5.10 机器化嵌套 provenance 校验：五份 `runtime-*-r56.json` 的顶层与嵌套 source 哈希（键按 composer 的 SOURCE_FILES 解析）、path+sha256+bytes+mtime stamp（artifact/installed/harness/bundle/两页 sample capture/30 张 fullbook capture/text mask/fixture PDF/captureLog）、raster/mask dump 与 fullbook capture 的路径/hash 回算、harness 指向、generatedAt 与源码/产物/stamp mtime 下界及未来时间上界、gitHead 为当前 HEAD 或其祖先且源码/产物哈希仍精确匹配、旧哈希前缀（`5e3eede` 只许出现在 role 为 baseline 的 A/B 对象内）、像素门与 claims/稀疏 alpha 数值逐项机判；selftest 的 49 个变异覆盖嵌套 hash、正常/负锚镜像、sample capture、未来时间、gitHead、pages 正文、baseline 总数、claims/test 文件计数、fixture 键集合、stamp bytes/mtime 相邻精度、同内容别名 path、textMask aligned/额外页、bench node/scope、typecheck/build 失败状态及 command/claims.log/mode/rule/unsupportedPolicy/helper/note/generatedAt 等声明字段和 true→1、0→false、整数→同值浮点数等类型变化，均须 exit 1；发布 JSON 须与 `acceptance/compose-runtime-evidence.py` 从当前直接来源重建的五份对象做类型严格整对象相等，原目录须 exit 0 —— 验证：python3 openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py && python3 openspec/changes/translation-inplace-page/acceptance/verify-runtime-provenance.py --selftest

α⁺ 正锚：`tests/reading-view.client.spec.tsx -t "in-place"`；α⁻ 负锚：放不下不覆盖、切层不增删页卡；αᶜ 消费者锚：语言切换、树入口、划线浮层。
