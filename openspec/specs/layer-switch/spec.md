# 切层不重建

## Purpose
定义原文与译文语言层切换时必须保持的页卡身份、几何、滚动、节点状态和缓存失效行为，防止重建页面或残留旧文档文字。

## Requirements

### Requirement: 同一页卡切层

语言切换 MUST NOT 新增或移除页卡元素（[C1]）；页高、版心、缩放与滚动位置 MUST 不变（[C4]）。

#### Scenario: 切层

- **WHEN** 读者切换语言层
- **THEN** 页卡 DOM 节点身份相同，页高与滚动位置不变

#### Scenario: 译文节点切换

- **WHEN** 读者从译文节点 A 直接切到 B
- **THEN** B 显示自身模型，不继承 A 的 override 与暂停状态，并按 B 的索引继续派发缺失单元（[C31]）

#### Scenario: 同页号同文本换文档

- **WHEN** 同一页卡实例的 document 身份变化，pageNumber 与 text 不变
- **THEN** 旧定位文字层 host 与 staged 节点同步作废，新 document 正常升级（[C32]）

#### Scenario: 同文档同页号换文本

- **WHEN** 同一 document/page 的 text 身份变化
- **THEN** 旧 host 同步作废，plain/body 投影立即显示新文本，页项缓存与原位几何按 text/kind 和 page 对象修订身份失效后重新读取并落位（[C33]）

#### Scenario: 同文档同文本换页号

- **WHEN** 同一 document/text 的 pageNumber 变化
- **THEN** 页卡按页号重挂，旧 card/host 断开，新页正常升级（[C32]）
