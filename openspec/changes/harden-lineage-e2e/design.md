# Design — harden-lineage-e2e

## Context

核心 truth 仍是 quote-fork 首消息的 lineage metadata，registry 是可重建索引，桥文件只是派生读模型。现有单元与组件测试绿，但真机证明“文件已写”“React 已渲染”“DOM 已提交”是三个不同时间点；`session-selection.ts` 则完全没有生产消费者。

## Goals / Non-Goals

**Goals:** 让桥变更自动反映到所有消费者；让文档与会话两种片段共用同一 quote-fork 创建路径；以真实入口验证导航和错误路径。

**Non-Goals:** 不引入轮询作为同步机制；不改写 lineage truth；不实现本变更外的附件字节 ContentSource 或 URL 抓取适配器；不为无根普通会话编造 document root；不做图片区域选择。

## Decisions

- **D1 症状优先。** 首条验收是“桥已有边时用户无需滚动即可看到子会话”，第二条是“在 quote-fork 子会话选中一段后可再建子会话并返回父会话”。被拒绝方案：以组件快照或磁盘 JSON 单独作为完成证据。
- **D2 子域表。**

| # | 子域 | spec 能力 | 一句话边界 | 外部依赖 |
|---|------|-----------|------------|----------|
| 01 | live-lineage | 桥失效与提交后测量 | 已有消费者响应式更新 | workspaceFiles.changes、renderer hooks |
| 02 | session-nested-fork | 会话片段嵌套 fork | 选区、父链、创建与回父导航 | chat snapshot、session anchor、registry bridge |
| 03 | entry-regression | 真实入口矩阵 | PDF/拖放/脑图/原生对话框/附件边界 | 本地文件、浏览器、Desktop host bridge |

- **D3 波次仅汇报。** W0 固定症状；W1 完成共享面并派发 02 的三个不相落叶；W2 真机嵌套与剩余入口；W3 独立审问和收尾。解锁以产物落地与验证通过为准，不等整波。
- **D4 合并规则。** `interaction.ts`、locale、styles、`interaction-fixture.client.ts`、一级账目归编排者单写。浮层组件、父链纯模块、注册级新测试分属不同代理；禁 commit/checkout，禁改包管理文件。
- **D5 三级验收。** 叶=指定测试非空转且 exit 0；域=spec 场景与生产消费者全绿；变更=真实症状复现不再发生、全量插件测试/构建/类型检查绿、独立审者 frontier 空。
- **D6 响应式桥。** 每会话一个 bridge source，注册方持有稳定 observable 并转发快照；文件 watch 与会话目录变更共同触发单 flight reload。被拒绝方案：定时轮询、打开面板时一次性读取、依赖 React 渲染碰巧刷新。
- **D7 提交后测量。** 正文或桥状态变化后由 layout effect 增加测量 revision；render 不读取尚未提交的新正文。被拒绝方案：滚动时才重测、用 offsetHint 编造矩形。
- **D8 会话父链。** 从当前 session 沿 `parentOf` 回溯到 document root，检测 orphan/cycle；子会话继承当前会话 cwd。被拒绝方案：从消息文本重新猜测根、无根时创建新森林、调用 native fork 复制历史。

## Risks / Trade-offs

- [文件 watch 不可用] → 保留会话变更重读并在真机记录明确错误，不冒充更新成功。
- [会话 DOM 选区与浮层输入互相清除] → 消息外选区保留草稿，消息内无效选区才清除。
- [真实 Desktop 无自动化入口] → 单测覆盖路径映射与失败分支，真机项单列证据，不以 Web 结果冒充 Desktop。

## Migration Plan

纯插件内并存修复，无持久化迁移。回滚本变更只移除新增 watch/嵌套接线并恢复提交后测量；旧 quote-fork 消息和 registry 数据保持可读。
