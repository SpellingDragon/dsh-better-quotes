# round-18

verifier: 独立只读终审子代理（≠实施者；未改文件、未 commit、未触发模型）
scope: translation-inplace-page 契约、实现/测试、r18 真机证据与运行时哈希
inputs: proposal/design/specs/claims、page-blocks/pdf-page-items/PdfPages、translation/inplace-fit/inplace-projection/InPlaceLayer、ReadingView 规划切层、r18 json/截图/runtime-evidence
not-given: round-1..17、ORCHESTRATION 结论、真实旧索引与 286 页全书；未重建 artifact
commands:
- npx vitest run → exit 0，103 文件/793 用例
- npm run typecheck → exit 0
- validate.sh runtime-evidence → exit 0，12 PASS；artifact mtime 新于 source，installed 哈希一致
- Node26 inspect-sample.mjs → exit 0，4 单元
- patch-only 两页像素检查 → exit 0/0，原字形残字 0
- Chrome 反例 → exit 0

frontier:
- r18 N1 空尾槽：40/16/16 槽、字号8、三字译文得到满槽补丁但只画一行，并删除全部源行投影。→ 阻断；不可填满时不得部分覆盖或留空槽。
- r18 N2 裁字：固定 advance 低估 serif 8px 的 WWWW，17.6px 槽仍判 fits，CSS overflow 裁切。→ 阻断；需保守字宽或真实测量。
- r18 N3 禁则：40/32/16、中中中，得到单字“，”行，存在可行分配。→ 修并补负锚。
- r18 N4 小表格漏闸：2×2 表格因至少3行门槛判 prose，违反 C11/C14。→ 修闸门并补反例。
- r18 N5 回退粒度：源序重叠页含空行仍出2单元，不是 C13 的整页块。→ 页级减边距后只出一个正文单元。

verdict: 不放行
