/**
 * Mindmap stylesheet: the navigation overlay card, the summon action at the sidebar foot, and the
 * content's header chrome and graph canvas, installed once per browser plugin lifetime.
 *
 * Class names carry the `bq-mindmap-` prefix and every visual value is a `--dsw-*` token, so the
 * overlay follows the active theme. The canvas is the panel's surface: the header holds the chrome and
 * the drawing fills the rest, so the content never writes into the global right column.
 * @module src/client/mindmap/styles
 */

const STYLE_ID = 'dsh-better-quotes-mindmap-styles'

const CSS = `
.bq-mindmap-overlay {
  box-sizing: border-box;
  width: min(1120px, 94vw);
  height: min(660px, 88vh);
  padding: 0;
  overflow: hidden;
}

.bq-mindmap-overlay > .bq-mindmap-panel {
  flex: 1 1 auto;
  min-height: 0;
}

.bq-mindmap-summon {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.bq-mindmap-summon[data-wide] {
  flex: 1 1 auto;
  min-width: 0;
}

.bq-mindmap-summon:not([data-wide]) {
  justify-content: center;
  padding: 4px;
}

.bq-mindmap-summon:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.bq-mindmap-summon-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bq-mindmap-panel {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
}

.bq-mindmap-header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
}

.bq-mindmap-title {
  flex: none;
  margin: 0;
  font-size: 13px;
  font-weight: 500;
}

.bq-mindmap-document {
  display: flex;
  flex: 0 1 auto;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  padding-left: 8px;
  border-left: 0.5px solid var(--dsw-alias-border-l4);
}

.bq-mindmap-document-name {
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bq-mindmap-document-count {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  white-space: nowrap;
}

.bq-mindmap-selector {
  flex: none;
  max-width: 180px;
  padding: 2px 6px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-base));
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
}

.bq-mindmap-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.bq-mindmap-zoom {
  display: flex;
  align-items: center;
  gap: 2px;
}

.bq-mindmap-zoom-value {
  min-width: 38px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.bq-mindmap-analysis {
  display: flex;
  align-items: center;
  gap: 8px;
}

.bq-mindmap-viewport {
  flex: 1 1 auto;
  box-sizing: border-box;
  min-height: 0;
  padding: 20px;
  overflow: auto;
  overscroll-behavior: contain;
  background-image: radial-gradient(var(--dsw-alias-line-subtle) 1px, transparent 1px);
  background-size: 16px 16px;
}

.bq-mindmap-stage {
  position: relative;
}

.bq-mindmap-canvas {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: top left;
}

.bq-mindmap-connectors {
  position: absolute;
  inset: 0;
  overflow: visible;
  pointer-events: none;
}

.bq-mindmap-connector {
  fill: none;
  stroke: var(--dsw-alias-border-l3);
  stroke-width: 1.5;
}

.bq-mindmap-connector[data-stale] {
  stroke: var(--dsw-alias-label-tertiary);
  stroke-dasharray: 4 4;
}

.bq-mindmap-node {
  position: absolute;
  box-sizing: border-box;
  width: 168px;
  padding: 5px 10px 6px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-base));
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  text-align: left;
  overflow-wrap: anywhere;
  transform: translate(-50%, -50%);
  cursor: pointer;
}

.bq-mindmap-node[data-kind='document'] {
  border-color: var(--dsw-alias-label-tertiary);
  font-weight: 500;
}

/* The session the overlay was opened on: an accent outline, so it reads at any zoom. */
.bq-mindmap-node[data-current] {
  border-color: var(--dsw-alias-state-business-primary);
  box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary);
}

.bq-mindmap-node[data-tombstone] {
  border-style: dashed;
  border-color: var(--dsw-alias-label-tertiary);
}

.bq-mindmap-node:disabled {
  color: var(--dsw-alias-label-tertiary);
  cursor: default;
}

.bq-mindmap-node:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.bq-mindmap-node-title {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bq-mindmap-node-excerpt {
  display: block;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bq-mindmap-node-note {
  display: block;
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  font-weight: 400;
  line-height: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (hover: hover) {
  .bq-mindmap-node:enabled:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }

  .bq-mindmap-summon:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}

.bq-mindmap-notice,
.bq-mindmap-empty {
  margin: 0;
  padding: 4px 12px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}

.bq-mindmap-failure {
  margin: 0;
  padding: 4px 12px 8px;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
}

.bq-mindmap-status {
  margin: 0;
  color: var(--dsw-alias-state-success-primary);
  font-size: 12px;
}
`

/**
 * Install the mindmap stylesheet unless another instance already owns it.
 * @returns a disposer that removes only the stylesheet this call created.
 */
export function installMindmapStyles(): () => void {
  if (typeof document === 'undefined') return () => undefined
  if (document.getElementById(STYLE_ID) !== null) return () => undefined
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.append(style)
  return () => { style.remove() }
}
