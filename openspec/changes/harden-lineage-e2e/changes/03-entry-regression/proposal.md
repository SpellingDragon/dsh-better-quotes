# Proposal — 03-entry-regression

父变更：`harden-lineage-e2e`（依赖 01/02 的真实阅读与导航结果）。

统一核验剩余真实入口，防止单测通过而真机失效。

## 边界与依赖

- 依赖：本地任意路径读取、PDF.js、DataTransfer、Desktop host path bridge、turn-tail attachments。
- 被依赖方：阅读视图与 quote-fork。
- 接口面：现有路径输入、拖放、原生选择器、附件按钮、脑图分析命令。
- 禁止：以 Web 结果冒充 Desktop；实现 deferred 附件 ContentSource/URL fetch；读取凭据或发起计费请求。
