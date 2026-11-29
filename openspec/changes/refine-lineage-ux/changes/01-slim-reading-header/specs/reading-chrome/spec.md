# reading-chrome spec

## ADDED Requirements

### Requirement: 阅读视图顶部只有一个工具栏行

阅读视图 SHALL 在文档加载后只渲染一个 `.bq-reading-header` 行；路径/URL 输入 MUST NOT 常驻初始 chrome；PDF 的翻页、页码、缩放与文本层开关 MUST 位于同一行内。

#### Scenario: 打开已加载文档

- **WHEN** 阅读视图显示一份已加载的 Markdown 或 PDF 文档
- **THEN** 顶部只有一个工具栏行，标题与 ⋯ 菜单可见，路径输入不在初始视图

#### Scenario: PDF 控件内联

- **WHEN** 当前文档是 PDF
- **THEN** 翻页、页码跳转、缩放与文本层开关出现在同一工具栏行，不出现第二条工具栏

### Requirement: 溢出菜单保留全部获取入口

溢出菜单 SHALL 提供路径/URL 输入与打开、浏览文件、返回会话、复制路径；空地址提交 MUST 打开原生选择器而不是无响应。

#### Scenario: 键入地址打开

- **WHEN** 用户从 ⋯ 菜单输入路径或 URL 并提交
- **THEN** 阅读视图通过既有 request 路径加载该地址

#### Scenario: 空地址打开文件

- **WHEN** 用户在菜单中不输入地址直接提交
- **THEN** 打开系统文件选择器，而不是静默无操作

#### Scenario: 菜单键盘关闭

- **WHEN** 菜单打开时用户按下 Escape
- **THEN** 菜单关闭、焦点回到 ⋯ 按钮，且没有内容被打开

### Requirement: 菜单与标题不进入正文投影

标题、菜单与状态通知等 chrome MUST NOT 渲染进 `[data-bq-reading-body]`；片段选择与锚点测量仍只覆盖正文投影。

#### Scenario: 选择片段

- **WHEN** 用户在正文中拖动选择并打开引用浮层
- **THEN** 引用的文本只来自正文投影，不包含标题、页码或菜单文案
