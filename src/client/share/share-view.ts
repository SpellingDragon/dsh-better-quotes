/**
 * Projection of a packaged lineage snapshot into the mindmap's own view models, and of one packaged
 * document into its quote locations.
 *
 * The forest mapping and the layout are the mindmap's: the snapshot forest is read through the same pure
 * bridge read face the live mindmap reads, and the tidy-tree layout places the nodes. What this module adds
 * is only what the viewer's navigation needs — a document's quote cards located in its packaged text — so
 * there is no second layout and no second forest mapping.
 * @module src/client/share/share-view
 */
import { contentHashDrifted, reanchorDocument, type AnchorLocation } from '../../lineage/anchor.ts'
import type { DocumentAnchor, LineageDocumentEdge, LineageSnapshot, RootDocumentId } from '../../lineage/types.ts'
import { bridgeView } from '../lineage-bridge.ts'
import { projectForest, type MindmapNodeView, type MindmapTreeView } from '../mindmap/forest-view.ts'
import { MINDMAP_METRICS } from '../mindmap/MindmapGraph.tsx'
import { layoutStrictTree, StrictTreeLayoutError, type TidyTreeLayout } from '../mindmap/tidy-tree.ts'

/**
 * Project a packaged snapshot into the mindmap's list rows and graphs.
 *
 * Node titles come from the snapshot, so a session the source machine left untitled shows its opaque id
 * instead of a fabricated title.
 * @param snapshot - the validated snapshot a package carries.
 * @returns one view per root document, ordered by root id.
 */
export function shareForest(snapshot: LineageSnapshot): readonly MindmapTreeView[] {
  const bridge = { version: 1 as const, generatedAt: snapshot.generatedAt, forest: snapshot.forest }
  return projectForest(bridgeView(bridge), id => id)
}

/** What one tree's drawing resolved to. */
export type ShareLayout =
  | {
    readonly ok: true
    readonly layout: TidyTreeLayout
    /** Nodes no quote-fork connects to the document root, in node id order. */
    readonly detached: readonly MindmapNodeView[]
  }
  | { readonly ok: false; readonly code: string }

/**
 * Lay out one packaged tree with the mindmap's tidy-tree layout.
 *
 * A packaged snapshot keeps a tombstoned session's node after the quote-fork edge that used to hold it is
 * gone, so a node the document root cannot reach is drawn detached instead of reading as a second root.
 * Any other violation the layout reports — a child with two parents, a cycle, a link naming an undeclared
 * node — stays a tree this viewer cannot draw.
 * @param tree - the projected tree.
 * @returns the layout and the detached nodes, or why the tree has none.
 */
export function shareLayout(tree: MindmapTreeView): ShareLayout {
  const nodes = tree.nodes.map(node => ({ id: String(node.id) }))
  const links = tree.links.map(link => ({ from: String(link.from), to: link.to }))
  try {
    return { ok: true, layout: layoutStrictTree({ nodes, links, metrics: MINDMAP_METRICS }), detached: [] }
  } catch (cause) {
    if (!(cause instanceof StrictTreeLayoutError)) throw cause
    if (cause.code !== 'multiple-roots') return { ok: false, code: cause.code }
    return layOutAttached(tree, nodes, links)
  }
}

/**
 * Lay out the nodes the document root reaches, reporting the rest as detached.
 *
 * A detached document root is not a packaged tombstone but an inconsistent tree, so it keeps the
 * single-document failure the layout reported.
 * @param tree - the projected tree.
 * @param nodes - the tree's nodes, laid out as the layout reads them.
 * @param links - the tree's quote-forks.
 * @returns the layout of the attached nodes and the detached ones, or why the tree has none.
 */
function layOutAttached(
  tree: MindmapTreeView,
  nodes: readonly { readonly id: string }[],
  links: readonly { readonly from: string; readonly to: string }[],
): ShareLayout {
  const root = String(tree.rootDocumentId)
  const children = new Map<string, string[]>()
  for (const link of links) {
    const siblings = children.get(link.from)
    if (siblings === undefined) children.set(link.from, [link.to])
    else siblings.push(link.to)
  }
  const reached = new Set<string>([root])
  const pending = [root]
  let current = pending.pop()
  while (current !== undefined) {
    for (const child of children.get(current) ?? []) {
      if (reached.has(child)) continue
      reached.add(child)
      pending.push(child)
    }
    current = pending.pop()
  }
  const detached = tree.nodes.filter(node => !reached.has(String(node.id)))
  if (detached.some(node => node.kind === 'document')) return { ok: false, code: 'multiple-roots' }
  try {
    return {
      ok: true,
      layout: layoutStrictTree({
        nodes: nodes.filter(node => reached.has(node.id)),
        links: links.filter(link => reached.has(link.from) && reached.has(link.to)),
        metrics: MINDMAP_METRICS,
      }),
      detached,
    }
  } catch (cause) {
    if (cause instanceof StrictTreeLayoutError) return { ok: false, code: cause.code }
    throw cause
  }
}

/** One quote of a packaged document: the fragment, where it sits now, and whether the source drifted. */
export interface DocumentQuote {
  readonly quote: string
  readonly location: AnchorLocation
}

/**
 * Locate one packaged document's quotes in its own packaged text.
 *
 * Locating runs against the packaged text, which is what the recipient can actually see, so a quote whose
 * fragment no longer appears reports `stale` while the relationship stays in the tree.
 * @param snapshot - the package's snapshot.
 * @param rootDocumentId - the document root whose quotes are wanted.
 * @param text - the packaged document text.
 * @returns the quotes in tree order.
 */
export function documentQuotes(snapshot: LineageSnapshot, rootDocumentId: string, text: string): readonly DocumentQuote[] {
  const tree = snapshot.forest.find(candidate => candidate.root.path === rootDocumentId)
  if (tree === undefined) return []
  return tree.edges
    .filter(edge => edge.from === rootDocumentId)
    .map(edge => ({ quote: edge.quote, location: reanchorDocument(documentAnchor(edge), text) }))
}

/**
 * Whether the packaged text differs from the hash the snapshot captured.
 * @param captured - the snapshot root's `contentHash`, absent when the tree never recorded one.
 * @param exported - the hash this export computed over the packaged bytes.
 * @returns whether the two disagree.
 */
export function shareHashDrift(captured: string | undefined, exported: string | undefined): boolean {
  if (captured === undefined || exported === undefined) return false
  return contentHashDrifted(captured, exported)
}

/** The document anchor of one edge; a session anchor says nothing about a document's own text. */
function documentAnchor(edge: LineageDocumentEdge): DocumentAnchor {
  const anchor = edge.anchor
  return 'prefix' in anchor ? anchor : { exact: anchor.exact, prefix: '', suffix: '', offsetHint: anchor.offsetHint }
}

/** The tree a root document id names, for the panel's row selection. */
export function treeOf(trees: readonly MindmapTreeView[], rootDocumentId: RootDocumentId | undefined): MindmapTreeView | undefined {
  return trees.find(tree => tree.rootDocumentId === rootDocumentId) ?? trees[0]
}
