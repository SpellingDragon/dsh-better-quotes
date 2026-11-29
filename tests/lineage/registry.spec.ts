/** Lineage registry: domain lifecycle, idempotent upsert, strict forest, navigation, tombstones, rebuild. */
import { describe, expect, it } from 'vitest'
import { documentRootId } from '../../src/lineage/anchor.ts'
import { openLineageRegistry } from '../../src/lineage/registry.ts'
import { NodeId, RootDocumentId, type LineageEdge, type LineageMetadata } from '../../src/lineage/types.ts'
import { createHostStub, loggedForkEvent } from './host-stub.ts'

const ROOT = documentRootId('/docs/notes.md')
const OTHER_ROOT = documentRootId('/docs/other.md')
const FIXED_CLOCK = () => new Date('2026-03-04T05:06:07.000Z')

function edgeOf(childSessionId: string, overrides: Partial<LineageEdge> = {}): LineageEdge {
  const rootDocumentId = overrides.rootDocumentId ?? ROOT
  return {
    childSessionId,
    rootDocumentId,
    parentNode: { kind: 'document', id: NodeId(String(rootDocumentId)) },
    quote: 'bold fact',
    anchor: { exact: 'bold fact', prefix: 'Some ', suffix: ' here.', offsetHint: 12 },
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

/** Metadata the scan reads back out of a persisted quote-fork first message. */
function metadataOf(childSessionId: string, overrides: Partial<LineageMetadata> = {}): LineageMetadata {
  return {
    source: { kind: 'document', documentPath: '/docs/notes.md', contentHash: 'hash-1' },
    anchor: { exact: 'bold fact', prefix: 'Some ', suffix: ' here.', offsetHint: 12 },
    parentChain: [{ kind: 'document', id: String(ROOT) }],
    quote: `quote of ${childSessionId}`,
    ...overrides,
  }
}

describe('lineage registry', () => {
  it('opens lineage domain and closes on dispose', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'))
    expect(registry.roots()).toEqual([ROOT])
    expect(stub.closedDomains).toEqual([])
    await stub.dispose()
    expect(stub.closedDomains).toEqual(['better_quotes_lineage'])
  })

  it('fails loud when storage backend is absent', async () => {
    const stub = createHostStub({ failDomainOpen: new Error('backend-not-found: no backend routed for better_quotes_lineage') })
    await expect(openLineageRegistry(stub.services)).rejects.toThrow(/backend-not-found/u)
  })

  it('recordFork persists across domain reopen', async () => {
    const stub = createHostStub()
    const first = await openLineageRegistry(stub.services)
    await first.recordFork(edgeOf('session-1'))
    await stub.dispose()

    const registry = await openLineageRegistry(stub.services)
    expect(registry.treeOf(ROOT)?.edges.map(edge => edge.childSessionId)).toEqual(['session-1'])
    await registry.recordFork(edgeOf('session-2'))
    expect(registry.childrenOf(String(ROOT)).map(edge => edge.childSessionId)).toEqual(['session-1', 'session-2'])
    await stub.dispose()
    expect(stub.closedDomains).toEqual(['better_quotes_lineage', 'better_quotes_lineage'])
  })

  it('recordFork upserts edge by child session id', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)

    await registry.recordFork(edgeOf('session-1'), { path: '/docs/notes.md', contentHash: 'hash-1' })
    const tree = registry.treeOf(ROOT)
    expect(tree?.root).toEqual({ kind: 'document', id: ROOT, path: '/docs/notes.md', contentHash: 'hash-1' })
    expect(tree?.nodes.map(node => String(node.id))).toEqual(['/docs/notes.md', 'session-1'])
    expect(tree?.edges).toHaveLength(1)
    expect(tree?.edges[0]).toMatchObject({
      childSessionId: 'session-1',
      rootDocumentId: ROOT,
      parentNode: { kind: 'document', id: String(ROOT) },
      quote: 'bold fact',
      createdAt: '2026-01-01T00:00:00.000Z',
    })

    // Same child, same parent: replaced, never appended.
    await registry.recordFork(edgeOf('session-1', { quote: 'a second quote' }))
    const upserted = registry.treeOf(ROOT)
    expect(upserted?.edges).toHaveLength(1)
    expect(upserted?.edges[0]?.quote).toBe('a second quote')
    expect(upserted?.nodes).toHaveLength(2)
  })

  it('recordFork rejects a second parent for one child', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1', { parentNode: { kind: 'session', id: NodeId('session-parent') } }))
    await expect(registry.recordFork(edgeOf('session-1'))).rejects.toThrow(/already has parent/u)
    const secondParent = registry.forest().flatMap(tree => tree.edges).filter(edge => edge.childSessionId === 'session-1')
    expect(secondParent).toHaveLength(1)
    expect(secondParent[0]?.parentNode).toEqual({ kind: 'session', id: 'session-parent' })
  })

  it('recordFork upserts stale flag without changing the tree', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'))
    const before = registry.treeOf(ROOT)

    await registry.recordFork(edgeOf('session-1', { stale: true }))
    const after = registry.treeOf(ROOT)
    expect(after?.edges[0]?.stale).toBe(true)
    expect(after?.edges[0]?.parentNode).toEqual(before?.edges[0]?.parentNode)
    expect(after?.edges[0]?.quote).toBe(before?.edges[0]?.quote)
    expect(after?.edges).toHaveLength(before?.edges?.length ?? 0)
    expect(after?.nodes).toEqual(before?.nodes)
  })

  it('stale edge keeps parent and child relations', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'))
    await registry.recordFork(edgeOf('session-2', { parentNode: { kind: 'session', id: NodeId('session-1') } }))
    await registry.recordFork(edgeOf('session-1', { stale: true }))

    expect(registry.childrenOf(String(ROOT)).map(edge => edge.childSessionId)).toEqual(['session-1'])
    expect(registry.childrenOf('session-1').map(edge => edge.childSessionId)).toEqual(['session-2'])
    const edges = registry.treeOf(ROOT)?.edges ?? []
    expect(edges.find(edge => edge.childSessionId === 'session-1')?.stale).toBe(true)
    expect(edges.find(edge => edge.childSessionId === 'session-2')?.stale).toBeUndefined()
  })

  it('childrenOf returns edges by parent node id', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'))
    await registry.recordFork(edgeOf('session-2', { parentNode: { kind: 'session', id: NodeId('session-1') } }))
    await registry.recordFork(edgeOf('session-3', {
      rootDocumentId: OTHER_ROOT,
      parentNode: { kind: 'document', id: NodeId(String(OTHER_ROOT)) },
    }))

    expect(registry.childrenOf(String(ROOT)).map(edge => edge.childSessionId)).toEqual(['session-1'])
    expect(registry.childrenOf('session-1').map(edge => edge.childSessionId)).toEqual(['session-2'])
    expect(registry.childrenOf(String(OTHER_ROOT)).map(edge => edge.childSessionId)).toEqual(['session-3'])
    expect(registry.childrenOf('session-unknown')).toEqual([])
  })

  it('treeOf returns undefined for unknown root', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    expect(registry.treeOf(ROOT)).toBeUndefined()
    expect(registry.treeOf(RootDocumentId('/docs/missing.md'))).toBeUndefined()
  })

  it('treeOf returns the whole tree for a known root', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'))
    await registry.recordFork(edgeOf('session-2', { parentNode: { kind: 'session', id: NodeId('session-1') } }))
    const tree = registry.treeOf(ROOT)
    expect(tree?.root.kind).toBe('document')
    expect(tree?.nodes).toHaveLength(3)
    expect(tree?.edges).toHaveLength(2)
  })

  it('roots and forest enumerate every lineage tree', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'))
    await registry.recordFork(edgeOf('session-9', {
      rootDocumentId: OTHER_ROOT,
      parentNode: { kind: 'document', id: NodeId(String(OTHER_ROOT)) },
    }))

    expect(registry.roots()).toEqual([ROOT, OTHER_ROOT].sort())
    const forest = registry.forest()
    expect(forest.map(tree => String(tree.root.id))).toEqual(registry.roots())
    for (const tree of forest) {
      expect(registry.treeOf(tree.root.id)).toEqual(tree)
    }
  })

  it('roots and forest return empty collections for an empty registry', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    expect(registry.roots()).toEqual([])
    expect(registry.forest()).toEqual([])
  })

  it('rejects a document parent outside its own tree', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await expect(registry.recordFork(edgeOf('session-1', {
      parentNode: { kind: 'document', id: NodeId(String(OTHER_ROOT)) },
    }))).rejects.toThrow(/must be the root of its tree/u)
  })

  it('rejects an edge that would close a cycle', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1', { parentNode: { kind: 'session', id: NodeId('session-parent') } }))
    await expect(registry.recordFork(edgeOf('session-parent', {
      parentNode: { kind: 'session', id: NodeId('session-1') },
    }))).rejects.toThrow(/cycle/u)
  })

  it('parentOf returns the edge leading to the parent node', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'))
    await registry.recordFork(edgeOf('session-2', { parentNode: { kind: 'session', id: NodeId('session-1') } }))

    const parent = registry.parentOf('session-2')
    expect(parent).toMatchObject({
      childSessionId: 'session-2',
      parentNode: { kind: 'session', id: 'session-1' },
      quote: 'bold fact',
    })
    expect(parent?.anchor).toEqual({ exact: 'bold fact', prefix: 'Some ', suffix: ' here.', offsetHint: 12 })
    // The same edge the parent's own children listing returns, so both directions agree.
    expect(registry.childrenOf(String(parent?.parentNode.id)).map(edge => edge.childSessionId)).toEqual(['session-2'])
  })

  it('parentOf returns undefined for a document root', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'))
    expect(registry.parentOf(String(ROOT))).toBeUndefined()
  })

  it('parentOf returns undefined for an unknown node', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'))
    expect(registry.parentOf('session-unknown')).toBeUndefined()
  })

  it('tombstone keeps quote and disables jump', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'), { path: '/docs/notes.md', contentHash: 'hash-1' })

    await registry.tombstone('session-1')

    const tree = registry.treeOf(ROOT)
    const node = tree?.nodes.find(candidate => String(candidate.id) === 'session-1')
    expect(node?.tombstone).toBe(true)
    // The quote snapshot survives: only the session is gone, not the relationship.
    expect(tree?.edges).toHaveLength(1)
    expect(tree?.edges[0]?.quote).toBe('bold fact')
    expect(registry.treeOf(ROOT)?.root.contentHash).toBe('hash-1')
    expect(tree?.nodes.find(candidate => String(candidate.id) === String(ROOT))?.tombstone).toBeUndefined()
  })

  it('tombstone preserves parent and child edges', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'))
    await registry.recordFork(edgeOf('session-2', { parentNode: { kind: 'session', id: NodeId('session-1') } }))

    await registry.tombstone('session-1')

    expect(registry.childrenOf(String(ROOT)).map(edge => edge.childSessionId)).toEqual(['session-1'])
    expect(registry.childrenOf('session-1').map(edge => edge.childSessionId)).toEqual(['session-2'])
    expect(registry.parentOf('session-2')?.parentNode).toEqual({ kind: 'session', id: 'session-1' })
    expect(registry.forest()).toHaveLength(1)
  })

  it('rejects a tombstone for a session no tree holds', async () => {
    const stub = createHostStub()
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeOf('session-1'))
    await expect(registry.tombstone('session-unknown')).rejects.toThrow(/no lineage tree holds session session-unknown/u)
    expect(registry.treeOf(ROOT)?.nodes).toHaveLength(2)
  })

  it('rebuild reconstructs forest from session messages', async () => {
    const stub = createHostStub()
    stub.persistSession('session-1', [loggedForkEvent(metadataOf('session-1'), Date.parse('2026-02-01T00:00:00.000Z'))])
    stub.persistSession('session-2', [loggedForkEvent(metadataOf('session-2', {
      source: { kind: 'session', sessionId: 'session-1', messageId: 'message-1', seq: 0 },
      anchor: { messageId: 'message-1', seq: 0, exact: 'bold', offsetHint: 4 },
      parentChain: [{ kind: 'document', id: String(ROOT) }, { kind: 'session', id: 'session-1' }],
    }), Date.parse('2026-02-02T00:00:00.000Z'))])

    const registry = await openLineageRegistry(stub.services)
    await registry.rebuild()

    const tree = registry.treeOf(ROOT)
    expect(tree?.edges.map(edge => edge.childSessionId)).toEqual(['session-1', 'session-2'])
    expect(tree?.edges[1]?.parentNode).toEqual({ kind: 'session', id: 'session-1' })
    expect(tree?.edges[1]?.createdAt).toBe('2026-02-02T00:00:00.000Z')
    expect(tree?.root).toEqual({ kind: 'document', id: ROOT, path: '/docs/notes.md', contentHash: 'hash-1' })
    expect(registry.parentOf('session-2')?.parentNode.id).toBe('session-1')
  })

  it('rebuild carries a translation marker from the logged message onto the edge', async () => {
    const stub = createHostStub()
    const translation = { translationId: 'tr-abcd1234', unitId: 'block-1', unitTextHash: 'body-hash' }
    stub.persistSession('session-1', [loggedForkEvent(
      metadataOf('session-1', {
        source: { kind: 'session', sessionId: 'engine-1', messageId: 'message-3', seq: 3 },
        anchor: { messageId: 'message-3', seq: 3, exact: '第一段', offsetHint: 1 },
        quote: '第一段',
        translation,
      }),
      Date.parse('2026-02-01T00:00:00.000Z'),
    )])

    const registry = await openLineageRegistry(stub.services)
    await registry.rebuild()

    // The marker is edge state: the tree re-hangs the quote under its translation from it, and the quoted
    // text, the anchor, and the parent chain stay exactly as the message logged them.
    expect(registry.parentOf('session-1')).toMatchObject({
      childSessionId: 'session-1',
      quote: '第一段',
      translation,
      parentNode: { kind: 'document', id: ROOT },
    })

    // A reopened domain reads the record back through the table's schema, marker included.
    await stub.dispose()
    const reopened = await openLineageRegistry(stub.services)
    expect(reopened.parentOf('session-1')?.translation).toEqual(translation)
  })

  it('rebuild ignores sessions without lineage envelope', async () => {
    const stub = createHostStub()
    stub.persistSession('session-plain', [{
      type: 'user/message',
      time: Date.parse('2026-02-03T00:00:00.000Z'),
      data: { id: 'message-plain', role: 'user', content: [{ type: 'text', text: 'just a plain question' }], source: { kind: 'user' } },
    }])

    const registry = await openLineageRegistry(stub.services)
    await registry.rebuild()

    expect(registry.forest()).toEqual([])
    expect(registry.roots()).toEqual([])
  })

  it('rebuild scans persisted sessions when none are live', async () => {
    const stub = createHostStub()
    // No session is live: the corpus is what a restart finds on disk.
    stub.persistSession('session-1', [loggedForkEvent(metadataOf('session-1'), Date.parse('2026-02-01T00:00:00.000Z'))])
    const registry = await openLineageRegistry(stub.services)
    expect(stub.sessions).toEqual([])

    await registry.rebuild()

    expect(registry.childrenOf(String(ROOT)).map(edge => edge.childSessionId)).toEqual(['session-1'])
  })

  it('rebuild is independent of session scan order', async () => {
    const forward = createHostStub()
    const reverse = createHostStub()
    for (const [stub, ids] of [[forward, ['session-1', 'session-2', 'session-3']], [reverse, ['session-3', 'session-1', 'session-2']]] as const) {
      for (const id of ids) {
        stub.persistSession(id, [loggedForkEvent(metadataOf(id), Date.parse('2026-02-01T00:00:00.000Z'))])
      }
    }

    const first = await openLineageRegistry(forward.services, FIXED_CLOCK)
    const second = await openLineageRegistry(reverse.services, FIXED_CLOCK)
    await first.rebuild()
    await second.rebuild()

    expect(first.exportSnapshot()).toBe(second.exportSnapshot())
  })
})
