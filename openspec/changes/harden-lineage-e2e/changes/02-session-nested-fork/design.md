# Design — 02-session-nested-fork

会话 overlay 观察 `[data-chat-node-key]` 内选区并 portal 共享浮层。确认时读取当前桥，沿 parentOf 回溯 root→parent，再沿用文档 fork 的空子会话首消息路径；子会话 cwd 与父一致。

消息外选区用于输入问题，不得清草稿；消息内无效选区清除。orphan/cycle 显示失败且不创建会话。返回父会话使用已有 parentOf/openSession，不新增第二导航模型。
