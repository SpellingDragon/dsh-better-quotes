/**
 * Pure projection of one lineage bridge forest into the mindmap's left-list rows and per-tree graph
 * view models.
 *
 * No I/O, no subscription, no ctx: the bridge read face arrives as an argument and session display
 * titles arrive as a lookup, so projecting the same bridge twice yields the same view.
 * @module src/client/mindmap/forest-view
 */
import type { NodeId, NodeKind, RootDocumentId } from '../../lineage/types.ts'
import type { LineageBridgeTree, LineageBridgeView } from '../lineage-bridge.ts'

/**
 * Session display title of the live session catalog, keyed by session id.
 * @param sessionId - id of the session whose title is wanted.
 */
export type SessionDisplayTitle = (sessionId: string) => string

/** One vertex of a rendered lineage tree. */
export interface MindmapNodeView {
  readonly id: NodeId
  readonly kind: NodeKind
  /** Node label: the bridge title, else the document name, else the session display title. */
  readonly title: string
  /** Set when the session was deleted: its quote snapshot survives and it cannot be entered. */
  readonly tombstone: boolean
  /** Whether a click enters a session; false for a document node and for a tombstone. */
  readonly openable: boolean
}

/** One quote-fork of a rendered lineage tree: a parent node and the child session it forked. */
export interface MindmapLinkView {
  readonly from: NodeId
  readonly to: string
  /** Set when the anchor can no longer be located: the relation stays, the position is unknown. */
  readonly stale: boolean
}

/** One lineage tree as the mindmap renders it: its left-list row plus its graph. */
export interface MindmapTreeView {
  readonly rootDocumentId: RootDocumentId
  /** Row label: the basename of the root document path. */
  readonly name: string
  /** Node count of the tree, the document root included. */
  readonly nodeCount: number
  /** Vertices, ordered by node id. */
  readonly nodes: readonly MindmapNodeView[]
  /** Quote-forks in the order the bridge carries them: capture instant, then child order. */
  readonly links: readonly MindmapLinkView[]
}

/**
 * Project one bridge forest into the mindmap view.
 *
 * Trees are ordered by root document id and vertices by node id, so a row never moves between two
 * projections of the same bridge. Links keep the bridge order: the bridge carries no `createdAt`,
 * and its order is already capture instant then child order, which is what sibling placement reads.
 * @param view - bridge read face; its `forest()` supplies the trees it ordered by root id.
 * @param displayTitle - session display title lookup for the nodes the bridge left untitled.
 * @returns one view per root document, ordered by root document id; empty for an empty forest.
 */
export function projectForest(
  view: LineageBridgeView,
  displayTitle: SessionDisplayTitle,
): readonly MindmapTreeView[] {
  return view
    .forest()
    .map(tree => projectTree(tree, displayTitle))
    .sort((left, right) => compare(String(left.rootDocumentId), String(right.rootDocumentId)))
}

function projectTree(tree: LineageBridgeTree, displayTitle: SessionDisplayTitle): MindmapTreeView {
  const name = documentName(tree.root.path)
  return {
    rootDocumentId: tree.root.id,
    name,
    nodeCount: tree.nodes.length,
    nodes: tree.nodes
      .map(node => ({
        id: node.id,
        kind: node.kind,
        title: node.title ?? (node.kind === 'document' ? name : displayTitle(String(node.id))),
        tombstone: node.tombstone === true,
        openable: node.kind === 'session' && node.tombstone !== true,
      }))
      .sort((left, right) => compare(String(left.id), String(right.id))),
    links: tree.edges.map(edge => ({
      from: edge.parentNode.id,
      to: edge.childSessionId,
      stale: edge.stale === true,
    })),
  }
}

/**
 * Basename of a document path.
 *
 * Document paths are normalized absolute paths with `/` separators, so the last segment is the name.
 * @param path - normalized path of a root document.
 * @returns the final segment.
 */
function documentName(path: string): string {
  const separator = path.lastIndexOf('/')
  return separator === -1 ? path : path.slice(separator + 1)
}

function compare(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
