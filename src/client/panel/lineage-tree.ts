/**
 * Lineage tree model: one document root, the chain down to the current node, and the current
 * subtree, flattened in depth order for one render pass.
 *
 * Derived from the shared bridge reads alone — no node store, no bridge write — so the reading split
 * and the conversation tab show the same tree. Children follow
 * {@link import('./anchor-order.ts').compareAnchorOrder}. A tombstone keeps its row, its quote, and
 * cannot be opened; a stale anchor keeps its relation and cannot be located. A chain that never
 * reaches a document root is reported by name rather than filled in with an invented root.
 * @module src/client/panel/lineage-tree
 */
import type { TranslationLanguage } from '../../lineage/translation.ts'
import { NodeId, type LineageNode, type RootDocumentId } from '../../lineage/types.ts'
import type { LineageBridgeEdge, LineageBridgeView } from '../lineage-bridge.ts'
import { compareAnchorOrder, type AnchorOrder } from './anchor-order.ts'

/** The local lineage reads this model consumes from the shared bridge view. */
export type LineageTreeReads = Pick<LineageBridgeView, 'childrenOf' | 'treeOf' | 'parentOf'>

/** Which branches one tree shows. */
export type LineageTreeContext = 'document' | 'session'

/**
 * Why a tree carries no chain: the current node was not created by a quote-fork (`orphan`), the walk
 * up its parents returns to a node it already visited (`cycle`), or it stops at a session whose
 * creating edge the bridge no longer holds, so the document root is unreachable (`missing-root`).
 */
export type LineageTreeUnavailable = 'orphan' | 'cycle' | 'missing-root'

/** One translation node the catalog lists under a document root, as the tree renders it. */
export interface TranslationTreeEntry {
  readonly translationId: string
  /** Language the layer translates into; a document carries at most one layer per language. */
  readonly language: TranslationLanguage
  /** Row title naming the layer, never the model: the model is a session property, not an identity. */
  readonly title: string
  readonly state: 'translating' | 'complete'
  readonly ready: number
  readonly total: number
  /** Hash of each ready unit's translated text, by unit id; a quote's staleness compares against it. */
  readonly unitHashes?: Readonly<Record<string, string>> | undefined
}

/** One row of the tree, in depth order. */
export interface LineageTreeNode {
  readonly id: NodeId
  readonly kind: 'document' | 'session' | 'translation'
  /** Current document or session title, else the bridge node title, else the id. */
  readonly title: string
  /** The fragment the edge that created this node quoted; absent on the document root. */
  readonly quote: string | undefined
  /** Distance from the document root; the root is 0. */
  readonly depth: number
  /** Whether this is the node the surface is showing. */
  readonly current: boolean
  /** Whether the creating anchor can no longer be located. */
  readonly stale: boolean
  /** Whether the bridge records this session as deleted. */
  readonly tombstone: boolean
  /** Whether the node opens; never for a tombstone. */
  readonly openable: boolean
  /** Whether the fragment position is known and this is a direct child of the current node. */
  readonly locatable: boolean
  /** Whether a discussion may be embedded here: a direct child of the current node, when asked for. */
  readonly discussable: boolean
  /** Whether at least one listed row belongs to this node. */
  readonly hasChildren: boolean
  /** Whether this node's descendants start hidden: every node off the chain to the current node. */
  readonly defaultCollapsed: boolean
  /** Progress a translation row shows beside its title, e.g. `52/733`; absent on other kinds. */
  readonly translationBadge: string | undefined
}

/** Everything one tree derivation needs: which node is current, which branches to show, and the reads. */
export interface LineageTreeInput {
  /** Tree key of the document the current node belongs to; a session caller resolves it with `rootOf`. */
  readonly rootDocumentId: RootDocumentId
  /** Node the surface shows: the document root, a breadcrumb, or the session a tab is open in. */
  readonly currentNodeId: string
  /** `document` shows the root and every descendant; `session` shows the chain and the current subtree. */
  readonly context: LineageTreeContext
  /** Local lineage reads over the current bridge. */
  readonly reads: LineageTreeReads
  /**
   * Session display titles, normally `useSessions` `displayTitle`; supplies the title when the bridge
   * node carries none.
   */
  readonly displayTitle?: ((nodeId: string) => string | undefined) | undefined
  /** Title of the document root; supplies the root's title when the bridge node carries none. */
  readonly documentTitle?: string | undefined
  /** Whether direct children of the current node offer a discussion; the conversation tab does not. */
  readonly discussable?: boolean | undefined
  /**
   * Translation nodes the document's catalog lists. A document-context tree seats one layer per language
   * beside the quote-fork children of the root; a session-context tree leaves them out until translated
   * fragments join a chain (04).
   */
  readonly translations?: readonly TranslationTreeEntry[] | undefined
}

/** What one derivation resolves to: the rows, or the named reason there are none. */
export interface LineageTreeResult {
  readonly nodes: readonly LineageTreeNode[]
  /** Why no chain could be derived; absent when the tree is complete. */
  readonly unavailable: LineageTreeUnavailable | undefined
}

/**
 * Derive the relationship tree of one node.
 *
 * The ancestor chain comes from `parentOf`: the tree starts at the document root the caller names, and
 * a session context also lists every parent between that root and the current session. A session
 * context then lists the current session's subtree only, so a sibling branch never joins a chain it is
 * not on. A node is listed once: an edge back into a node already on the path is not walked, which
 * keeps a cyclic bridge finite.
 * @param input - current node, context, bridge reads, and the two title fallbacks.
 * @returns the rows in depth order, or an empty list with the reason no chain exists.
 */
export function lineageTree(input: LineageTreeInput): LineageTreeResult {
  const rootId = String(input.rootDocumentId)
  const chain = chainOf(input, rootId)
  if (chain.unavailable !== undefined) return { nodes: [], unavailable: chain.unavailable }

  const rows: PendingRow[] = [{ id: rootId, kind: 'document', edge: undefined, depth: 0, parentId: undefined }]
  const path = new Set<string>([rootId])
  // Translation nodes are derived children of the root, listed ahead of the quote-fork children so the
  // document's variants read as one group; they carry no bridge edge, so they order after nothing.
  if (input.context === 'document') {
    // A quote of a translated fragment hangs under its translation, never under the document root, so the
    // root's own children are read once and each edge is sorted into the row its marker names.
    const rootChildren = input.reads.childrenOf(rootId)
    for (const translation of oneLayerPerLanguage(input.translations ?? [], input.currentNodeId)) {
      pushTranslation(rows, path, rootId, translation, rootChildren, input.reads)
    }
  }
  let parentId = rootId
  let depth = 0
  for (const edge of chain.edges) {
    depth += 1
    rows.push({ id: edge.childSessionId, kind: 'session', edge, depth, parentId })
    parentId = edge.childSessionId
    path.add(edge.childSessionId)
  }
  walkChildren(parentId, depth, path, rows, input.reads)

  const byId = new Map(rows.map(row => [row.id, row]))
  const parents = new Set(rows.map(row => row.parentId))
  const onChain = chainFrom(input.currentNodeId, byId)
  const tree = input.reads.treeOf(input.rootDocumentId)
  return {
    nodes: rows.map(row => nodeOf(row, input, {
      record: tree?.nodes.find(candidate => String(candidate.id) === row.id),
      hasChildren: parents.has(row.id),
      onChain: onChain.has(row.id),
    })),
    unavailable: undefined,
  }
}

/** One row while the tree is being walked, before its titles and capabilities are resolved. */
interface PendingRow {
  readonly id: string
  readonly kind: 'document' | 'session' | 'translation'
  /** The edge that created this node; absent on the document root and a translation node. */
  readonly edge: LineageBridgeEdge | undefined
  readonly depth: number
  readonly parentId: string | undefined
  /** Catalog facts of a translation row; absent on every other kind. */
  readonly translation?: TranslationTreeEntry | undefined
}

/** What the walk already knows about one row and its place in the tree. */
interface RowFacts {
  /** The bridge node record of this row; absent when the tree lists none. */
  readonly record: LineageNode | undefined
  /** Whether a listed row belongs to this node. */
  readonly hasChildren: boolean
  /** Whether this node is the current one or one of its ancestors. */
  readonly onChain: boolean
}

/**
 * Walk up from the current node to the document root.
 * @param input - derivation input, read for the context and the parent reads.
 * @param rootId - tree key the rows are rooted at.
 * @returns the creating edges from the root down to the current node, or the reason there is none.
 */
function chainOf(
  input: LineageTreeInput,
  rootId: string,
): { readonly edges: readonly LineageBridgeEdge[]; readonly unavailable: LineageTreeUnavailable | undefined } {
  // A document context, and a session context whose current node is the root, start at the root.
  if (input.context === 'document' || input.currentNodeId === rootId) return { edges: [], unavailable: undefined }
  const upward: LineageBridgeEdge[] = []
  const seen = new Set<string>([input.currentNodeId])
  let nodeId = input.currentNodeId
  for (;;) {
    const edge = input.reads.parentOf(nodeId)
    if (edge === undefined) {
      // No edge at all: the node was not forked. No edge above one parent: the chain broke below the root.
      return { edges: [], unavailable: upward.length === 0 ? 'orphan' : 'missing-root' }
    }
    if (edge.parentNode.kind === 'document') return { edges: [...upward, edge].reverse(), unavailable: undefined }
    const parentId = String(edge.parentNode.id)
    if (seen.has(parentId)) return { edges: [], unavailable: 'cycle' }
    seen.add(parentId)
    upward.push(edge)
    nodeId = parentId
  }
}

/**
 * The layers a document tree seats, one per language.
 *
 * A catalog can list one language twice: a document re-saved under a new content hash gets a second
 * translation node while the earlier one stays listed. The surface shows one layer per language, so the
 * tree lists the layer it shows — the current node when that is one of them, else the catalog's first
 * entry, which is what the layer switch opens. The quotes of a hidden duplicate are not re-hung: their
 * parent is a layer this tree does not list, and moving them under another would claim a relation the
 * bridge never recorded.
 * @param translations - catalog entries of the document, in catalog order.
 * @param currentNodeId - node the surface shows.
 * @returns one entry per language, in catalog order.
 */
function oneLayerPerLanguage(
  translations: readonly TranslationTreeEntry[],
  currentNodeId: string,
): readonly TranslationTreeEntry[] {
  const shown = translations.find(entry => entry.translationId === currentNodeId)
  const ordered = shown === undefined ? translations : [shown, ...translations.filter(entry => entry !== shown)]
  const listed = new Set<TranslationLanguage>()
  return ordered.filter((entry) => {
    if (listed.has(entry.language)) return false
    listed.add(entry.language)
    return true
  })
}

/**
 * List one translation row and hang its quotes beneath it.
 *
 * The edges keep the order the root lists them in, and each child is walked like any other node, so a
 * quote of a translated fragment carries its own descendants. An edge whose translation the catalog does
 * not list is not walked here and is skipped by the root's own walk: a quote never stands in for a
 * document child it was not made from.
 * @param rows - rows accumulated so far, appended to.
 * @param path - nodes already listed; an edge back into one of them is not walked.
 * @param rootId - document root the translation row hangs under.
 * @param translation - catalog entry the row renders.
 * @param rootChildren - the root's children in the order the bridge lists them.
 * @param reads - bridge reads the descendants come from.
 */
function pushTranslation(
  rows: PendingRow[],
  path: Set<string>,
  rootId: string,
  translation: TranslationTreeEntry,
  rootChildren: readonly LineageBridgeEdge[],
  reads: LineageTreeReads,
): void {
  if (path.has(translation.translationId)) return
  path.add(translation.translationId)
  rows.push({
    id: translation.translationId,
    kind: 'translation',
    edge: undefined,
    depth: 1,
    parentId: rootId,
    translation,
  })
  const parentId = translation.translationId
  for (const edge of rootChildren) {
    if (edge.translation?.translationId !== translation.translationId) continue
    if (path.has(edge.childSessionId)) continue
    path.add(edge.childSessionId)
    rows.push({ id: edge.childSessionId, kind: 'session', edge: quoteStateOf(edge, translation), depth: 2, parentId })
    walkChildren(edge.childSessionId, 2, path, rows, reads)
  }
}

/**
 * The edge a translation quote is listed with.
 *
 * A re-translated unit leaves the quote's recorded body hash behind the catalog's, so its position in the
 * text is unknown: the relation survives, marked stale. A catalog that does not list the unit says nothing
 * about it, and silence is not a mismatch.
 * @param edge - bridge edge carrying the translation marker.
 * @param translation - catalog entry of that translation.
 * @returns the same edge, or a copy marked stale.
 */
function quoteStateOf(edge: LineageBridgeEdge, translation: TranslationTreeEntry): LineageBridgeEdge {
  const quote = edge.translation
  if (quote === undefined || edge.stale === true) return edge
  const recorded = translation.unitHashes?.[quote.unitId]
  if (recorded === undefined || recorded === quote.unitTextHash) return edge
  return { ...edge, stale: true }
}

/**
 * List the descendants of one node, depth first in anchor order.
 * @param nodeId - node whose children are walked.
 * @param depth - depth of that node, so its children start one deeper.
 * @param path - nodes already listed; an edge back into one of them is not walked.
 * @param rows - rows accumulated so far, appended to.
 * @param reads - bridge reads the children and their order come from.
 */
function walkChildren(
  nodeId: string,
  depth: number,
  path: Set<string>,
  rows: PendingRow[],
  reads: LineageTreeReads,
): void {
  for (const edge of orderedChildren(nodeId, reads)) {
    // A quote of a translated fragment belongs under its translation row, not beside the document's
    // own children; `pushTranslation` lists it there with the same descendants.
    if (edge.translation !== undefined) continue
    if (path.has(edge.childSessionId)) continue
    path.add(edge.childSessionId)
    rows.push({ id: edge.childSessionId, kind: 'session', edge, depth: depth + 1, parentId: nodeId })
    walkChildren(edge.childSessionId, depth + 1, path, rows, reads)
  }
}

/**
 * The children of one node in anchor order.
 * @param nodeId - parent node id.
 * @param reads - bridge reads.
 * @returns the creating edges, ordered by anchor position, Host write order, then child id.
 */
function orderedChildren(nodeId: string, reads: LineageTreeReads): readonly LineageBridgeEdge[] {
  return reads.childrenOf(nodeId)
    .map((edge, hostOrder): OrderedEdge => ({
      edge,
      anchor: edge.anchor,
      hostOrder,
      childSessionId: edge.childSessionId,
    }))
    .sort(compareAnchorOrder)
    .map(entry => entry.edge)
}

/** One child edge with the keys its order is decided by. */
interface OrderedEdge extends AnchorOrder {
  readonly edge: LineageBridgeEdge
}

/**
 * The nodes from the current one up to its listed root.
 * @param currentId - node the surface shows.
 * @param byId - listed rows, used to walk up.
 * @returns the ids on that chain; empty when the current node is not listed.
 */
function chainFrom(currentId: string, byId: ReadonlyMap<string, PendingRow>): ReadonlySet<string> {
  const chain = new Set<string>()
  let nodeId: string | undefined = currentId
  while (nodeId !== undefined && !chain.has(nodeId)) {
    chain.add(nodeId)
    nodeId = byId.get(nodeId)?.parentId
  }
  return chain
}

/**
 * Resolve one walked row into the node a view renders and acts on.
 * @param row - walked row.
 * @param input - derivation input, read for the current node and the title fallbacks.
 * @param facts - bridge record, child presence, and chain membership of this row.
 * @returns the row with its title, marks, and the two capabilities its position allows.
 */
function nodeOf(row: PendingRow, input: LineageTreeInput, facts: RowFacts): LineageTreeNode {
  const tombstone = facts.record?.tombstone === true
  const stale = row.edge?.stale === true
  const directChild = row.parentId === input.currentNodeId
  const displayTitle = row.kind === 'document'
    ? input.documentTitle
    : row.kind === 'translation'
      ? row.translation?.title
      : input.displayTitle?.(row.id)
  return {
    id: NodeId(row.id),
    kind: row.kind,
    // The live title wins over the bridge's snapshot: a renamed session's current name is what the reader
    // sees in its header and sidebar. A tombstone has no live row, so its bridge title remains.
    title: displayTitle ?? facts.record?.title ?? row.id,
    quote: row.edge?.quote,
    depth: row.depth,
    current: row.id === input.currentNodeId,
    stale,
    tombstone,
    openable: !tombstone,
    locatable: directChild && !stale && row.kind !== 'translation',
    discussable: directChild && !tombstone && input.discussable === true && row.kind !== 'translation',
    hasChildren: facts.hasChildren,
    defaultCollapsed: !facts.onChain,
    translationBadge: row.translation === undefined
      ? undefined
      : row.translation.state === 'complete'
        ? `${row.translation.ready}`
        : `${row.translation.ready}/${row.translation.total}`,
  }
}
