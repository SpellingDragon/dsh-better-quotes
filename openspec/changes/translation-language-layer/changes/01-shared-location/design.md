# 设计

## D1 失败形态

`openOriginal` 仅清 `variant`，PDF reader 的页/滚动与译文的 page/unit 无映射；重载试验会卡在“正在读取文档”。

## D2 决策

| 决策点 | 选择 | 理由 | 替代方案 |
|---|---|---|---|
| 位置 | `{page, unitId, offset, scroll}` | 同一真相 | 各自保存（否决） |
| PDF 映射 | page + 首个可见 unit | 页是 PDF 的语义单位 | 像素比例（否决） |
| 文本映射 | unitId + offset | 段落是文本单位 | 页码（否决） |
| PDF 生命周期 | 变体期间保留 lease | 返回原文直接可读 | 重载（实测卡住） |

## D3 位置规则

切换语言层先写当前层位置，再打开另一层；另一层按 page 跳转，页内按 unit/offset 或 scroll 恢复。树译文层入口使用当前原文位置；返回原文使用译文首个可见 unit 的 page。位置写入是同步的 store action，不依赖异步读盘。

## 锚

α⁺：`tests/reading-location.spec.ts`；α⁻：越界 page/unit、无位置；αᶜ：`ReadingView` 语言切换与树入口。
