/**
 * Share viewer stylesheet: the main-panel split, its tree rows and graph, the read-only banner, and the
 * reading pane.
 *
 * Class names carry the `bq-share-` prefix and every visual value is a `--dsw-*` token, so the panel follows
 * the active theme. The node box matches the mindmap's layout metrics, which is what lets the shared
 * tidy-tree coordinates land on the drawn boxes.
 * @module src/client/share/styles
 */
import { MINDMAP_METRICS } from '../mindmap/MindmapGraph.tsx'

const STYLE_ID = 'dsh-better-quotes-share-styles'

const CSS = `
.bq-share-panel {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
}

.bq-share-header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--dsw-alias-line-subtle);
}

.bq-share-title {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bq-share-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
}

.bq-share-banner {
  flex: none;
  margin: 8px 12px 0;
  padding: 6px 8px;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-subtle);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}

.bq-share-failure {
  margin: 12px;
  color: var(--dsw-alias-label-danger);
}

.bq-share-notice,
.bq-share-empty {
  margin: 12px;
  color: var(--dsw-alias-label-secondary);
}

.bq-share-split {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
}

.bq-share-sidebar {
  display: flex;
  flex: none;
  flex-direction: column;
  width: 220px;
  min-height: 0;
  padding: 8px;
  overflow: auto;
  border-right: 1px solid var(--dsw-alias-line-subtle);
}

.bq-share-open {
  display: inline-flex;
  align-items: center;
  padding: 2px 6px;
  border-radius: var(--dsw-radius-sm);
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}

.bq-share-open input {
  display: none;
}

.bq-share-trees {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.bq-share-tree {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.bq-share-tree:hover {
  background: var(--dsw-alias-bg-subtle);
}

.bq-share-tree[data-selected] {
  background: var(--dsw-alias-bg-subtle);
  color: var(--dsw-alias-label-primary);
}

.bq-share-tree-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bq-share-tree-count {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
}

.bq-share-canvas-pane {
  flex: 1 1 auto;
  min-width: 0;
  overflow: auto;
  padding: 12px;
}

.bq-share-canvas {
  position: relative;
}

.bq-share-connectors {
  position: absolute;
  inset: 0;
}

.bq-share-connector {
  fill: none;
  stroke: var(--dsw-alias-line-subtle);
  stroke-width: 1;
}

.bq-share-connector[data-stale] {
  stroke-dasharray: 4 3;
}

.bq-share-node {
  position: absolute;
  display: flex;
  flex-direction: column;
  gap: 2px;
  box-sizing: border-box;
  width: ${String(MINDMAP_METRICS.nodeWidth)}px;
  height: ${String(MINDMAP_METRICS.nodeHeight)}px;
  transform: translate(-50%, -50%);
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-line-subtle);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-base);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.bq-share-node[data-kind='document'] {
  border-color: var(--dsw-alias-state-business-primary);
}

.bq-share-node[data-tombstone],
.bq-share-node:disabled {
  cursor: default;
  opacity: 0.6;
}

.bq-share-node-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
}

.bq-share-node-note {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
}

.bq-share-detached {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.bq-share-node-detached {
  position: static;
  transform: none;
}

.bq-share-reading {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  padding: 12px;
}

.bq-share-message {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.bq-share-message-role {
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  text-transform: uppercase;
}

.bq-share-quote {
  margin: 0;
  padding: 6px 8px;
  border-left: 2px solid var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-bg-subtle);
  color: var(--dsw-alias-label-secondary);
}

.bq-share-media {
  max-width: 100%;
  border-radius: var(--dsw-radius-sm);
}

.bq-share-events {
  margin-top: 12px;
  color: var(--dsw-alias-label-secondary);
}

.bq-share-event-row {
  font-family: var(--dsw-font-family-mono, monospace);
  font-size: 11px;
  word-break: break-all;
}

.bq-share-document-status {
  margin-top: 12px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
`

/**
 * Install the viewer stylesheet once per plugin lifetime.
 * @returns the disposer removing the stylesheet.
 */
export function installShareStyles(): () => void {
  const existing = document.getElementById(STYLE_ID)
  if (existing !== null) return () => undefined
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.append(style)
  return () => {
    style.remove()
  }
}
