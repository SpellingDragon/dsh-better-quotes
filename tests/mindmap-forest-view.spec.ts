/** Mindmap forest view: bridge forest → left-list rows and per-tree graph view models. */
import { describe, expect, it } from 'vitest'
import { bridgeView } from '../src/client/lineage-bridge.ts'
import { projectForest } from '../src/client/mindmap/forest-view.ts'
import type { LineageBridge, LineageDocumentNode, LineageDocumentTree } from '../src/lineage/types.ts'

interface NodeInput {
  readonly id: string
  readonly kind: LineageDocumentNode['kind']
  readonly title?: string
  readonly tombstone?: boolean
}

interface EdgeInput {
  readonly from: string
  readonly to: string
  readonly quote: string
  readonly stale?: boolean
}

interface TreeInput {
  readonly path: string
  readonly nodes: readonly NodeInput[]
  readonly edges: readonly EdgeInput[]
}

/** One multi-line bridge document, the shape the Host writes and the reader parses. */
function bridgeDocument(forest: readonly TreeInput[]): LineageBridge {
  return {
    version: 1,
    generatedAt: '2026-03-04T05:06:07.000Z',
    forest: forest.map(tree => documentTree(tree)),
  }
}

function documentTree(tree: TreeInput): LineageDocumentTree {
  return {
    root: { kind: 'document', path: tree.path },
    nodes: tree.nodes.map(node => ({
      id: node.id,
      kind: node.kind,
      ...(node.title === undefined ? {} : { title: node.title }),
      ...(node.tombstone === undefined ? {} : { tombstone: node.tombstone }),
    })),
    edges: tree.edges.map(edge => ({
      from: edge.from,
      to: edge.to,
      quote: edge.quote,
      anchor: { exact: edge.quote, prefix: '', suffix: '', offsetHint: 0 },
      ...(edge.stale === undefined ? {} : { stale: edge.stale }),
    })),
  }
}

/** Session display title the mindmap inject face reads from the live session catalog. */
function displayTitle(sessionId: string): string {
  return `session ${sessionId}`
}

const TWO_ROOTS = bridgeDocument([
  {
    path: '/docs/notes.md',
    nodes: [
      { id: '/docs/notes.md', kind: 'document' },
      { id: 'child-b', kind: 'session', title: 'Titled fork' },
      { id: 'child-a', kind: 'session' },
    ],
    edges: [
      { from: '/docs/notes.md', to: 'child-b', quote: 'first quote' },
      { from: 'child-b', to: 'child-a', quote: 'second quote' },
    ],
  },
  {
    path: '/docs/plan.md',
    nodes: [{ id: '/docs/plan.md', kind: 'document' }, { id: 'plan-1', kind: 'session' }],
    edges: [{ from: '/docs/plan.md', to: 'plan-1', quote: 'plan quote' }],
  },
])

describe('mindmap forest view', () => {
  it('projects one list row per root document with name and node count', () => {
    const before = JSON.stringify(TWO_ROOTS)
    const views = projectForest(bridgeView(TWO_ROOTS), displayTitle)

    expect(JSON.stringify(TWO_ROOTS)).toBe(before)
    expect(views).toHaveLength(2)
    expect(views.map(view => [String(view.rootDocumentId), view.name, view.nodeCount])).toEqual([
      ['/docs/notes.md', 'notes.md', 3],
      ['/docs/plan.md', 'plan.md', 2],
    ])

    const notes = views[0]!
    expect(notes.nodes.map(node => String(node.id))).toEqual(['/docs/notes.md', 'child-a', 'child-b'])
    expect(notes.nodes.map(node => [node.kind, node.title])).toEqual([
      ['document', 'notes.md'],
      ['session', 'session child-a'],
      ['session', 'Titled fork'],
    ])
    expect(notes.nodes.map(node => node.openable)).toEqual([false, true, true])
    expect(notes.links).toEqual([
      { from: '/docs/notes.md', to: 'child-b', stale: false },
      { from: 'child-b', to: 'child-a', stale: false },
    ])
    expect(projectForest(bridgeView(TWO_ROOTS), displayTitle)).toEqual(views)
  })

  it('marks a tombstone node as not openable and yields an empty list for an empty forest', () => {
    const withTombstone = bridgeDocument([{
      path: '/docs/notes.md',
      nodes: [
        { id: '/docs/notes.md', kind: 'document' },
        { id: 'gone-1', kind: 'session', title: 'Deleted fork', tombstone: true },
        { id: 'child-1', kind: 'session' },
      ],
      edges: [
        { from: '/docs/notes.md', to: 'gone-1', quote: 'kept quote' },
        { from: '/docs/notes.md', to: 'child-1', quote: 'live quote' },
      ],
    }])

    const [tree] = projectForest(bridgeView(withTombstone), displayTitle)
    expect(tree?.nodes.map(node => [String(node.id), node.tombstone, node.openable])).toEqual([
      ['/docs/notes.md', false, false],
      ['child-1', false, true],
      ['gone-1', true, false],
    ])
    expect(tree?.links.map(link => String(link.to))).toEqual(['gone-1', 'child-1'])

    expect(projectForest(bridgeView(bridgeDocument([])), displayTitle)).toEqual([])
  })

  it('marks a stale edge as position unknown while keeping the lineage relation', () => {
    const drifted = bridgeDocument([{
      path: '/docs/notes.md',
      nodes: [
        { id: '/docs/notes.md', kind: 'document' },
        { id: 'child-1', kind: 'session' },
        { id: 'child-2', kind: 'session' },
      ],
      edges: [
        { from: '/docs/notes.md', to: 'child-1', quote: 'moved quote', stale: true },
        { from: 'child-1', to: 'child-2', quote: 'intact quote' },
      ],
    }])

    const [tree] = projectForest(bridgeView(drifted), displayTitle)
    expect(tree?.links).toEqual([
      { from: '/docs/notes.md', to: 'child-1', stale: true },
      { from: 'child-1', to: 'child-2', stale: false },
    ])
    expect(tree?.nodes.map(node => [String(node.id), node.openable])).toEqual([
      ['/docs/notes.md', false],
      ['child-1', true],
      ['child-2', true],
    ])
  })
})
