/** Lineage tree model: the chain to the current node, the current subtree, and what each row allows. */
import { describe, expect, it } from 'vitest'
import { bridgeView } from '../src/client/lineage-bridge.ts'
import { lineageTree, type LineageTreeNode, type LineageTreeResult } from '../src/client/panel/lineage-tree.ts'
import { RootDocumentId, type LineageBridge } from '../src/lineage/types.ts'

const ROOT_PATH = '/docs/guide.md'
const ROOT = RootDocumentId(ROOT_PATH)

interface EdgeInput {
  readonly from: string
  readonly to: string
  readonly quote: string
  readonly offsetHint: number
  readonly title?: string
  readonly tombstone?: boolean
  readonly stale?: boolean
}

/** One bridge over one document root whose edges keep the order given: the Host write order. */
function bridgeOf(edges: readonly EdgeInput[]): LineageBridge {
  const ids = new Set<string>([ROOT_PATH])
  for (const edge of edges) {
    ids.add(edge.from)
    ids.add(edge.to)
  }
  return {
    version: 1,
    generatedAt: '2026-04-01T00:00:00.000Z',
    forest: [{
      root: { kind: 'document', path: ROOT_PATH, contentHash: 'hash-1' },
      nodes: [...ids].sort().map(id => ({
        id,
        kind: id === ROOT_PATH ? 'document' as const : 'session' as const,
        ...edgeTitle(edges, id),
        ...edgeTombstone(edges, id),
      })),
      edges: edges.map(edge => ({
        from: edge.from,
        to: edge.to,
        quote: edge.quote,
        anchor: { exact: edge.quote, prefix: '', suffix: '', offsetHint: edge.offsetHint },
        ...(edge.stale === undefined ? {} : { stale: edge.stale }),
      })),
    }],
  }
}

function edgeTitle(edges: readonly EdgeInput[], id: string): { title?: string } {
  const edge = edges.find(candidate => candidate.to === id)
  return edge?.title === undefined ? {} : { title: edge.title }
}

function edgeTombstone(edges: readonly EdgeInput[], id: string): { tombstone?: boolean } {
  const edge = edges.find(candidate => candidate.to === id)
  return edge?.tombstone === undefined ? {} : { tombstone: edge.tombstone }
}

/**
 * The tree every ordering case reads: two branches off the root, a nested chain, and a sibling branch
 * inside the chain's parent.
 */
const BRANCHES: readonly EdgeInput[] = [
  { from: ROOT_PATH, to: 'parent-b', quote: 'second branch', offsetHint: 50, title: 'Parent B' },
  { from: ROOT_PATH, to: 'parent-a', quote: 'first branch', offsetHint: 20, title: 'Parent A' },
  { from: ROOT_PATH, to: 'sibling', quote: 'sibling branch', offsetHint: 30, title: 'Sibling' },
  { from: 'parent-a', to: 'current', quote: 'current quote', offsetHint: 10 },
  { from: 'parent-a', to: 'aunt', quote: 'aunt branch', offsetHint: 5, title: 'Aunt' },
  { from: 'current', to: 'grand-late', quote: 'late grandchild', offsetHint: 40, title: 'Grand late' },
  { from: 'current', to: 'grand-early', quote: 'early grandchild', offsetHint: 20, title: 'Grand early' },
]

function ids(nodes: readonly LineageTreeNode[]): readonly string[] {
  return nodes.map(node => String(node.id))
}

function titles(nodes: readonly LineageTreeNode[]): readonly string[] {
  return nodes.map(node => node.title)
}

describe('lineage tree', () => {
  it('derives the ancestor chain and current subtree with deterministic order', () => {
    const reads = bridgeView(bridgeOf(BRANCHES))
    const tree = lineageTree({
      rootDocumentId: ROOT,
      currentNodeId: 'current',
      context: 'session',
      reads,
      displayTitle: nodeId => (nodeId === 'current' ? 'Current session' : undefined),
      documentTitle: 'Guide',
    })

    // The chain root → parent-a → current, then the current session's subtree in anchor order. The
    // sibling branch and the aunt branch are not on that chain and do not join it.
    expect(ids(tree.nodes)).toEqual([ROOT_PATH, 'parent-a', 'current', 'grand-early', 'grand-late'])
    expect(tree.nodes.map(node => node.depth)).toEqual([0, 1, 2, 3, 3])
    expect(tree.unavailable).toBeUndefined()

    // Titles: the live document/session title, then the bridge node title, never the id posing as a title.
    expect(titles(tree.nodes)).toEqual(['Guide', 'Parent A', 'Current session', 'Grand early', 'Grand late'])
    // The quote is the fragment the creating edge captured; the document root was created by none.
    expect(tree.nodes.map(node => node.quote)).toEqual([
      undefined, 'first branch', 'current quote', 'early grandchild', 'late grandchild',
    ])
    expect(tree.nodes.filter(node => node.current).map(node => String(node.id))).toEqual(['current'])
    // The chain to the current node starts expanded; everything deeper starts collapsed.
    expect(tree.nodes.map(node => node.defaultCollapsed)).toEqual([false, false, false, true, true])
    expect(tree.nodes.map(node => node.hasChildren)).toEqual([true, true, true, false, false])
    expect(tree.nodes.map(node => node.kind)).toEqual(['document', 'session', 'session', 'session', 'session'])

    // The same bridge written in another order derives the same rows: position decides, not write order.
    const reversed = lineageTree({
      rootDocumentId: ROOT,
      currentNodeId: 'current',
      context: 'session',
      reads: bridgeView(bridgeOf([...BRANCHES].reverse())),
      displayTitle: nodeId => (nodeId === 'current' ? 'Current session' : undefined),
      documentTitle: 'Guide',
    })
    expect(ids(reversed.nodes)).toEqual(ids(tree.nodes))
    expect(reversed.nodes.map(node => node.quote)).toEqual(tree.nodes.map(node => node.quote))
  })

  it('reports an orphan session instead of inventing a document root', () => {
    const reads = bridgeView(bridgeOf([{ from: ROOT_PATH, to: 'child-1', quote: 'first quote', offsetHint: 5 }]))

    const tree: LineageTreeResult = lineageTree({
      rootDocumentId: ROOT,
      currentNodeId: 'plain-session',
      context: 'session',
      reads,
      documentTitle: 'Guide',
    })

    // A session no quote-fork created has no chain: the tree is empty and says why, rather than
    // pinning the caller's document root above a session that never belonged to it.
    expect(tree.unavailable).toBe('orphan')
    expect(tree.nodes).toEqual([])
  })

  it('reports a cycle in the parent chain instead of a document root', () => {
    const reads = bridgeView(bridgeOf([
      { from: 'alpha', to: 'beta', quote: 'alpha fragment', offsetHint: 5 },
      { from: 'beta', to: 'alpha', quote: 'beta fragment', offsetHint: 10 },
    ]))

    const tree = lineageTree({ rootDocumentId: ROOT, currentNodeId: 'alpha', context: 'session', reads })

    expect(tree.unavailable).toBe('cycle')
    expect(tree.nodes).toEqual([])
  })

  it('reports a chain that stops below the document root', () => {
    // `parent` was never created by a quote-fork the bridge still holds, so the walk up cannot reach
    // a document root even though `current` has a parent.
    const reads = bridgeView(bridgeOf([{ from: 'parent', to: 'current', quote: 'current quote', offsetHint: 5 }]))

    const tree = lineageTree({ rootDocumentId: ROOT, currentNodeId: 'current', context: 'session', reads })

    expect(tree.unavailable).toBe('missing-root')
    expect(tree.nodes).toEqual([])
  })

  it('lists the document root and every descendant in the document context', () => {
    const reads = bridgeView(bridgeOf(BRANCHES))

    const tree = lineageTree({
      rootDocumentId: ROOT,
      currentNodeId: ROOT_PATH,
      context: 'document',
      reads,
      documentTitle: 'Guide',
    })

    // Every branch, depth first: the root's children in anchor order, each with its own subtree.
    expect(ids(tree.nodes)).toEqual([
      ROOT_PATH, 'parent-a', 'aunt', 'current', 'grand-early', 'grand-late', 'sibling', 'parent-b',
    ])
    expect(tree.nodes.map(node => node.depth)).toEqual([0, 1, 2, 2, 3, 3, 1, 1])
    // The current node is the root, so only the root's own row is on the chain.
    expect(tree.nodes.map(node => node.defaultCollapsed)).toEqual([false, true, true, true, true, true, true, true])
    // Locating and discussing belong to the current node's direct children alone: here the root's own.
    expect(tree.nodes.map(node => node.locatable)).toEqual([false, true, false, false, false, false, true, true])
  })

  it('marks a tombstone child as not openable and a stale child as not locatable', () => {
    const reads = bridgeView(bridgeOf([
      { from: ROOT_PATH, to: 'child-deleted', quote: 'quoted before deletion', offsetHint: 10, title: 'Deleted', tombstone: true },
      { from: ROOT_PATH, to: 'child-stale', quote: 'quoted before the edit', offsetHint: 20, title: 'Stale', stale: true },
      { from: ROOT_PATH, to: 'child-live', quote: 'quoted and locatable', offsetHint: 30, title: 'Live' },
      { from: 'child-live', to: 'grandchild', quote: 'nested quote', offsetHint: 30, title: 'Grandchild' },
    ]))

    const tree = lineageTree({
      rootDocumentId: ROOT,
      currentNodeId: ROOT_PATH,
      context: 'document',
      reads,
      discussable: true,
    })
    const row = (id: string): LineageTreeNode => {
      const found = tree.nodes.find(node => String(node.id) === id)
      if (found === undefined) throw new Error(`no listed row for ${id}`)
      return found
    }

    // A tombstone keeps its row and its quote, marks itself, and cannot be opened.
    expect(row('child-deleted').tombstone).toBe(true)
    expect(row('child-deleted').openable).toBe(false)
    expect(row('child-deleted').quote).toBe('quoted before deletion')
    // A stale anchor keeps the relation and even opens; only its position is unknown.
    expect(row('child-stale').stale).toBe(true)
    expect(row('child-stale').openable).toBe(true)
    expect(row('child-stale').locatable).toBe(false)
    // Locating and discussing are the direct children's; the nested row offers neither.
    expect(row('child-live').locatable).toBe(true)
    expect(row('grandchild').locatable).toBe(false)
    expect(row('child-live').discussable).toBe(true)
    expect(row('child-deleted').discussable).toBe(false)
    expect(row('grandchild').discussable).toBe(false)
    // Asking for no discussion leaves every row without one.
    const quiet = lineageTree({ rootDocumentId: ROOT, currentNodeId: ROOT_PATH, context: 'document', reads })
    expect(quiet.nodes.every(node => !node.discussable)).toBe(true)
  })

})
