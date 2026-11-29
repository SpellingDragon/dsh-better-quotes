/** Lineage snapshot: version 1 YAML derived from the registry, deterministic, and read-only. */
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { documentRootId } from '../../src/lineage/anchor.ts'
import { openLineageRegistry } from '../../src/lineage/registry.ts'
import { generateSnapshot } from '../../src/lineage/snapshot.ts'
import { NodeId, type LineageEdge, type LineageTree } from '../../src/lineage/types.ts'
import { createHostStub } from './host-stub.ts'

const ROOT = documentRootId('/docs/notes.md')
const OTHER_ROOT = documentRootId('/docs/other.md')
const FIXED_CLOCK = () => new Date('2026-02-03T04:05:06.000Z')

interface SnapshotDocument {
  version: number
  generatedAt: string
  forest: {
    root: { kind: string; path: string; contentHash?: string }
    nodes: { id: string; kind: string; tombstone?: boolean }[]
    edges: { from: string; to: string; quote: string; anchor: { exact: string }; stale?: boolean }[]
  }[]
}

function edgeOf(childSessionId: string, overrides: Partial<LineageEdge> = {}): LineageEdge {
  return {
    childSessionId,
    rootDocumentId: ROOT,
    parentNode: { kind: 'document', id: NodeId(String(ROOT)) },
    quote: 'bold fact',
    anchor: { exact: 'bold fact', prefix: 'Some ', suffix: ' here.', offsetHint: 12 },
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function treeOf(edges: readonly LineageEdge[], nodes: LineageTree['nodes']): LineageTree {
  return {
    root: { kind: 'document', id: ROOT, path: '/docs/notes.md', contentHash: 'hash-1' },
    nodes: [...nodes],
    edges: [...edges],
  }
}

describe('lineage snapshot', () => {
  it('generates version one yaml from registry', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services, FIXED_CLOCK)
    await registry.recordFork(edgeOf('session-1'), { path: '/docs/notes.md', contentHash: 'hash-1' })

    const document = parseYaml(registry.exportSnapshot()) as SnapshotDocument
    expect(document.version).toBe(1)
    expect(document.generatedAt).toBe('2026-02-03T04:05:06.000Z')
    expect(document.forest).toHaveLength(1)
    expect(document.forest[0]?.root).toEqual({ kind: 'document', path: '/docs/notes.md', contentHash: 'hash-1' })
    expect(document.forest[0]?.nodes.map(node => node.id)).toEqual(['/docs/notes.md', 'session-1'])
    expect(document.forest[0]?.edges[0]).toMatchObject({
      from: '/docs/notes.md',
      to: 'session-1',
      quote: 'bold fact',
      anchor: { exact: 'bold fact' },
    })
  })

  it('snapshot forest mirrors registry forest', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services, FIXED_CLOCK)
    await registry.recordFork(edgeOf('session-1'))
    await registry.recordFork(edgeOf('session-2', { parentNode: { kind: 'session', id: NodeId('session-1') } }))

    const document = parseYaml(registry.exportSnapshot()) as SnapshotDocument
    const forest = registry.forest()
    expect(document.forest).toHaveLength(forest.length)
    for (const [index, tree] of forest.entries()) {
      const exported = document.forest[index]
      expect(exported?.root.path).toBe(tree.root.path)
      expect(exported?.nodes.map(node => node.id)).toEqual(tree.nodes.map(node => String(node.id)).sort())
      expect(exported?.edges.map(edge => `${edge.from}->${edge.to}`)).toEqual(
        tree.edges.map(edge => `${String(edge.parentNode.id)}->${edge.childSessionId}`),
      )
    }
  })

  it('snapshot generation does not write back to registry', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services, FIXED_CLOCK)
    await registry.recordFork(edgeOf('session-1'))
    const before = structuredClone(registry.forest())
    const table = stub.records.get('better_quotes_lineage')?.get('trees')
    const writesBefore = table?.size
    const bytesBefore = JSON.stringify([...table?.entries() ?? []])

    registry.exportSnapshot()
    registry.exportSnapshot()

    expect(registry.forest()).toEqual(before)
    expect(table?.size).toBe(writesBefore)
    expect(JSON.stringify([...table?.entries() ?? []])).toBe(bytesBefore)
  })

  it('regenerates snapshot after a registry change without write back', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services, FIXED_CLOCK)
    await registry.recordFork(edgeOf('session-1'))
    const before = parseYaml(registry.exportSnapshot()) as SnapshotDocument
    expect(before.forest[0]?.edges).toHaveLength(1)

    await registry.recordFork(edgeOf('session-2'))
    const after = parseYaml(registry.exportSnapshot()) as SnapshotDocument
    expect(after.forest[0]?.edges.map(edge => edge.to)).toEqual(['session-1', 'session-2'])
    expect(after.forest[0]?.nodes).toHaveLength(3)
  })

  it('snapshot is byte identical under fixed clock', () => {
    const forest = [treeOf([edgeOf('session-2'), edgeOf('session-1')], [
      { id: NodeId('session-2'), kind: 'session' },
      { id: NodeId(String(ROOT)), kind: 'document' },
      { id: NodeId('session-1'), kind: 'session' },
    ])]
    const first = generateSnapshot(forest, FIXED_CLOCK)
    const second = generateSnapshot(forest, FIXED_CLOCK)
    expect(first).toBe(second)
    expect(first).toContain('version: 1')
  })

  it('snapshot carries stale and tombstone flags', () => {
    const forest = [treeOf(
      [edgeOf('session-1', { stale: true })],
      [
        { id: NodeId(String(ROOT)), kind: 'document' },
        { id: NodeId('session-1'), kind: 'session' },
        { id: NodeId('session-2'), kind: 'session', tombstone: true },
      ],
    )]
    const document = parseYaml(generateSnapshot(forest, FIXED_CLOCK)) as SnapshotDocument
    expect(document.forest[0]?.edges[0]?.stale).toBe(true)
    const tombstoned = document.forest[0]?.nodes.find(node => node.id === 'session-2')
    expect(tombstoned?.tombstone).toBe(true)
    expect(document.forest[0]?.nodes.find(node => node.id === 'session-1')?.tombstone).toBeUndefined()
  })

  it('snapshot ordering is deterministic regardless of insertion order', () => {
    const ascending = treeOf(
      [edgeOf('session-1'), edgeOf('session-2', { createdAt: '2026-01-02T00:00:00.000Z' })],
      [{ id: NodeId(String(ROOT)), kind: 'document' }, { id: NodeId('session-2'), kind: 'session' }, { id: NodeId('session-1'), kind: 'session' }],
    )
    const descending = treeOf(
      [edgeOf('session-2', { createdAt: '2026-01-02T00:00:00.000Z' }), edgeOf('session-1')],
      [{ id: NodeId('session-2'), kind: 'session' }, { id: NodeId(String(ROOT)), kind: 'document' }, { id: NodeId('session-1'), kind: 'session' }],
    )
    const otherTree = {
      root: { kind: 'document' as const, id: OTHER_ROOT, path: '/docs/other.md' },
      nodes: [{ id: NodeId(String(OTHER_ROOT)), kind: 'document' as const }],
      edges: [],
    }
    const forward = parseYaml(generateSnapshot([ascending, otherTree], FIXED_CLOCK)) as SnapshotDocument
    const reversed = parseYaml(generateSnapshot([otherTree, descending], FIXED_CLOCK)) as SnapshotDocument
    expect(forward).toEqual(reversed)
    expect(forward.forest.map(tree => tree.root.path)).toEqual(['/docs/notes.md', '/docs/other.md'])
    expect(forward.forest[0]?.nodes.map(node => node.id)).toEqual(['/docs/notes.md', 'session-1', 'session-2'])
    expect(forward.forest[0]?.edges.map(edge => edge.to)).toEqual(['session-1', 'session-2'])
  })
})
