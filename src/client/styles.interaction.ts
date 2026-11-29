/**
 * Domain stylesheet for the reading view, the fragment-selection popup, the lineage panel, and the
 * quote-fork transcript card.
 *
 * Owned by the interaction registration rather than the shared quotes sheet: the reading surfaces
 * install and remove their own rules with their registration, so a disposed plugin leaves no
 * half-styled panel behind. Every color comes from a `--dsw-*` token.
 * @module src/client/styles.interaction
 */

const STYLE_ID = 'dsh-better-quotes-interaction-styles'

/**
 * Name of the CSS Custom Highlight the reading view paints fragment quotes under. The `::highlight()`
 * rule below styles exactly this key.
 */
export const FRAGMENT_HIGHLIGHT_NAME = 'better-quotes-fragment'

const CSS = `
.bq-reading {
  display: flex;
  box-sizing: border-box;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  position: relative;
}

.bq-reading-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.bq-reading-header {
  display: flex;
  flex: none;
  flex-direction: column;
  padding: 0 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
  container-type: inline-size;
}

/* The title keeps a row of its own: back, title, layer switch, and the one overflow menu. Every control
   the document or the translation adds goes below, so a narrow column never squeezes the title into a
   single ellipsis. */
.bq-reading-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 46px;
}

/* The tool row holds the document's own controls and, on the translation layer, its model, activity,
   progress, and pause entries: one row that wraps inside itself rather than a second header. */
.bq-reading-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  row-gap: 4px;
}

/* A header with a tool row keeps a little air under it; without one the title row's own height is all
   the header needs. */
.bq-reading-header-pdf,
.bq-reading-header-variant {
  padding-bottom: 6px;
}

/* The layer switch is the only mode control: two halves of one segmented control, the layer on screen
   pressed. It sits where the document is named, so switching never means finding another header. */
.bq-layer-switch {
  display: inline-flex;
  flex: none;
  align-items: center;
  padding: 2px;
  border-radius: var(--dsw-radius-sm);
  background: color-mix(in oklab, var(--dsw-alias-bg-subtle) 70%, transparent);
}

.bq-layer-switch-button {
  padding: 2px 9px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11.5px;
  white-space: nowrap;
  cursor: pointer;
}

.bq-layer-switch-button[aria-pressed='true'] {
  background: var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-base));
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}

.bq-layer-switch-button:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.bq-reading-pdf-controls {
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.bq-reading-pdf-controls > .bq-reading-button {
  flex: none;
  white-space: nowrap;
}

.bq-reading-variant-controls {
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

/* Buttons in the variant controls keep their label on one line, so "继续" never splits into two rows. */
.bq-reading-variant-controls > .bq-reading-button {
  flex: none;
  white-space: nowrap;
}

.bq-reading-title-row > .bq-reading-button {
  flex: none;
  white-space: nowrap;
}

.bq-reading-back {
  width: 28px;
  padding: 0;
  font-size: 15px;
}

.bq-reading-header .bq-pdf-toolbar {
  flex: none;
}

.bq-reading-header .bq-pdf-text-toggle-label {
  white-space: nowrap;
}

.bq-reading-title {
  flex: 1 1 auto;
  overflow: hidden;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@container (max-width: 640px) {
  .bq-reading-header .bq-pdf-toolbar {
    gap: 4px;
  }

  .bq-reading-header .bq-pdf-toolbar-group {
    padding: 0;
  }

  .bq-reading-header .bq-pdf-text-toggle-label {
    display: none;
  }
}

.bq-reading-overflow {
  position: relative;
  flex: none;
}

.bq-reading-more {
  font-size: 16px;
  line-height: 1;
}

.bq-reading-back-label {
  margin-left: 2px;
  font-size: 11px;
  color: inherit;
}

.bq-reading-variant-sub {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  white-space: nowrap;
}

.bq-header-model {
  flex: none;
  max-width: 160px;
  height: 22px;
  padding: 0 2px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  text-overflow: ellipsis;
  cursor: pointer;
}

@media (hover: hover) {
  .bq-header-model:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

/* The standing is the translation's, so it sits at the far edge of the tool row on both layers: the
   controls the reader acts on stay next to the document, the report reads as a report. */
.bq-reading-progress-chip {
  display: inline-flex;
  align-items: center;
  height: 22px;
  margin-left: auto;
  padding: 0 9px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: 999px;
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  white-space: nowrap;
  flex: none;
}

/* On the original layer the chip is the way into the translation it reports, so it is a control: the same
   pill, with the pointer and the hover a reader expects from one. */
.bq-reading-progress-chip-switch {
  background: transparent;
  font: inherit;
  font-size: 10.5px;
  cursor: pointer;
}

@media (hover: hover) {
  .bq-reading-progress-chip-switch:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

/* The waiting report shares the progress chip's row: flat, small, and quiet, so the title keeps the
   reader's attention. The reader decides on a translation from this text, so it is never shortened: a
   narrow tool row wraps instead. */
.bq-reading-activity {
  flex: 0 0 auto;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10.5px;
  white-space: nowrap;
}

/* The failure count is the sentence the reader must not lose to truncation; it keeps its width and
   carries the warning color, and the retry entry sits beside it. */
.bq-reading-activity-failed {
  flex: none;
  max-width: none;
  color: var(--dsw-alias-state-warn-primary);
}

/* A failure the reader has to answer for: a banner in the warning tone, not a passing line of text. */
.bq-reading-alert {
  margin: 6px 16px 0;
  padding: 6px 10px;
  border: 1px solid color-mix(in oklab, var(--dsw-alias-border-l4) 55%, var(--dsw-alias-state-warn-primary) 45%);
  border-radius: var(--dsw-radius-sm, 6px);
  background: color-mix(in oklab, var(--dsw-alias-state-warn-primary) 12%, var(--dsw-alias-bg-base));
}

.bq-reading-retry {
  flex: none;
  font-size: 10.5px;
  white-space: nowrap;
}

.bq-translation-backdrop {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: transparent;
}

.bq-translation-dialog {
  display: flex;
  width: 100%;
  max-width: 560px;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px 14px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-base));
  box-shadow: var(--dsw-shadow-popover, 0 8px 24px rgb(0 0 0 / 18%));
}

.bq-translation-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-weight: 600;
}

.bq-translation-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
}

.bq-translation-field select {
  height: 30px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
}

.bq-translation-failure {
  color: var(--dsw-alias-state-error-primary);
  font-size: 11px;
}

.bq-translation-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}

.bq-translation-start {
  border-color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-base);
  font-weight: 600;
}

.bq-translation-start:hover:not(:disabled) {
  background: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-base);
}

/* A translated text document is one column of paragraphs: it has no page geometry to draw over, and a
   page document draws its translation in place on its own cards. */
.bq-translation-flow {
  width: 100%;
  overflow-anchor: auto;
}

.bq-translation-paragraph {
  margin: 0 0 1.15em;
  color: var(--dsw-alias-label-primary);
  font-size: 13.5px;
  line-height: 1.95;
  white-space: pre-wrap;
}

/* A unit whose translation has not landed shows its own source passage where the translation will go,
   in the body's own size, line height, and paragraph spacing, so the reader never loses the text they
   were reading (D12). The mark saying it is waiting is generated content in the margin: no text node,
   no border, no card. A paragraph without source metadata keeps its line so the column still shows
   where the missing text is. */
.bq-translation-pending {
  position: relative;
  margin: 0 0 1.15em;
  padding-left: 10px;
  border-left: 1px solid var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-secondary);
  font-size: 13.5px;
  line-height: 1.95;
  white-space: pre-wrap;
}

.bq-translation-pending[data-bq-status='failed'] {
  border-left-color: var(--dsw-alias-state-warn-primary);
}

.bq-translation-pending:empty {
  min-height: 1.95em;
}

/* The mark opens a run of waiting paragraphs and reads inline, so a narrow column never clips it. */
.bq-translation-pending[data-bq-pending-mark]::before {
  content: attr(data-bq-pending-mark);
  display: inline;
  margin-right: 6px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  letter-spacing: 0.06em;
  white-space: nowrap;
}

.bq-translation-pending[data-bq-status='failed'][data-bq-pending-mark]::before {
  color: var(--dsw-alias-state-warn-primary);
}

.bq-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.bq-reading-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 300px;
  padding: 8px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-base));
  box-shadow: var(--dsw-shadow-popover, 0 8px 24px rgb(0 0 0 / 18%));
}

.bq-reading-menu .bq-reading-button {
  justify-content: flex-start;
  width: 100%;
  text-align: left;
}

.bq-reading-menu-form {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-bottom: 6px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
}

.bq-reading-menu-address {
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bq-reading-menu-hint {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
}

.bq-reading-menu-report {
  padding: 2px 4px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
}

.bq-reading-menu-report[role='alert'] {
  color: var(--dsw-alias-state-error-primary);
}

/* The PDF controls live in the reading header row; the groups keep their own frame. */
.bq-reading-header .bq-pdf-toolbar {
  flex-wrap: nowrap;
  padding: 0;
  border: 0;
  background: transparent;
  gap: 6px;
}

.bq-reading-header .bq-pdf-text-toggle {
  margin-left: 0;
}

.bq-reading-path-input {
  box-sizing: border-box;
  min-width: 220px;
  padding: 4px 8px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
}

.bq-reading-button {
  padding: 4px 8px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  cursor: pointer;
}

@media (hover: hover) {
  .bq-reading-button:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.bq-reading-button:disabled {
  color: var(--dsw-alias-label-tertiary);
  cursor: default;
}

.bq-reading-surface {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

.bq-reading-body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 12px 40px 32px 16px;
  overflow: auto;
  /* Page geometry the two language layers share: the gap between pages, and the width a page takes when
     nothing measures it. The original layer's page cards and the translated layer's page sheets both read
     these, so a layer switch keeps one page rhythm (invariant 1). */
  --bq-page-gap: 30px;
  --bq-page-column-width: 820px;
}

.bq-reading-text {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.bq-reading-notice {
  display: block;
  padding: 6px 12px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
}

.bq-reading-failure {
  display: block;
  margin: 12px 16px;
  color: var(--dsw-alias-state-error-primary);
}

.bq-reading-idle {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 48px 16px;
}

.bq-reading-open-file {
  padding: 6px 14px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}

.bq-reading-detail {
  display: flex;
  flex: 0 0 var(--bq-reading-detail-width, 47%);
  flex-direction: column;
  min-width: 320px;
  min-height: 0;
  max-width: calc(100% - 400px);
  border-left: 0;
}

.bq-reading-resizer {
  position: relative;
  z-index: 2;
  flex: none;
  width: 7px;
  margin: 0 -3px;
  cursor: col-resize;
  touch-action: none;
}

.bq-reading-resizer::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 3px;
  width: 1px;
  background: var(--dsw-alias-border-l4);
}

.bq-reading-resizer:hover::before,
.bq-reading-resizer:focus-visible::before {
  background: var(--dsw-alias-state-business-primary);
}

.bq-reading-resizer:focus-visible {
  outline: none;
}

/* The corner is a measurement, not a layout rule: the reading view places the popup beside the fragment
   it quotes, so this rule declares the box and the surface declares where it goes. The session surface
   keeps its own corner below. */
.bq-selection-popup {
  position: fixed;
  z-index: 20;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 320px;
  gap: 8px;
  padding: 10px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-base));
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-shadow-popover, 0 8px 24px rgb(0 0 0 / 18%));
  font-size: 12px;
}

.bq-session-selection .bq-selection-popup {
  right: 24px;
  bottom: 120px;
}

.bq-selection-quote {
  max-height: 6em;
  overflow: auto;
  padding-left: 8px;
  border-left: 2px solid var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

/* The layer the fragment came from: a quiet badge above the quote, so the quotation's origin is read
   before its text. */
.bq-selection-layer {
  align-self: flex-start;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  white-space: nowrap;
}

.bq-selection-input {
  box-sizing: border-box;
  width: 100%;
  padding: 4px 8px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
}

.bq-selection-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}

.bq-selection-failure {
  color: var(--dsw-alias-state-error-primary);
}

.bq-lineage-page {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

.bq-lineage-page[hidden] {
  display: none;
}

/* Quoted document text is set in a book face so the source voice reads apart from the UI and the
   agent; everything else keeps the dsh sans. The stack prefers faces shipped by macOS, then a Chinese
   serif for CJK fragments, then Georgia and the generic serif. */
.bq-lineage,
.bq-quotefork,
.bq-sourcepin {
  --bq-quote-font: "Iowan Old Style", "Palatino Linotype", "Songti SC", Georgia, serif;
}

.bq-lineage {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  font-size: 12px;
}

.bq-lineage-tabs {
  display: flex;
  flex: none;
  gap: 2px;
  padding: 6px 10px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
}

.bq-lineage-tab {
  padding: 4px 8px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  cursor: pointer;
}

.bq-lineage-tab[aria-selected='true'] {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}

.bq-lineage-tree {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  overflow: auto;
}

.bq-lineage-tree .bq-lineage-rows {
  flex: 0 0 auto;
  overflow: visible;
}

.bq-lineage-node {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.bq-lineage-disclosure {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  flex: none;
}

.bq-lineage-disclosure .bq-reading-button {
  width: 22px;
  padding: 0;
  font-size: 11px;
}

.bq-lineage-node > .bq-reading-button {
  min-width: 0;
  overflow: hidden;
}

.bq-lineage-row[data-bq-lineage-openable] {
  cursor: pointer;
}

.bq-lineage-row[data-bq-lineage-focused] {
  background: var(--dsw-alias-interactive-bg-hover);
}

/* The current node is a bookmark, not another selected row: a quiet tint, a leading rule, and the
   accent on its title, so the reader finds their place without reading the hint. */
.bq-lineage-row[aria-current='true'] {
  background: color-mix(in oklab, var(--dsw-alias-state-business-primary) 6%, transparent);
  box-shadow: inset 2px 0 0 var(--dsw-alias-state-business-primary);
}

.bq-lineage-row[aria-current='true'] .bq-lineage-row-title {
  color: var(--dsw-alias-state-business-primary);
}

.bq-lineage-row[aria-current='true'] .bq-lineage-node .bq-lineage-hint {
  color: var(--dsw-alias-state-business-primary);
}

.bq-lineage-node .bq-lineage-row-title {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bq-lineage-node .bq-lineage-hint {
  flex: none;
  white-space: nowrap;
}

.bq-lineage-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.bq-lineage-tree .bq-lineage-quote {
  overflow: hidden;
  max-height: none;
  font-family: var(--bq-quote-font);
  font-style: italic;
  text-overflow: ellipsis;
  white-space: nowrap;
}


.bq-lineage-header {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
}

.bq-lineage-rows {
  display: flex;
  flex-direction: column;
  min-height: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.bq-lineage-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 8px 12px;
  border: 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
}

.bq-lineage-quote {
  display: block;
  max-height: 4em;
  overflow: auto;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.bq-lineage-row-title {
  display: block;
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}

.bq-lineage-hint {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
}

.bq-lineage-empty,
.bq-lineage-failure {
  display: block;
  padding: 12px;
  color: var(--dsw-alias-label-tertiary);
}

.bq-lineage-failure {
  color: var(--dsw-alias-state-error-primary);
}

.bq-marginalia-rail {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 30px;
  pointer-events: none;
}

.bq-marginalia-marker {
  position: absolute;
  right: 4px;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 1px 4px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-state-business-primary);
  font: inherit;
  font-size: 11px;
  pointer-events: auto;
  cursor: pointer;
}

@media (hover: hover) {
  .bq-marginalia-marker:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.bq-marginalia-marker[aria-current='true'] {
  background: var(--dsw-alias-state-business-tertiary);
}

.bq-marginalia-chips {
  display: none;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 16px 0;
}

.bq-marginalia-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}

.bq-marginalia-chip[aria-current='true'] {
  border-color: var(--dsw-alias-state-business-primary);
  color: var(--dsw-alias-label-primary);
}

.bq-marginalia-count {
  font-variant-numeric: tabular-nums;
}

.bq-marginalia-state {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}

.bq-marginalia-state[data-bq-marginalia-stale] {
  background: var(--dsw-alias-state-warn-primary);
}

.bq-marginalia-state[data-bq-marginalia-tombstone] {
  background: var(--dsw-alias-state-idle-primary);
}

/* The reading column's narrow breakpoint: the rail needs margin the split cannot spare, so the same
   markers become a chip strip above the document. Only the presentation changes. */
@media (max-width: 767px) {
  .bq-marginalia-rail {
    display: none;
  }

  .bq-marginalia-chips {
    display: flex;
  }

  .bq-reading-body {
    padding-right: 16px;
  }
}

.bq-discussion {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

.bq-discussion-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

.bq-quotefork {
  display: block;
  box-sizing: border-box;
  width: 100%;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
}

.bq-quotefork-head {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  white-space: nowrap;
}

.bq-quotefork-head > span {
  flex: none;
}

.bq-quotefork-link {
  min-width: 0;
  overflow: hidden;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-state-business-primary);
  font: inherit;
  text-decoration: underline;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.bq-quotefork-quote {
  display: block;
  max-height: 6em;
  margin-top: 6px;
  padding-left: 10px;
  border-left: 2px solid var(--dsw-alias-state-business-primary);
  overflow: auto;
  color: var(--dsw-alias-label-primary);
  font-family: var(--bq-quote-font);
  font-size: 13px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

::highlight(${FRAGMENT_HIGHLIGHT_NAME}) {
  background-color: var(--dsw-alias-state-business-primary);
  color: var(--dsw-alias-bg-base);
}

/* The PDF reader: a warm desk, paper page cards, and a selectable text layer over the glyphs. Every
   color is a --dsw-* token or a mix of two; the desk borrows the warning hue for warmth, the folio and
   controls borrow the business accent. Shadows use neutral black alpha, as the popover shadow does. */
.bq-reading {
  --bq-pdf-desk: color-mix(in oklab, var(--dsw-alias-bg-subtle) 84%, var(--dsw-alias-state-warn-primary) 16%);
  --bq-pdf-desk-edge: color-mix(in oklab, var(--dsw-alias-border-l4) 55%, var(--dsw-alias-state-warn-primary) 45%);
  --bq-pdf-paper: var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-base));
  --bq-pdf-ink: var(--dsw-alias-label-primary);
  --bq-pdf-accent: var(--dsw-alias-state-business-primary);
  --bq-pdf-accent-soft: color-mix(in oklab, var(--dsw-alias-state-business-primary) 22%, transparent);
  --bq-pdf-sheen: color-mix(in oklab, var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-base)) 78%, var(--dsw-alias-state-business-primary) 22%);
}

.bq-reading-body-pdf {
  padding: 28px 24px 60px;
  background:
    radial-gradient(120% 80% at 50% -10%, color-mix(in oklab, var(--bq-pdf-desk) 82%, var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-base)) 18%), transparent 70%),
    var(--bq-pdf-desk);
  scrollbar-color: var(--bq-pdf-desk-edge) transparent;
  scrollbar-width: thin;
}

.bq-reading-body-pdf::-webkit-scrollbar {
  width: 11px;
  height: 11px;
}

.bq-reading-body-pdf::-webkit-scrollbar-track {
  background: transparent;
}

.bq-reading-body-pdf::-webkit-scrollbar-thumb {
  border: 3px solid transparent;
  border-radius: 999px;
  background: var(--bq-pdf-desk-edge);
  background-clip: content-box;
}

.bq-reading-body-pdf::-webkit-scrollbar-thumb:hover {
  background: color-mix(in oklab, var(--bq-pdf-desk-edge) 60%, var(--bq-pdf-accent) 40%);
  background-clip: content-box;
}

.bq-pdf-pages {
  display: flex;
  flex-direction: column;
  align-items: safe center;
  gap: var(--bq-page-gap);
  min-height: 100%;
}

.bq-pdf-card {
  position: relative;
  flex: 0 0 auto;
  border-radius: 5px;
  background: var(--bq-pdf-paper);
  box-shadow: 0 1px 2px rgb(0 0 0 / 16%), 0 12px 30px rgb(0 0 0 / 16%);
}

.bq-pdf-pages[data-bq-pdf-mode='static'] .bq-pdf-card {
  width: 100%;
  max-width: var(--bq-page-column-width);
}

.bq-pdf-surface {
  position: relative;
  width: 100%;
  overflow: hidden;
  border-radius: 5px;
  background: var(--bq-pdf-paper);
  transform-origin: 0 0;
  outline: 1px solid var(--bq-pdf-desk-edge);
  outline-offset: -1px;
}

.bq-pdf-image {
  display: block;
  max-width: 100%;
  height: auto;
}

/* A page awaiting its raster: a gentle sheen sweeps the paper so the reader sees work, not a blank. */
.bq-pdf-card[data-bq-pdf-status='pending'] .bq-pdf-surface::before {
  position: absolute;
  z-index: 2;
  inset: 0;
  background: linear-gradient(100deg, transparent 30%, var(--bq-pdf-sheen) 50%, transparent 70%);
  background-size: 220% 100%;
  content: '';
  animation: bq-pdf-sheen 1.5s ease-in-out infinite;
  pointer-events: none;
}

@keyframes bq-pdf-sheen {
  from { background-position: 180% 0; }
  to { background-position: -80% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .bq-pdf-card[data-bq-pdf-status='pending'] .bq-pdf-surface::before {
    animation: none;
    opacity: 0.4;
  }
}

.bq-inplace-layer {
  position: absolute;
  inset: 0;
  z-index: 2;
  /* The box spans the page so blocks can sit anywhere in it, but it is shape, not content: a kept
     paragraph's original words stay selectable under it, and only the drawn translation takes pointers. */
  pointer-events: none;
}

/* Source slices share the layer's DOM order so mixed original/translated text keeps one reading order. */
.bq-inplace-layer .bq-pdf-text-plain {
  pointer-events: auto;
}

.bq-inplace-source-slice {
  position: absolute;
  left: 0;
  right: 0;
}

.bq-inplace-block {
  position: absolute;
  margin: 0;
  z-index: 1;
}

.bq-inplace-patch {
  position: absolute;
  z-index: 0;
  background: var(--bq-pdf-paper);
  pointer-events: auto;
}

.bq-inplace-seam {
  position: absolute;
  z-index: 0;
  pointer-events: auto;
}

.bq-inplace-text {
  position: absolute;
  z-index: 1;
  inset: 0;
  margin: 0;
  color: var(--dsw-alias-label-primary);
  pointer-events: none;
}

/* One translated line, set in the original line's box: its width, height, type size, and font family are
   the original's, and only the words are the translation's. */
.bq-inplace-line {
  position: absolute;
  white-space: pre;
  overflow: hidden;
  pointer-events: auto;
}

.bq-inplace-waiting {
  position: absolute;
  top: 0;
  left: 0;
}

.bq-inplace-waiting::before {
  content: attr(data-bq-mark);
  color: var(--dsw-alias-state-warn-primary);
  font-size: 10px;
}

.bq-pdf-failed {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 0.5px solid var(--bq-pdf-desk-edge);
  border-radius: 50%;
  background: var(--bq-pdf-paper);
  color: var(--dsw-alias-state-warn-primary);
}

/* The selectable overlay. The plain block carries the projection before a layer is laid out; the host
   carries PDF.js's positioned runs after. Both hold exactly the page's extracted text. */
.bq-pdf-text {
  position: absolute;
  inset: 0;
  overflow: hidden;
  line-height: 1;
  letter-spacing: normal;
  word-spacing: normal;
  text-align: initial;
  transform-origin: 0 0;
  --user-unit: 1;
  --total-scale-factor: calc(var(--scale-factor) * var(--user-unit));
  --scale-round-x: 1px;
  --scale-round-y: 1px;
}

.bq-pdf-text-plain {
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  margin: 0;
  padding: 9% 8%;
  color: var(--bq-pdf-ink);
  font: inherit;
  font-size: calc(var(--bq-pdf-base-width) / 46);
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.bq-pdf-card[data-bq-pdf-ink='paper'] .bq-pdf-text-plain {
  color: transparent;
}

.bq-pdf-text-host {
  position: absolute;
  top: 0;
  left: 0;
  overflow: clip;
  transform-origin: 0 0;
  --min-font-size: 1;
  --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size));
  --min-font-size-inv: calc(1 / var(--min-font-size));
}

.bq-pdf-text-host[data-main-rotation='90'] { transform: rotate(90deg) translateY(-100%); }
.bq-pdf-text-host[data-main-rotation='180'] { transform: rotate(180deg) translate(-100%, -100%); }
.bq-pdf-text-host[data-main-rotation='270'] { transform: rotate(270deg) translateX(-100%); }

.bq-pdf-text-host span,
.bq-pdf-text-host br {
  position: absolute;
  color: transparent;
  white-space: pre;
  cursor: text;
  transform-origin: 0% 0%;
  -webkit-user-select: text;
  user-select: text;
}

.bq-pdf-text-host > span,
.bq-pdf-text-host .markedContent span:not(.markedContent) {
  z-index: 1;
  --font-height: 0;
  font-size: calc(var(--text-scale-factor) * var(--font-height));
  --scale-x: 1;
  --rotate: 0deg;
  transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv));
}

.bq-pdf-text-host .markedContent {
  display: contents;
}

.bq-pdf-text ::selection {
  background: var(--bq-pdf-accent-soft);
  color: transparent;
}

/* The reader toolbar: chrome above the measured body, grouped navigation, zoom, and the text layer. */
.bq-pdf-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
  background: var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-base));
}

.bq-pdf-toolbar-group {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  background: color-mix(in oklab, var(--dsw-alias-bg-subtle) 70%, transparent);
}

.bq-pdf-tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: 26px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}

.bq-pdf-tool:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--bq-pdf-accent));
  outline-offset: 1px;
}

@media (hover: hover) {
  .bq-pdf-tool:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.bq-pdf-tool:disabled {
  color: var(--dsw-alias-label-tertiary);
  cursor: default;
  opacity: 0.5;
}

.bq-pdf-pager {
  display: flex;
  align-items: center;
  gap: 4px;
}

.bq-pdf-page-input {
  box-sizing: border-box;
  width: 46px;
  padding: 2px 4px;
  border: 0.5px solid transparent;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.bq-pdf-page-input:hover {
  border-color: var(--dsw-alias-border-l4);
}

.bq-pdf-page-input:focus {
  border-color: var(--bq-pdf-accent);
  outline: none;
}

.bq-pdf-page-count {
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.bq-pdf-zoom {
  min-width: 48px;
  padding: 2px 6px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

@media (hover: hover) {
  .bq-pdf-zoom:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.bq-pdf-zoom:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--bq-pdf-accent));
  outline-offset: 1px;
}

.bq-pdf-text-toggle {
  width: auto;
  padding: 0 8px;
  margin-left: auto;
  border: 0.5px solid var(--dsw-alias-border-l4);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
}

.bq-pdf-text-toggle[aria-pressed='true'] {
  border-color: color-mix(in oklab, var(--bq-pdf-accent) 50%, var(--dsw-alias-border-l4));
  background: var(--bq-pdf-accent-soft);
  color: var(--dsw-alias-label-primary);
}

@media (max-width: 767px) {
  .bq-pdf-text-toggle-label {
    display: none;
  }

  .bq-pdf-text-toggle {
    width: 26px;
    padding: 0;
  }

  .bq-reading-body-pdf {
    padding: 18px 12px 48px;
  }
}
`

/**
 * Install the interaction stylesheet unless another instance already owns it.
 * @returns a disposer that removes only the stylesheet this call created.
 */
export function installInteractionStyles(): () => void {
  if (typeof document === 'undefined') return () => undefined
  if (document.getElementById(STYLE_ID) !== null) return () => undefined
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.append(style)
  return () => { style.remove() }
}
