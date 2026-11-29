/**
 * The mindmap drawing: one lineage tree laid out by tidy-tree coordinates, drawn on a canvas the
 * header zooms.
 *
 * Positions and connectors come from the pure layout, so the drawing carries no layout arithmetic of
 * its own. A session node opens its session; a tombstoned session and the document root render
 * without that capability — the first because the session is gone, the second because a document is
 * not a conversation. The drawing states each of those conditions on the card itself: the quote
 * excerpt the fork was made from, the tombstone, and the session the overlay was opened on.
 * @module src/client/mindmap/MindmapGraph
 */
import { useMemo, type ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { MindmapNodeView, MindmapTreeView } from './forest-view.ts'
import type { NS } from './locales.ts'
import {
  layoutStrictTree,
  StrictTreeLayoutError,
  type TidyTreeConnector,
  type TidyTreeMetrics,
  type TidyTreePosition,
} from './tidy-tree.ts'
import type { ZoomBox } from './zoom.ts'

/**
 * Box and gap sizes the coordinates are expressed in. The node box's CSS width range matches
 * {@link MINDMAP_METRICS}, so a rendered node sits where the layout put it.
 */
export const MINDMAP_METRICS: TidyTreeMetrics = { nodeWidth: 168, nodeHeight: 44, gapX: 28, gapY: 64 }

/** One positioned vertex: where the layout put it, and which tree node it draws. */
interface DrawnNode extends TidyTreePosition {
  readonly node: MindmapNodeView
}

/** What one tree's drawing resolved to: the drawing, or why it has none. */
type GraphDrawing =
  | {
    readonly ok: true
    readonly nodes: readonly DrawnNode[]
    readonly connectors: readonly TidyTreeConnector[]
    readonly width: number
    readonly height: number
  }
  | { readonly ok: false; readonly code: string }

/** What the graph renders and reports. */
export interface MindmapGraphProps {
  /** The tree to draw. */
  readonly tree: MindmapTreeView
  /** Scale the drawing is shown at; 1 draws it at the layout's own size. */
  readonly scale: number
  /** Quote excerpt of the fork that created each node, by node id. */
  readonly excerpts: ReadonlyMap<string, string>
  /** Session currently open, marked as such in the drawing; undefined when none is. */
  readonly currentSessionId?: SessionId | undefined
  /**
   * Enter the session one node stands for.
   * @param sessionId - session identity of the clicked node.
   */
  readonly enterSession: (sessionId: string) => void
  readonly t: TranslateNS<typeof NS>
}

/**
 * Measure one tree's drawing.
 *
 * The extent is the layout's own, so a fit computed from it is computed from the boxes actually
 * drawn; a tree that cannot be drawn has none.
 * @param tree - the tree to measure.
 * @returns the drawing's layout extent, or undefined when the tree has no drawing.
 */
export function measureTree(tree: MindmapTreeView): ZoomBox | undefined {
  const drawing = draw(tree)
  return drawing.ok ? { width: drawing.width, height: drawing.height } : undefined
}

/**
 * Draw one lineage tree.
 *
 * A tree that cannot be drawn is reported instead of rendered: the bridge is a file on disk, and a
 * corrupt-but-parseable one must not take the panel down with a render-time throw.
 * @param props - the tree, the scale it is shown at, its excerpts, the current session, the session
 * callback, and copy.
 * @returns the positioned nodes and their connectors, and the scroll extent of the scaled drawing.
 */
export function MindmapGraph({
  tree, scale, excerpts, currentSessionId, enterSession, t,
}: MindmapGraphProps): ReactNode {
  const drawing = useMemo<GraphDrawing>(() => draw(tree), [tree])
  const stale = useMemo(
    () => new Set(tree.links.filter(link => link.stale).map(link => `${String(link.from)}->${link.to}`)),
    [tree],
  )

  if (!drawing.ok) {
    return <p className="bq-mindmap-failure" role="alert">{t('mindmap.failure.tree', { code: drawing.code })}</p>
  }

  return (
    // The stage carries the scaled extent, so the scrolling viewport pans the drawing instead of
    // clipping it: a transform leaves the layout box at its natural size.
    <div
      className="bq-mindmap-stage"
      style={{ width: `${drawing.width * scale}px`, height: `${drawing.height * scale}px` }}
    >
      <div
        className="bq-mindmap-canvas"
        data-tree={String(tree.rootDocumentId)}
        style={{
          width: `${drawing.width}px`,
          height: `${drawing.height}px`,
          transform: `scale(${scale})`,
        }}
      >
        <svg className="bq-mindmap-connectors" width={drawing.width} height={drawing.height} aria-hidden="true">
          {drawing.connectors.map(connector => {
            const key = `${connector.from}->${connector.to}`
            const isStale = stale.has(key)
            return (
              <polyline
                key={key}
                className="bq-mindmap-connector"
                data-stale={isStale ? '' : undefined}
                points={connector.points.map(point => `${point.x},${point.y}`).join(' ')}
              >
                {isStale ? <title>{t('mindmap.edge.stale')}</title> : null}
              </polyline>
            )
          })}
        </svg>
        {drawing.nodes.map(({ node, ...position }) => {
          const excerpt = excerpts.get(position.id)
          const current = currentSessionId !== undefined && position.id === String(currentSessionId)
          return (
            <button
              key={position.id}
              type="button"
              className="bq-mindmap-node"
              data-kind={node.kind}
              data-tombstone={node.tombstone ? '' : undefined}
              data-current={current ? '' : undefined}
              aria-current={current ? 'true' : undefined}
              data-node={position.id}
              disabled={!node.openable}
              style={{ left: `${position.x}px`, top: `${position.y}px` }}
              onClick={() => { if (node.openable) enterSession(position.id) }}
            >
              <span className="bq-mindmap-node-title">{node.title}</span>
              {excerpt === undefined ? null : <span className="bq-mindmap-node-excerpt">{excerpt}</span>}
              {node.tombstone
                ? <span className="bq-mindmap-node-note">{t('mindmap.node.tombstone')}</span>
                : current ? <span className="bq-mindmap-node-note">{t('mindmap.node.current')}</span> : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Lay one tree out and pair every position with the vertex it draws.
 *
 * The layout positions exactly the nodes it was given, so a position without a vertex means one of
 * the two contradicts the tree, which is reported as a tree that cannot be drawn.
 * @param tree - the tree to draw.
 * @returns the drawing, or why the tree has none.
 */
function draw(tree: MindmapTreeView): GraphDrawing {
  let layout
  try {
    layout = layoutStrictTree({
      nodes: tree.nodes.map(node => ({ id: String(node.id) })),
      links: tree.links.map(link => ({ from: String(link.from), to: link.to })),
      metrics: MINDMAP_METRICS,
    })
  } catch (cause) {
    if (cause instanceof StrictTreeLayoutError) return { ok: false, code: cause.code }
    throw cause
  }
  const vertices = new Map(tree.nodes.map(node => [String(node.id), node]))
  const nodes: DrawnNode[] = []
  for (const position of layout.nodes) {
    const node = vertices.get(position.id)
    if (node === undefined) return { ok: false, code: 'undeclared-node' }
    nodes.push({ ...position, node })
  }
  return { ok: true, nodes, connectors: layout.connectors, width: layout.width, height: layout.height }
}
