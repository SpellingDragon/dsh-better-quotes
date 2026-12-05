# Changelog

## Unreleased

### Added

- Lineage data layer: a fragment quote-fork creates an empty child session carrying the quote and its source; a `storageDomain` registry indexes forks and exports a YAML lineage snapshot, a derived `.better-quotes/lineage.json` bridge feeds the browser half, and `/lineage-analyze` opens an analysis session with the snapshot attached and read-only session tools.
- Document-anchored reading: the reading view keeps the document persistent while the selected fragment's discussion embeds in the right split; marginalia markers beside fragments show child counts; a quote-fork child pins its source fragment with back-to-document; the mindmap is now a summonable overlay (Mod+Shift+M) rather than a separate center mode.
- Free file access: open any local file via a native file dialog (Mod+Shift+O on desktop) or a path input, not just workspace files; reads accept arbitrary absolute paths. The reading view now has a Browse files button, and an empty Open submit opens the native Finder-style picker instead of doing nothing.
- PDF support: PDFs are detected by content (magic bytes), text is extracted as selectable pages for fragment quote-fork, and textless pages render as images (scanned/figure fallback); non-text binaries report a clear unsupported-format notice instead of a raw UTF-8 error.
- PDF reader (render/parse split, after Agentero): pages render as real rasterized paper cards, each showing the page's own printed folio, on a warm desk, lazily rasterized near the viewport through a bounded queue; a toolbar offers page jump, zoom, and a selectable pdf.js text layer that upgrades only when it reproduces the extracted text character for character, so fragment anchoring is unchanged. Without a live document the cards fall back to readable extracted-text pages.
- Session-fragment nesting: a fragment selected inside one rendered message can create another empty quote-fork child with its session anchor and complete parent chain; the Lineage guide entry opens child navigation and back-to-parent.

- Resizable reading split: the document column and the lineage column share a draggable separator (drag, arrow keys, Home/End, double-click reset).

### Removed

- Reading translation is removed from this plugin. Documents render, select, quote, and fork as before; the reading view, lineage tree, and share package no longer create or mark translation layers, translation nodes, or translation-quoted edges. Earlier translation-quoted records keep their quotes as ordinary document children without the translation marker (their translated text may no longer locate in the document). Translation continues on a separate branch.

### Changed

- Fork child sessions now open with a one-line source row (fragment excerpt, source document, locate) instead of a multi-line source block; the protocol preamble and duplicated fragment are projected away from the transcript, leaving the source card and the user's question. New fork children take the fragment as their durable title, and lineage rows use live session titles with the document's file name. While the right rail is open, the row yields the source label and shortens the document name but keeps 定位片段 visible; the lineage panel no longer repeats the tab title, the current node is marked as a bookmark, and quoted fragments are set in a book serif apart from the UI and the agent's voice.

### Fixed

- Reading view navigation: a toolbar page move made while the recorded page is still being put back is recorded and no longer overridden when the page size lands; a reopened reading view renders the pages scrolled or jumped into view even when the IntersectionObserver stays quiet, and 定位片段 keeps re-aligning the recorded occurrence as the page settles until it sits at the top of the column.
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
