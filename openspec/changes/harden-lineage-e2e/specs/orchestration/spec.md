# Orchestration spec

## ADDED Requirements

### Requirement: 症状直译与真实消费者

变更 SHALL 将两条真机症状列为首要验收：桥有边时阅读页无需滚动即显示子会话；quote-fork 子会话中的片段可创建嵌套子会话并返回父会话。组件测试或 helper 测试 MUST NOT 替代生产注册入口和真实浏览器证据。

#### Scenario: 桥在正文之后到达

- **WHEN** 文档已显示且 Host 随后写入包含新边的桥
- **THEN** 文件变更触发重读，DOM 提交后完成测量，右侧行与边注无需滚动即可出现

#### Scenario: 会话嵌套 fork

- **WHEN** 用户在已有 quote-fork 子会话的一条消息内选择片段并确认
- **THEN** 系统创建同工作区空子会话，首消息记录 session anchor 与 root→parent→child 所需父链，且用户可返回父会话

### Requirement: 叶粒度不相交派发

派发单元 SHALL 为就绪叶或同文件簇合单；每个代理的写入白名单 MUST 精确到文件，共享装配面由编排者单写。

#### Scenario: 三个并行叶

- **WHEN** 浮层组件、父链纯模块、注册级测试均已就绪且触碰集不相交
- **THEN** 三单并行执行，各自只勾选本单叶并提交非空转证据

### Requirement: 独立放行

每批修复后 SHALL 由未参与实施的只读审者检查生产消费者、负向路径与同机制残留；末轮 MUST 声明扫描范围与 frontier 空，才允许宣称放行。

#### Scenario: 审者发现接线缺口

- **WHEN** helper 与组件测试通过但真实注册入口未调用
- **THEN** 该叶保持未放行，补齐生产入口和负例后交新一轮审者复查

### Requirement: 完成定义

完成 SHALL 同时要求真实症状不再复现、全部插件门禁通过、未提交证据明确标注为工作区时点；归档 MUST 等用户明示。

#### Scenario: 模型凭据缺失

- **WHEN** 测试环境没有模型 API Key
- **THEN** fork、血缘、附件与分析命令机制仍可验收，模型 Run failed 单独归因，不得误报为插件激活失败
