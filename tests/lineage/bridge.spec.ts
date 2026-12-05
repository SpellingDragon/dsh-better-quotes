/** Lineage bridge: one derived JSON document per write pass, written to every workspace root. */
import { describe, expect, it } from 'vitest'
import { FsError } from '@deepseek-ai/dsh-fs'
import { apply, lineageHost } from '../../src/index.ts'
import { documentRootId } from '../../src/lineage/anchor.ts'
import { writeLineageBridge } from '../../src/lineage/bridge.ts'
import { openLineageRegistry } from '../../src/lineage/registry.ts'
import { LINEAGE_BRIDGE_FILE } from '../../src/lineage/transport.ts'
import { NodeId } from '../../src/lineage/types.ts'
import { createHostStub, loggedForkEvent } from './host-stub.ts'

const FIXED_CLOCK = () => new Date('2026-03-04T05:06:07.000Z')
const ROOT = documentRootId('/docs/notes.md')

interface BridgeDocument {
  version: number
  generatedAt: string
  forest: { root: { path: string }; nodes: { id: string; tombstone?: boolean }[]; edges: { from: string; to: string; stale?: boolean }[] }[]
}

function edgeFor(childSessionId: string): Parameters<Awaited<ReturnType<typeof openLineageRegistry>>['recordFork']>[0] {
  return {
    childSessionId,
    rootDocumentId: ROOT,
    parentNode: { kind: 'document', id: NodeId(String(ROOT)) },
    quote: 'bold fact',
    anchor: { exact: 'bold fact', prefix: 'Some ', suffix: ' here.', offsetHint: 12 },
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

describe('lineage bridge', () => {
  it('writes lineage bridge to the frozen workspace path', async () => {
    const stub = createHostStub({ workspaces: ['/ws/alpha'] })
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeFor('session-1'), { path: '/docs/notes.md', contentHash: 'hash-1' })

    await writeLineageBridge(stub.services, registry, FIXED_CLOCK)

    const written = stub.files.get(`/ws/alpha/${LINEAGE_BRIDGE_FILE}`)
    expect(written).toBeDefined()
    expect(stub.files.has('/ws/alpha/.better-quotes/lineage.json')).toBe(true)
    const document = JSON.parse(written ?? '{}') as BridgeDocument
    expect(document.version).toBe(1)
    expect(document.generatedAt).toBe('2026-03-04T05:06:07.000Z')
    expect(document.forest[0]?.root.path).toBe('/docs/notes.md')
    expect(document.forest[0]?.edges).toEqual([
      { from: '/docs/notes.md', to: 'session-1', quote: 'bold fact', anchor: { exact: 'bold fact', prefix: 'Some ', suffix: ' here.', offsetHint: 12 } },
    ])
    // The client reads the same frozen constant, so one literal names the file on both sides.
    expect(LINEAGE_BRIDGE_FILE).toBe('.better-quotes/lineage.json')
  })

  it('reports bridge write failure instead of skipping silently', async () => {
    const stub = createHostStub({ failBridgeWrite: new Error('EROFS: read-only file system') })
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeFor('session-1'))

    await expect(writeLineageBridge(stub.services, registry, FIXED_CLOCK)).rejects.toThrow(/cannot write the lineage bridge to \/ws\/alpha/u)
    expect(stub.logs.map(entry => entry.level)).toContain('error')
    expect(stub.logs.at(-1)?.message).toContain('cannot write the lineage bridge')
    expect(stub.files.size).toBe(0)
  })

  it('skips a sandbox-fenced workspace root and writes the writable one', async () => {
    const stub = createHostStub({ workspaces: ['/ws/active', '/ws/inactive'], fencedWorkspaces: ['/ws/inactive'] })
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeFor('session-1'))

    await writeLineageBridge(stub.services, registry, FIXED_CLOCK)

    expect(stub.files.has(`/ws/inactive/${LINEAGE_BRIDGE_FILE}`)).toBe(false)
    const document = JSON.parse(stub.files.get(`/ws/active/${LINEAGE_BRIDGE_FILE}`) ?? '{}') as BridgeDocument
    expect(document.forest[0]?.edges.map(edge => edge.to)).toEqual(['session-1'])
    // A fence is the expected state of an inactive workspace, not a transport failure.
    expect(stub.logs.filter(entry => entry.level === 'error')).toEqual([])
    expect(stub.logs.some(entry => entry.level === 'debug' && entry.message.includes('/ws/inactive'))).toBe(true)
  })

  it('returns without throwing when the sandbox fences every workspace root', async () => {
    const stub = createHostStub({ workspaces: ['/ws/active'], fencedWorkspaces: ['/ws/active'] })
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeFor('session-1'))

    await expect(writeLineageBridge(stub.services, registry, FIXED_CLOCK)).resolves.toBeUndefined()

    expect(stub.files.size).toBe(0)
    expect(stub.logs.at(-1)).toMatchObject({ level: 'warn' })
    expect(stub.logs.at(-1)?.message).toContain('no writable workspace root')
  })

  it('skips a root whose provider wraps the sandbox denial', async () => {
    const denial = new FsError('cannot write "x": file access denied under workspace-write mode', 'FS_SANDBOX_DENIED')
    const stub = createHostStub({
      workspaces: ['/ws/active'],
      failBridgeWrite: new Error('fs provider refused the write', { cause: denial }),
    })
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeFor('session-1'))

    await expect(writeLineageBridge(stub.services, registry, FIXED_CLOCK)).resolves.toBeUndefined()
    expect(stub.files.size).toBe(0)
    expect(stub.logs.filter(entry => entry.level === 'error')).toEqual([])
  })

  it('reports a missing workspace root instead of writing an empty forest', async () => {
    const stub = createHostStub({ workspaces: [] })
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeFor('session-1'))

    await writeLineageBridge(stub.services, registry, FIXED_CLOCK)
    expect(stub.files.size).toBe(0)
    expect(stub.logs.at(-1)).toMatchObject({ level: 'warn' })
  })

  it('asks the sandbox for the pass policy on every workspace root', async () => {
    const stub = createHostStub({ workspaces: ['/ws/alpha', '/ws/beta'], deploymentRoot: '/app' })
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeFor('session-1'))

    await writeLineageBridge(stub.services, registry, FIXED_CLOCK, {
      mode: 'workspace-write',
      workspaceRoot: '/ws/alpha',
    })

    // The pass hands the same policy to every write; the sandbox itself admits only its own root.
    expect(stub.writes.map(write => write.policy)).toEqual([
      { mode: 'workspace-write', workspaceRoot: '/ws/alpha' },
      { mode: 'workspace-write', workspaceRoot: '/ws/alpha' },
    ])
    expect(stub.files.has(`/ws/alpha/${LINEAGE_BRIDGE_FILE}`)).toBe(true)
    expect(stub.files.has(`/ws/beta/${LINEAGE_BRIDGE_FILE}`)).toBe(false)
  })

  it('writes nothing when the deployment fallback root does not contain the workspace', async () => {
    const stub = createHostStub({ workspaces: ['/ws/alpha'], deploymentRoot: '/app' })
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeFor('session-1'))

    // No policy: the pass runs under the sandbox's configured fallback root, which does not cover the
    // workspace, so every root is fenced — the state this writer cannot get out of on its own.
    await writeLineageBridge(stub.services, registry, FIXED_CLOCK)

    expect(stub.writes.map(write => write.policy)).toEqual([undefined])
    expect(stub.files.size).toBe(0)
    expect(stub.logs.at(-1)?.message).toContain('no writable workspace root')
  })

  it('writes identical bridge bytes to every workspace root', async () => {
    const stub = createHostStub({ workspaces: ['/ws/beta', '/ws/alpha'] })
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeFor('session-1'))

    await writeLineageBridge(stub.services, registry, FIXED_CLOCK)

    const alpha = stub.files.get('/ws/alpha/.better-quotes/lineage.json')
    const beta = stub.files.get('/ws/beta/.better-quotes/lineage.json')
    expect(alpha).toBeDefined()
    expect(beta).toBe(alpha)
    const document = JSON.parse(alpha ?? '{}') as BridgeDocument
    expect(document.generatedAt).toBe('2026-03-04T05:06:07.000Z')
  })

  it('rewrites bridge after deletion', async () => {
    const stub = createHostStub({ workspaces: ['/ws/alpha'] })
    const registry = await openLineageRegistry(stub.services)
    await registry.recordFork(edgeFor('session-1'))
    await writeLineageBridge(stub.services, registry, FIXED_CLOCK)

    stub.files.delete('/ws/alpha/.better-quotes/lineage.json')
    expect(stub.files.size).toBe(0)

    await registry.recordFork(edgeFor('session-2'))
    await writeLineageBridge(stub.services, registry, FIXED_CLOCK)
    const document = JSON.parse(stub.files.get('/ws/alpha/.better-quotes/lineage.json') ?? '{}') as BridgeDocument
    expect(document.forest[0]?.edges.map(edge => edge.to)).toEqual(['session-1', 'session-2'])
  })

  it('bridge reflects tombstone and rebuild', async () => {
    const stub = createHostStub({ workspaces: ['/ws/alpha'] })
    const registry = await openLineageRegistry(stub.services, FIXED_CLOCK)
    await registry.recordFork(edgeFor('session-1'), { path: '/docs/notes.md', contentHash: 'hash-1' })

    await registry.tombstone('session-1')
    await writeLineageBridge(stub.services, registry, FIXED_CLOCK)
    const tombstoned = JSON.parse(stub.files.get('/ws/alpha/.better-quotes/lineage.json') ?? '{}') as BridgeDocument
    expect(tombstoned.forest[0]?.nodes.find(node => node.id === 'session-1')?.tombstone).toBe(true)
    expect(tombstoned.forest[0]?.edges.map(edge => edge.to)).toEqual(['session-1'])

    // A lost index is rebuilt from the persisted message, and the bridge follows the rebuilt forest.
    stub.wipeRecords()
    stub.persistSession('session-1', [loggedForkEvent({
      source: { kind: 'document', documentPath: '/docs/notes.md', contentHash: 'hash-1' },
      anchor: { exact: 'bold fact', prefix: 'Some ', suffix: ' here.', offsetHint: 12 },
      parentChain: [{ kind: 'document', id: String(ROOT) }],
      quote: 'bold fact',
    }, Date.parse('2026-01-01T00:00:00.000Z'))])
    expect(registry.forest()).toEqual([])

    await registry.rebuild()
    await writeLineageBridge(stub.services, registry, FIXED_CLOCK)
    const rebuilt = JSON.parse(stub.files.get('/ws/alpha/.better-quotes/lineage.json') ?? '{}') as BridgeDocument
    expect(rebuilt.forest[0]?.edges.map(edge => edge.to)).toEqual(['session-1'])
    expect(rebuilt.forest[0]?.root.path).toBe('/docs/notes.md')
    expect(rebuilt.generatedAt).toBe('2026-03-04T05:06:07.000Z')
  })

  it('writes initial bridge when apply completes', async () => {
    const stub = createHostStub({ workspaces: ['/ws/alpha'] })
    apply(stub.ctx)
    const host = await lineageHost(stub.ctx)
    await host.createQuoteFork({
      source: { kind: 'document', documentPath: '/docs/notes.md', contentHash: 'hash-1' },
      anchor: { exact: 'bold fact', prefix: 'Some ', suffix: ' here.', offsetHint: 12 },
      quote: 'bold fact',
    })

    // A fresh context whose registry already holds records: the entry writes the bridge on open.
    const restarted = createHostStub({ workspaces: ['/ws/alpha'] })
    apply(restarted.ctx)
    const reopened = await lineageHost(restarted.ctx)
    expect(restarted.files.has('/ws/alpha/.better-quotes/lineage.json')).toBe(true)
    const document = JSON.parse(restarted.files.get('/ws/alpha/.better-quotes/lineage.json') ?? '{}') as BridgeDocument
    expect(document.version).toBe(1)
    expect(document.forest).toEqual([])
    expect(reopened.exportSnapshot()).toContain('version: 1')
  })
})
