# Design — 01-live-lineage

稳定 observable 转发当前会话 bridge source 的快照；文件变化和会话目录变化触发单 flight reload。正文或桥变化由 layout effect 解锁一次 commit 后测量。旧方案“打开时读一次”和“滚动时重测”均被真机否定。

风险是 watch 断开和 React 渲染中同步发布；前者保留显式错误，后者以 microtask 初始化、异步快照发布规避。回滚仅移除本域接线，不动持久化。
