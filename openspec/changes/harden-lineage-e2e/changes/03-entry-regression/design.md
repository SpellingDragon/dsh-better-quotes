# Design — 03-entry-regression

每个入口均记录“用户手势→真实读取/命令→可见结果→控制台错误”。无模型 Key 只影响 agent run，不影响文件/血缘机制。原生对话框必须有 Desktop 证据；附件只验证已承诺入口与不伪造路径，字节读取仍属 deferred 工作。真机追加：分析会话必须通过 CreateAgentOptions.meta.cwd 继承调用会话工作区，否则命令成功也无法在原工作区打开历史。
