# Entry regression spec

## ADDED Requirements

### Requirement: 真实入口矩阵

文档阅读 SHALL 对任意本地路径、file URI 拖放、PDF 文本层、Desktop 原生选择器和 Turn 文件附件提供与已承诺能力一致的结果；未实现能力 MUST 明示，不得伪造路径或空文档冒充成功。

#### Scenario: 无扩展名 PDF

- **WHEN** 用户打开魔数为 PDF 的本地文件
- **THEN** 文本层可选中并可创建带 document anchor 的 quote-fork

#### Scenario: Desktop 任意文件

- **WHEN** Desktop 用户经原生对话框选择任意路径
- **THEN** 阅读视图打开该文件；无法解析路径时显示失败且不打开其他文件

#### Scenario: 内容寻址附件

- **WHEN** 附件只有 attachmentId 而没有路径
- **THEN** 系统不得把 attachmentId 当路径；字节 ContentSource 未接入时不得宣称已读取附件正文

### Requirement: 分析会话属于调用工作区

分析命令 SHALL 将调用会话的 cwd 传入新分析会话的创建元数据，使其可在原工作区重新打开；没有 cwd 的调用会话 SHALL 保持无 cwd，而不是继承进程目录。

#### Scenario: 从工作区脑图开启分析

- **WHEN** 具有 cwd 的会话经脑图调用分析命令
- **THEN** 新分析会话记录相同 cwd，用户可从该工作区打开历史并看到快照文件块

### Requirement: 分析会话继承模型路由

分析命令 SHALL 将调用 agent 当前的完整 provider/model/reasoningEffort 选择传给新会话；无选择时 MUST 保持未配置，不得猜测默认模型。

#### Scenario: 调用方已有模型选择

- **WHEN** 具有完整模型选择的 agent 开启分析
- **THEN** 新分析会话以同一路由运行，缺凭据时只报告凭据缺失

#### Scenario: 调用方没有模型选择

- **WHEN** 调用 agent 没有完整 provider/model
- **THEN** 新会话不记录伪造路由，并保留 dsh 的未配置错误

### Requirement: 分析快照使用可呈现的用户消息

用户主动开启分析时，快照文件 SHALL 作为普通 user source 的文件块记录，使现有 Chat 文件呈现与 Turn-tail 扩展可用；不得使用会被投影为上下文注入的自定义 source kind。

#### Scenario: 展开分析输入

- **WHEN** 用户展开分析会话的执行请求
- **THEN** 页面显示快照文件而非 Unknown content block，并提供已注册的附件阅读入口
