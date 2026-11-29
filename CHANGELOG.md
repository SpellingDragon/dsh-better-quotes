# Changelog

## Unreleased

### Added

- Reading translation: the reading header's 翻译 entry asks for a target language and a model from the live model catalog, then creates a translation node under the document. The node is a real Session (one per document × content hash × language), so its title, log, model selection, and quote-fork children are durable; browsing PDF pages sends only units not yet sent, and a reopen reuses the node and skips the recorded units. The reading split gains a resizable separator (drag, arrow keys, Home/End, double-click reset) shared by the relationship and translation pages.

- Lineage data layer: a fragment quote-fork creates an empty child session carrying the quote and its source; a `storageDomain` registry indexes forks and exports a YAML lineage snapshot, a derived `.better-quotes/lineage.json` bridge feeds the browser half, and `/lineage-analyze` opens an analysis session with the snapshot attached and read-only session tools.
- Document-anchored reading: the reading view keeps the document persistent while the selected fragment's discussion embeds in the right split; marginalia markers beside fragments show child counts; a quote-fork child pins its source fragment with back-to-document; the mindmap is now a summonable overlay (Mod+Shift+M) rather than a separate center mode.
- Free file access: open any local file via a native file dialog (Mod+Shift+O on desktop) or a path input, not just workspace files; reads accept arbitrary absolute paths. The reading view now has a Browse files button, and an empty Open submit opens the native Finder-style picker instead of doing nothing.
- PDF support: PDFs are detected by content (magic bytes), text is extracted as selectable pages for fragment quote-fork, and textless pages render as images (scanned/figure fallback); non-text binaries report a clear unsupported-format notice instead of a raw UTF-8 error.
- PDF reader (render/parse split, after Agentero): pages render as real rasterized paper cards, each showing the page's own printed folio, on a warm desk, lazily rasterized near the viewport through a bounded queue; a toolbar offers page jump, zoom, and a selectable pdf.js text layer that upgrades only when it reproduces the extracted text character for character, so fragment anchoring is unchanged. Without a live document the cards fall back to readable extracted-text pages.
- Session-fragment nesting: a fragment selected inside one rendered message can create another empty quote-fork child with its session anchor and complete parent chain; the Lineage guide entry opens child navigation and back-to-parent.

### Changed

- PDF translations replace the words in place: switching the language layer keeps the same page cards, raster, printed folio, page size, zoom, and scroll position, and draws each translated layout segment inside its own source line boxes. New plans keep clean multi-segment pages segmented, treat large headings, including numeric titles, near the page edge as content, spread short translations across the segment's lines, preserve the source font family, and cover glyph anti-aliasing; rotated in-page text and stale geometry keep the original; only source-order overlap falls back to whole-page blocks. Multi-column, table, and code pages keep their original pixels and carry one page-level mark even when they plan no units. Short translations that cannot fill every source line keep the original instead of leaving blank patches, source font families and glyph metrics are measured before placing text (with a conservative fallback; weight and italic are not exposed by PDF.js text extraction), solid opaque backgrounds, including white and near-white, are repainted exactly from page-raster samples while foreground outside the original word ranges, interior rules or mixed areas keep their original pixels, single- and two-row tables with narrow or drifting cell gaps are gated, and overlapping pages fall back to one margin-trimmed body unit. Mixed source and translation text stays in source order, failed rasters keep the original page, and switching translation nodes never renders or redispatches the previous one. Existing translation nodes keep their recorded plan; the finer geometry applies when a new translation is created.

- Fork child sessions now open with a one-line source row (fragment excerpt, source document, locate) instead of a multi-line source block; the protocol preamble and duplicated fragment are projected away from the transcript, leaving the source card and the user's question. New fork children take the fragment as their durable title, and lineage rows use live session titles with the document's file name. While the right rail is open, the row yields the source label and shortens the document name but keeps 定位片段 visible; the lineage panel no longer repeats the tab title, the current node is marked as a bookmark, and quoted fragments are set in a book serif apart from the UI and the agent's voice.

### Fixed

- PDF in-place source ink now takes the strongest antialiased level of a small glyph whose text mask holds one pixel per alpha layer, instead of keeping the original words; a different color alone on that strongest level still cannot choose the line's ink.
- PDF in-place geometry now follows the current unit ranges instead of reusing stale page blocks, and the quote projection removes only lines actually painted over; uncovered margin headings, narrow labels, and printed folios remain selectable.
- PDF in-place layout now refuses a whole unit when short-text distribution would leave a whitespace-only source slot, and explicit PDF line ends stay separate even at small type sizes instead of being merged into one patch.
- PDF in-place planning now subtracts interleaved running heads and folios from layout segments, filled graphics inside word boxes keep the original pixels, and translated blocks stay above later source slices for pointer selection.
- PDF in-place layout now rejects variation-selector-only slots, samples and applies source text color, checks horizontal glyph overhang as well as vertical ink, scales column gutters from the row's largest type size, and isolates model overrides and pause state by translation node. Background classification now refuses small solid and irregular graphics, grayscale checkerboards, chromatic stripes, pale bars, rules, and unreadable ground while keeping bold headings, ordinary horizontal strokes, and one-dimensional grayscale antialiasing eligible for translation. Lines with no named source font, or with a declared Canvas API but no usable measuring context, keep the original instead of risking clipped glyphs or losing the source projection. Sustained indented callouts become separate translation segments using the group's leftmost body line as their baseline, without splitting on a one-line first-line indent. Sparse periodic dot patterns, 3×3 solids, hollow squares, small triangles, and wider solid rectangles keep the original, while a larger background-only glyph pad absorbs high-DPI antialiasing without changing patch geometry. Canvas context creation and font-measurement exceptions now keep the original instead of breaking rendering. Patch endpoints remain part of the same translated-unit selection as the visible words, uncovered source slices use disjoint hit areas, and proportional line breaking retries nearby legal distributions instead of rejecting a feasible paragraph. Large complete rectangles no longer escape graphic detection through the small-component limit, grayscale hollow frames keep their original pixels, spare line slots can move to later paragraphs, unplaced and page-prefix source slices retain disjoint hit areas, and raster sampling exceptions preserve the source without unhandled rejections. Large irregular connected graphics and small two-dimensional dot grids now keep their original pixels, overlapping patches from different units are refused together, and switching a mounted page to another document drops the previous document's positioned text layer and projection immediately. Rejected units now carry a blocked mark instead of looking pending, multiple uncovered source slices split a shared hit band, repeated punctuation and braille dots remain selectable source text, thick CJK vertical strokes are not mistaken for rules or solid graphics, and connected-component classification is cached to avoid repeated traversal. Chromatic slender solid bars now keep their original pixels, changing extracted text in the same document invalidates page-item and in-place geometry caches, and every known unsafe geometry or sampled background refusal carries a blocked mark rather than a pending one. Thin achromatic rules and non-full or one-pixel chromatic bars are refused without misclassifying normal colored Han glyphs, a new page object with unchanged text re-reads moved runs, and overlap checks now include geometry from units already rejected for narrow, truncated, or margin lines. Single-glyph Han and Latin text is now classified by explainable stroke components rather than a whole-line exemption, so added solid blocks and chromatic bars remain refused while small serif `@`, `W`, `M`, `一`, `丨`, and `木` stay eligible for translation. Single-glyph exemptions now follow connected-component ownership and one normalized glyph token, so added stripes, short bars, and thin rules remain refused without rejecting whitespace-padded vertical strokes; all components remain subject to solid-graphic checks, and uncovered source slices use projection source offsets, keeping repeated tail text below the covered unit. Same-color touching graphics and components larger than the source glyph no longer gain primary-component exemptions, cross-band source slices use their actual line boxes, out-of-order ranges are normalized before projection, and small source text now uses a ground-distance-weighted ink color instead of a pale antialiasing mode. Production PDF.js rendering now also emits a truly transparent text-only mask using an alpha-capable context and the same annotation-disabled operator list as the filter; Form XObject text is retained while its graphics are removed: ink outside the mask or inconsistent with its source color keeps the original page, translation ink comes from the mask's opaque core, or from the strongest-alpha `rgba` source color when no opaque core exists, and ununitized source lines use their real geometry instead of an overlapping fallback band.
- PDF in-place masking is now generated only for translated pages and cached by document, page, and raster quality until the page leaves the viewport. Occluded, clipped, invisible, multicolor, pattern, soft-mask, or otherwise unprovable text keeps the original instead of being repainted; a rare source color confined to its own glyph box, shared by overlapping boxes, or outside every glyph box also blocks repainting; near-ground graphics and source text are distinguished with a one-level ground tolerance and bidirectional same-coordinate alpha composition. Interleaved source runs keep separate line ranges without changing column or paragraph layout detection, partial source-slice overlaps retain their exclusive selection area, fully covered source text remains in the quote projection while leaving layout and hit testing, and patch coverage uses a 0.22em bottom pad plus same-color near-seam fills without painting unclassified outer rings, so descenders and fractional seams are covered while neighboring graphics outside the classified boxes stay unchanged.
- Lineage views subscribe to bridge snapshots and file changes, then measure newly committed document DOM, so new children and source pins appear without an extra scroll or reopen.
- Analysis sessions inherit the invoking session's workspace and current model route, and their YAML snapshot uses a user file message so Chat renders the attachment and its reading action instead of an unknown context block.
- A quote-fork's document identity hash now covers the source bytes rather than the rendered projection, so an unchanged markdown file no longer reports lineage drift; the anchor still measures the projection.
- Opening another document clears the previous selection, question, and focus, so a stale draft can no longer quote the wrong text in the new projection; an in-flight fork settles only on the fragment it was confirmed for.
- Document and session quote-fork confirms no longer share one in-flight guard, so confirming in the embedded discussion while a document fork is pending is no longer silently dropped.
- Repeated fragments anchor at the occurrence the reader selected (plain, reformatted, and quote-fork messages), and marginalia marks each measured occurrence separately instead of collapsing repeats onto the first.

## 0.5.0 - 2026-10-26

### Changed

- A composer quote now leads with a one-line summary (message count and previews), so the quote chip reads as a label instead of raw envelope tags; the bundle the model receives is unchanged.
- The bundle rule owns that summary line when the message is sent, so the transcript shows only the bundle card.
- Inserting or forwarding a quote collapses the right Sidebar as soon as the action completes, and the message list starts at the newest messages whenever the tab becomes visible.
- README rebuilt around the plugin's selling points with a hero card; package description, npm keywords, and repository topics widened for npm and GitHub search.

### Fixed

- The right-Sidebar selector sizes to its content instead of stretching across the pane: short lists no longer leave a tall blank region above the footer, the box never overflows its host body, and only the message list scrolls.

## 0.4.0 - 2026-10-26

### Changed

- Multi-select moved from the composer dock into a right-Sidebar Quotes tab, so selecting never scrolls or covers the transcript.
- Press-and-hold (or `Shift+Enter`) on the Fork-side action now opens the Quotes tab with that message preselected; navigating again replaces the selection.
- The selector reads its preselect from the tab's navigation params (`useTabInfo`), and the plugin dropped its picker store and `@deepseek-ai/dsh-client-store` runtime dependency.

## 0.3.0 - 2026-10-26

### Changed

- Replaced the two-icon and sidebar flow with one Fork-side action: click quotes the message, press-and-hold (or `Shift+Enter`) opens multi-select.
- Moved multi-select into a compact picker above the composer; removed the right-sidebar drawer, guide entry, and mode switch.
- Picker rows toggle selection by clicking the row; one all/none control replaces separate Select all and Clear actions.
- Sent bundle cards now start collapsed and locate a source when its item is clicked instead of showing a per-item locate button.
- Source locate now unfolds a folded process group and drives the real vertical scrollport, so assistant sources jump visibly.

### Fixed

- The preselect effect no longer re-selects an already selected row every render, avoiding a render loop with fresh snapshots.

## 0.2.1 - 2026-10-26

### Fixed

- Same-Session locate for assistant messages: the durable identity lives on the assistant node's `finalNode`, not on the node payload, so earlier lookups never matched and always reported the source as not visible. Locate now reads `finalNode.messageId` for assistant rows and falls back to `seq` when either side omits an identity.

## 0.2.0 - 2026-10-26

### Changed

- Replaced the Session-header modal with a right-sidebar Quotes drawer.
- Added a Quotes action between Copy and Fork on finalized assistant messages; it opens the drawer with that message preselected.
- Quote insertion now emits one bounded `<quoted_messages>` bundle instead of one Markdown quote per message.
- Sent bundles render as an expandable bundle card with per-message source locate.

### Added

- Cross-Session forwarding from the same drawer, with a target Session picker.
- Bundle parsing and a custom UserText rule for raw and blockquoted bundles.
- Forwarded bundle cards labeled **From another session**.
- Search and filtered select-all inside the drawer.
- Drawer mode switch for Quote vs Forward.

### Fixed

- Quote actions no longer interrupt the conversation with a centered modal.
- Bound bundles against early closing-tag injection from message text.

## 0.1.0 - 2026-10-26

### Added

- Session header picker for multi-selecting user, steering, and finalized assistant messages.
- Search across message text, role, model route, skills, session references, and attachment names.
- Markdown quote serialization with durable `session_id`, `seq`, `message_id`, role, time, provider/model, skills, and references.
- Image and file attachment manifests with durable ids, names, sizes, media types, and dimensions.
- Locate-original control and filtered select-all.
- Atomic `insertQuote` support with `insertText` fallback for older hosts.
- English and Simplified Chinese dictionaries.
- Plugin-owned stylesheet with disposer-based cleanup.
- CI workflow for typecheck, tests, build, and npm pack on Node 22 and 24.
- 23 tests covering candidate projection, formatting, picker interaction, fallback insertion, and registration lifecycle.
