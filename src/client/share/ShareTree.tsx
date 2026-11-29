/**
 * The share panel's left column and graph: one row per packaged document and the selected tree drawn from
 * the shared tidy-tree coordinates.
 *
 * Navigation is the viewer's own: a document root opens the packaged document, a session node opens the
 * packaged transcript, and a tombstone node opens nothing. No node reaches a local session.
 * @module src/client/share/ShareTree
 */
import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { RootDocumentId } from '../../lineage/types.ts'
import type { MindmapTreeView } from '../mindmap/forest-view.ts'
import type { NS } from './locales.ts'
import { shareLayout } from './share-view.ts'

/** What the tree list and graph render and report. */
export interface ShareTreeProps {
  /** Packaged trees, in root document order. */
  readonly trees: readonly MindmapTreeView[]
  /** Tree whose graph is drawn. */
  readonly selected: RootDocumentId | undefined
  /**
   * Choose the tree to draw.
   * @param rootDocumentId - tree key of the chosen row.
   */
  readonly selectRoot: (rootDocumentId: RootDocumentId) => void
  /**
   * Open one packaged node.
   * @param nodeId - node id inside the selected tree.
   * @param kind - whether the node is the document root or a session.
   */
  readonly openNode: (nodeId: string, kind: 'document' | 'session') => void
  readonly t: TranslateNS<typeof NS>
}

/**
 * Render the packaged document list and the selected tree.
 * @param props - trees, the current choice, the navigation callbacks, and copy.
 * @returns the list and graph.
 */
export function ShareTree({ trees, selected, selectRoot, openNode, t }: ShareTreeProps): ReactNode {
  const tree = trees.find(candidate => candidate.rootDocumentId === selected) ?? trees[0]
  return (
    <div className="bq-share-split">
      <div className="bq-share-sidebar">
        <ul className="bq-share-trees" aria-label={t('share.tree.label')}>
          {trees.map(candidate => (
            <li key={String(candidate.rootDocumentId)}>
              <button
                type="button"
                className="bq-share-tree"
                data-selected={candidate.rootDocumentId === selected ? '' : undefined}
                aria-current={candidate.rootDocumentId === selected ? 'true' : undefined}
                onClick={() => { selectRoot(candidate.rootDocumentId) }}
              >
                <span className="bq-share-tree-name">{candidate.name}</span>
                <span className="bq-share-tree-count">{t('share.tree.nodes', { count: candidate.nodeCount })}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="bq-share-canvas-pane">
        {tree === undefined ? null : <ShareGraph tree={tree} openNode={openNode} t={t} />}
      </div>
    </div>
  )
}

/**
 * Draw one packaged tree.
 * @param props - the tree, the node callback, and copy.
 * @returns the positioned nodes and their connectors, or why the tree cannot be drawn.
 */
function ShareGraph({ tree, openNode, t }: Omit<ShareTreeProps, 'trees' | 'selected' | 'selectRoot'> & { readonly tree: MindmapTreeView }): ReactNode {
  const drawing = shareLayout(tree)
  if (!drawing.ok) return <p className="bq-share-failure" role="alert">{t('share.failure.load', { code: drawing.code, message: tree.name })}</p>
  const stale = new Set(tree.links.filter(link => link.stale).map(link => `${String(link.from)}->${link.to}`))
  const vertices = new Map(tree.nodes.map(node => [String(node.id), node]))
  return (
    <>
      <div
        className="bq-share-canvas"
        data-tree={String(tree.rootDocumentId)}
        style={{ width: `${drawing.layout.width}px`, height: `${drawing.layout.height}px` }}
      >
        <svg className="bq-share-connectors" width={drawing.layout.width} height={drawing.layout.height} aria-hidden="true">
          {drawing.layout.connectors.map(connector => (
            <polyline
              key={`${connector.from}->${connector.to}`}
              className="bq-share-connector"
              data-stale={stale.has(`${connector.from}->${connector.to}`) ? '' : undefined}
              points={connector.points.map(point => `${point.x},${point.y}`).join(' ')}
            />
          ))}
        </svg>
        {drawing.layout.nodes.map(position => {
          const node = vertices.get(position.id)
          if (node === undefined) return null
          return (
            <button
              key={position.id}
              type="button"
              className="bq-share-node"
              data-kind={node.kind}
              data-node={position.id}
              data-tombstone={node.tombstone ? '' : undefined}
              disabled={node.tombstone}
              style={{ left: `${position.x}px`, top: `${position.y}px` }}
              onClick={() => { if (!node.tombstone) openNode(position.id, node.kind) }}
            >
              <span className="bq-share-node-title">{node.title}</span>
              {node.tombstone ? <span className="bq-share-node-note">{t('share.node.tombstone')}</span> : null}
            </button>
          )
        })}
      </div>
      {drawing.detached.length === 0 ? null : (
        <ul className="bq-share-detached" aria-label={t('share.tree.detached')}>
          {drawing.detached.map(node => (
            <li key={String(node.id)}>
              <button
                type="button"
                className="bq-share-node bq-share-node-detached"
                data-kind={node.kind}
                data-node={String(node.id)}
                data-detached=""
                data-tombstone={node.tombstone ? '' : undefined}
                disabled={node.tombstone}
                onClick={() => { if (!node.tombstone) openNode(String(node.id), node.kind) }}
              >
                <span className="bq-share-node-title">{node.title}</span>
                <span className="bq-share-node-note">{t('share.node.detached')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
