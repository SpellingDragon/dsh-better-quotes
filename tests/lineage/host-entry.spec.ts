/**
 * Consumer anchors: drive the real Host entry and call the data layer it exposes.
 *
 * Every case goes `apply(stub ctx)` → `lineageHost(ctx)` → production API. No hand-built registry and
 * no stubbed lineage module: the same wiring a dsh process would run.
 */
import { describe, expect, it } from 'vitest'
import { CommandId } from '@deepseek-ai/dsh-commands'
import { apply, inject, lineageHost, name } from '../../src/index.ts'
import { captureDocumentAnchor, contentHash, documentRootId } from '../../src/lineage/anchor.ts'
import { formatQuoteForkMessage, parseLineageMetadata } from '../../src/lineage/metadata.ts'
import { LINEAGE_ANALYSIS_TOOLS, LINEAGE_ANALYZE_COMMAND, LINEAGE_BRIDGE_FILE } from '../../src/lineage/transport.ts'
import { NodeId, type LineageMetadata, type LineageSource } from '../../src/lineage/types.ts'
import { createHostStub, firstUserText, loggedForkEvent, type HostStub } from './host-stub.ts'

const SOURCE_TEXT = '# Notes\n\nSome bold fact here.\n'
const RENDERED = 'Notes\n\nSome bold fact here.\n'

/** The lineage metadata one client-created child's first message carries. */
const CLIENT_FORK_METADATA: LineageMetadata = {
  source: { kind: 'document', documentPath: '/docs/notes.md', contentHash: 'hash-1' },
  anchor: { exact: 'bold fact', prefix: 'Notes\n\nSome ', suffix: ' here.\n', offsetHint: 12 },
  parentChain: [{ kind: 'document', id: String(documentRootId('/docs/notes.md')) }],
  quote: 'bold fact',
}

async function bind(stub: HostStub = createHostStub({ workspaces: ['/ws/alpha'] })): Promise<{
  stub: HostStub
  host: Awaited<ReturnType<typeof lineageHost>>
  source: LineageSource
  anchor: ReturnType<typeof captureDocumentAnchor>
}> {
  apply(stub.ctx)
  const host = await lineageHost(stub.ctx)
  const start = RENDERED.indexOf('bold fact')
  const source: LineageSource = {
    kind: 'document',
    documentPath: '/docs/notes.md',
    contentHash: await contentHash(SOURCE_TEXT),
  }
  return { stub, host, source, anchor: captureDocumentAnchor(RENDERED, start, start + 'bold fact'.length) }
}

describe('dsh-better-quotes host entry', () => {
  it('host entry wires registry fork snapshot and transport', async () => {
    const { stub, host, source, anchor } = await bind()

    expect(name).toBe('dsh-better-quotes')
    expect(inject).toEqual([
      'storageDomain',
      'sessionQuery',
      'agents',
      'fs',
      'workspaceRegistry',
      'commands',
      'attachments',
    ])

    const fork = await host.createQuoteFork({ source, anchor, quote: 'bold fact' })
    expect(String(fork.childSessionId)).toMatch(/^quote-fork-/u)
    expect(stub.sessions.map(session => session.id)).toEqual([fork.childSessionId])

    // registry: navigation
    expect(host.registry.childrenOf(String(documentRootId('/docs/notes.md')))).toHaveLength(1)
    expect(host.registry.roots()).toEqual([documentRootId('/docs/notes.md')])

    // snapshot: derived YAML export
    expect(host.exportSnapshot()).toContain('version: 1')

    // transport: the derived bridge landed on the workspace root
    const bridge = stub.files.get(`/ws/alpha/${LINEAGE_BRIDGE_FILE}`)
    expect(bridge).toBeDefined()
    expect(JSON.parse(bridge ?? '{}')).toMatchObject({ version: 1 })

    await stub.dispose()
  })

  it('host entry disposes registry domain on unload', async () => {
    const stub = createHostStub()
    apply(stub.ctx)
    const host = await lineageHost(stub.ctx)
    await host.registry.recordFork({
      childSessionId: 'session-1',
      rootDocumentId: documentRootId('/docs/notes.md'),
      parentNode: { kind: 'document', id: NodeId(String(documentRootId('/docs/notes.md'))) },
      quote: 'bold fact',
      anchor: { exact: 'bold fact', prefix: '', suffix: '', offsetHint: 0 },
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    expect(stub.closedDomains).toEqual([])

    await stub.dispose()
    expect(stub.closedDomains).toEqual(['better_quotes_lineage'])
  })

  it('host entry opens registry domain via apply', async () => {
    const stub = createHostStub()
    expect(stub.records.size).toBe(0)
    apply(stub.ctx)
    const host = await lineageHost(stub.ctx)
    expect(stub.records.has('better_quotes_lineage')).toBe(true)
    expect(host.registry.roots()).toEqual([])
    await stub.dispose()
  })

  it('host entry exposes createQuoteFork through apply', async () => {
    const { stub, host, source, anchor } = await bind()
    const result = await host.createQuoteFork({ source, anchor, quote: 'bold fact', question: 'Why?' })

    expect(stub.sessions).toHaveLength(1)
    expect(stub.agents[0]?.followups).toHaveLength(1)
    const metadata = parseLineageMetadata(firstUserText(stub.session(String(result.childSessionId))) ?? '')
    expect(metadata?.quote).toBe('bold fact')
    expect(firstUserText(stub.session(String(result.childSessionId)))).toContain('Why?')
    await stub.dispose()
  })

  it('host entry quote-fork appears in childrenOf', async () => {
    const { stub, host, source, anchor } = await bind()
    const fork = await host.createQuoteFork({ source, anchor, quote: 'bold fact' })

    const children = host.registry.childrenOf(String(documentRootId('/docs/notes.md')))
    expect(children.map(edge => edge.childSessionId)).toEqual([String(fork.childSessionId)])
    expect(children[0]?.quote).toBe('bold fact')
    await stub.dispose()
  })

  it('host entry exposes treeOf and childrenOf', async () => {
    const { stub, host, source, anchor } = await bind()
    const fork = await host.createQuoteFork({ source, anchor, quote: 'bold fact' })

    const rootId = documentRootId('/docs/notes.md')
    const tree = host.registry.treeOf(rootId)
    expect(tree?.root.path).toBe('/docs/notes.md')
    expect(tree?.nodes.map(node => String(node.id))).toEqual(['/docs/notes.md', String(fork.childSessionId)])
    expect(host.registry.childrenOf(String(rootId))).toHaveLength(1)
    expect(host.registry.childrenOf('session-unknown')).toEqual([])
    await stub.dispose()
  })

  it('host entry exposes roots and forest', async () => {
    const { stub, host, source, anchor } = await bind()
    await host.createQuoteFork({ source, anchor, quote: 'bold fact' })

    expect(host.registry.roots()).toEqual([documentRootId('/docs/notes.md')])
    const forest = host.registry.forest()
    expect(forest).toHaveLength(1)
    expect(forest[0]?.edges).toHaveLength(1)
    expect(JSON.parse(stub.files.get('/ws/alpha/.better-quotes/lineage.json') ?? '{}')).toMatchObject({
      forest: [{ root: { path: '/docs/notes.md' } }],
    })
    await stub.dispose()
  })

  it('host entry exposes exportSnapshot', async () => {
    const { stub, host, source, anchor } = await bind()
    const fork = await host.createQuoteFork({ source, anchor, quote: 'bold fact' })
    const snapshot = host.exportSnapshot()
    expect(snapshot).toContain('version: 1')
    expect(snapshot).toContain(`to: ${String(fork.childSessionId)}`)
    expect(host.registry.forest()).toHaveLength(1)
    await stub.dispose()
  })

  it('host entry writes bridge on registry change', async () => {
    const { stub, host, source, anchor } = await bind()
    expect(JSON.parse(stub.files.get('/ws/alpha/.better-quotes/lineage.json') ?? '{}')).toMatchObject({ forest: [] })

    const fork = await host.createQuoteFork({ source, anchor, quote: 'bold fact', createdAt: '2026-01-01T00:00:00.000Z' })
    const afterFork = JSON.parse(stub.files.get('/ws/alpha/.better-quotes/lineage.json') ?? '{}') as {
      forest: { edges: { to: string }[] }[]
    }
    expect(afterFork.forest[0]?.edges.map(edge => edge.to)).toEqual([String(fork.childSessionId)])

    await host.registry.recordFork({
      childSessionId: 'session-2',
      rootDocumentId: documentRootId('/docs/notes.md'),
      parentNode: { kind: 'document', id: NodeId(String(documentRootId('/docs/notes.md'))) },
      quote: 'second fragment',
      anchor: { exact: 'second fragment', prefix: '', suffix: '', offsetHint: 0 },
      createdAt: '2026-01-02T00:00:00.000Z',
    })
    await host.writeBridge()
    const afterRecord = JSON.parse(stub.files.get('/ws/alpha/.better-quotes/lineage.json') ?? '{}') as {
      forest: { edges: { to: string }[] }[]
    }
    expect(afterRecord.forest[0]?.edges.map(edge => edge.to)).toEqual([String(fork.childSessionId), 'session-2'])
    await stub.dispose()
  })

  it('host entry exposes parentOf for back navigation', async () => {
    const { stub, host, source, anchor } = await bind()
    const fork = await host.createQuoteFork({ source, anchor, quote: 'bold fact' })
    const nested = await host.createQuoteFork({
      source: {
        kind: 'session',
        sessionId: String(fork.childSessionId),
        messageId: String(fork.messageId),
        seq: 0,
      },
      anchor: { messageId: String(fork.messageId), seq: 0, exact: 'bold fact', offsetHint: 12 },
      quote: 'bold fact',
      parentChain: fork.metadata.parentChain,
    })

    const parent = host.registry.parentOf(String(nested.childSessionId))
    expect(String(parent?.parentNode.id)).toBe(String(fork.childSessionId))
    expect(parent?.quote).toBe('bold fact')
    // A document root has no parent to return to.
    expect(host.registry.parentOf(String(documentRootId('/docs/notes.md')))).toBeUndefined()
    await stub.dispose()
  })

  it('host entry tombstone reflects in snapshot', async () => {
    const { stub, host, source, anchor } = await bind()
    const fork = await host.createQuoteFork({ source, anchor, quote: 'bold fact' })

    await host.tombstone(String(fork.childSessionId))

    const snapshot = host.exportSnapshot()
    expect(snapshot).toContain('tombstone: true')
    // The quote survives and the child is still navigable back to its root.
    expect(snapshot).toContain('quote: bold fact')
    expect(String(host.registry.parentOf(String(fork.childSessionId))?.parentNode.id)).toBe('/docs/notes.md')
    const bridge = JSON.parse(stub.files.get('/ws/alpha/.better-quotes/lineage.json') ?? '{}') as {
      forest: { nodes: { id: string; tombstone?: boolean }[] }[]
    }
    expect(bridge.forest[0]?.nodes.find(node => node.id === String(fork.childSessionId))?.tombstone).toBe(true)
    await stub.dispose()
  })

  it('host entry rebuild restores lost registry', async () => {
    const { stub, host, source, anchor } = await bind()
    const fork = await host.createQuoteFork({ source, anchor, quote: 'bold fact' })
    const firstMessage = firstUserText(stub.session(String(fork.childSessionId))) ?? ''
    // The message survives the index: the log is the truth, the registry only indexes it.
    stub.persistSession(String(fork.childSessionId), stub.session(String(fork.childSessionId))?.events ?? [])
    expect(firstMessage).toContain('bold fact')

    stub.wipeRecords()
    expect(host.registry.forest()).toEqual([])

    await host.rebuild()

    expect(host.registry.childrenOf('/docs/notes.md').map(edge => edge.childSessionId)).toEqual([String(fork.childSessionId)])
    const snapshot = host.exportSnapshot()
    expect(snapshot).toContain(`to: ${String(fork.childSessionId)}`)
    await stub.dispose()
  })

  it('host entry records client quote-fork through session event', async () => {
    const { stub, host } = await bind()
    const childId = 'session-from-client'
    const text = formatQuoteForkMessage({
      source: { kind: 'document', documentPath: '/docs/notes.md', contentHash: 'hash-1' },
      anchor: { exact: 'bold fact', prefix: 'Notes\n\nSome ', suffix: ' here.\n', offsetHint: 12 },
      parentChain: [{ kind: 'document', id: String(documentRootId('/docs/notes.md')) }],
      quote: 'bold fact',
    })

    // A browser-created child appends its first message; the Host sees only that append.
    await stub.emitSessionEvent(childId, {
      type: 'user/message',
      time: Date.parse('2026-02-01T00:00:00.000Z'),
      data: { id: 'message-client', role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } },
    })

    expect(host.registry.childrenOf('/docs/notes.md').map(edge => edge.childSessionId)).toEqual([childId])
    // The bridge is refreshed from the observed edge, so the client sees its own fork on re-read.
    const bridge = JSON.parse(stub.files.get('/ws/alpha/.better-quotes/lineage.json') ?? '{}') as {
      forest: { edges: { to: string }[] }[]
    }
    expect(bridge.forest[0]?.edges.map(edge => edge.to)).toEqual([childId])
    await stub.dispose()
  })

  it('host entry writes an observed fork into the bridge when the child owns the workspace root', async () => {
    // The client mints a quote-fork child in the reader's own root, so the Host's sandbox makes that root
    // writable for the pass that follows the append.
    const { stub, host } = await bind(createHostStub({
      workspaces: ['/ws/alpha'],
      deploymentRoot: '/app',
      sessionCwd: '/ws/alpha',
    }))
    expect(stub.files.size).toBe(0)

    await stub.emitSessionCreated('/ws/alpha')
    await stub.emitSessionEvent('session-from-client', loggedForkEvent(CLIENT_FORK_METADATA, Date.parse('2026-02-01T00:00:00.000Z')))

    expect(host.registry.childrenOf('/docs/notes.md').map(edge => edge.childSessionId)).toEqual(['session-from-client'])
    const bridge = JSON.parse(stub.files.get(`/ws/alpha/${LINEAGE_BRIDGE_FILE}`) ?? '{}') as {
      forest: { edges: { to: string }[] }[]
    }
    expect(bridge.forest[0]?.edges.map(edge => edge.to)).toEqual(['session-from-client'])
    await stub.dispose()
  })

  it('host entry records an observed fork whose child landed outside the workspace root without a bridge', async () => {
    // A child created in the deployment root instead of the reader's root: the edge is still the log's
    // truth, and the bridge of the root the reader reads stays as it was — the symptom a client minting
    // the child elsewhere produces.
    const { stub, host } = await bind(createHostStub({
      workspaces: ['/ws/alpha'],
      deploymentRoot: '/app',
      sessionCwd: '/app',
    }))
    await stub.emitSessionCreated('/app')
    await stub.emitSessionEvent('session-from-client', loggedForkEvent(CLIENT_FORK_METADATA, Date.parse('2026-02-01T00:00:00.000Z')))

    expect(host.registry.childrenOf('/docs/notes.md').map(edge => edge.childSessionId)).toEqual(['session-from-client'])
    expect(stub.files.has(`/ws/alpha/${LINEAGE_BRIDGE_FILE}`)).toBe(false)
    expect(stub.writes.at(-1)?.policy).toEqual({ mode: 'workspace-write', workspaceRoot: '/app' })
    await stub.dispose()
  })

  it('host entry registers the lineage-analyze command', async () => {
    const { stub, host } = await bind()
    const command = stub.commands.get(LINEAGE_ANALYZE_COMMAND)
    expect(command?.name).toBe('lineage-analyze')

    const fork = await host.createQuoteFork({
      source: { kind: 'document', documentPath: '/docs/notes.md', contentHash: 'hash-1' },
      anchor: { exact: 'bold fact', prefix: '', suffix: '', offsetHint: 0 },
      quote: 'bold fact',
    })
    const result = await command?.handler({
      commandId: CommandId('command-1'),
      agent: { id: stub.sessions[0]?.id, session: { header: {} }, model: { current: () => undefined } } as never,
      rawInput: ` /docs/notes.md`,
      attachments: [],
      signal: new AbortController().signal,
    })

    expect(result).toEqual({ kind: 'success', text: 'Opened an analysis session for /docs/notes.md.' })
    expect(stub.attachments).toHaveLength(1)
    expect(stub.attachments[0]?.ref.name).toBe(`${LINEAGE_ANALYZE_COMMAND}-snapshot.yaml`)
    const analysisSession = stub.sessions.find(session => String(session.id).startsWith(`${LINEAGE_ANALYZE_COMMAND}-`))
    expect(analysisSession).toBeDefined()
    expect(stub.agents.at(-1)?.tools.map(tool => tool.name)).toEqual([...LINEAGE_ANALYSIS_TOOLS])
    expect(String(fork.childSessionId)).not.toBe(String(analysisSession?.id))
    await stub.dispose()
  })

  it('host entry loads when the sandbox fences the inactive workspace root', async () => {
    const stub = createHostStub({ workspaces: ['/ws/active', '/ws/inactive'], fencedWorkspaces: ['/ws/inactive'] })
    apply(stub.ctx)
    const host = await lineageHost(stub.ctx)

    expect(stub.records.has('better_quotes_lineage')).toBe(true)
    const bridge = JSON.parse(stub.files.get(`/ws/active/${LINEAGE_BRIDGE_FILE}`) ?? '{}') as { version: number }
    expect(bridge.version).toBe(1)
    expect(stub.files.has(`/ws/inactive/${LINEAGE_BRIDGE_FILE}`)).toBe(false)
    expect(host.registry.roots()).toEqual([])
    await stub.dispose()
    expect(stub.closedDomains).toEqual(['better_quotes_lineage'])
  })

  it('host entry loads when the sandbox fences every workspace root', async () => {
    const stub = createHostStub({ fencedWorkspaces: ['/ws/alpha'] })
    apply(stub.ctx)
    const host = await lineageHost(stub.ctx)

    // A fenced bridge write is not a load failure: the registry opened and the entry is usable.
    expect(stub.records.has('better_quotes_lineage')).toBe(true)
    expect(stub.files.size).toBe(0)
    expect(host.registry.roots()).toEqual([])
    expect(stub.logs.some(entry => entry.level === 'warn')).toBe(true)
    await stub.dispose()
    expect(stub.closedDomains).toEqual(['better_quotes_lineage'])
  })

  it('host entry records a quote-fork when the sandbox denies the bridge write', async () => {
    const { stub, host, source, anchor } = await bind(createHostStub({ fencedWorkspaces: ['/ws/alpha'] }))
    const fork = await host.createQuoteFork({ source, anchor, quote: 'bold fact' })

    expect(stub.sessions).toHaveLength(1)
    expect(host.registry.childrenOf('/docs/notes.md').map(edge => edge.childSessionId)).toEqual([String(fork.childSessionId)])
    expect(stub.files.size).toBe(0)

    await host.tombstone(String(fork.childSessionId))
    expect(host.registry.parentOf(String(fork.childSessionId))?.quote).toBe('bold fact')
    expect(stub.files.size).toBe(0)
    await stub.dispose()
  })

  it('host entry keeps an observed fork and rebuild when the bridge write is denied', async () => {
    const { stub, host } = await bind(createHostStub({ fencedWorkspaces: ['/ws/alpha'] }))
    const childId = 'session-from-client'
    const text = formatQuoteForkMessage({
      source: { kind: 'document', documentPath: '/docs/notes.md', contentHash: 'hash-1' },
      anchor: { exact: 'bold fact', prefix: 'Notes\n\nSome ', suffix: ' here.\n', offsetHint: 12 },
      parentChain: [{ kind: 'document', id: String(documentRootId('/docs/notes.md')) }],
      quote: 'bold fact',
    })
    const observed = {
      type: 'user/message',
      time: Date.parse('2026-02-01T00:00:00.000Z'),
      data: { id: 'message-client', role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } },
    }

    await stub.emitSessionEvent(childId, observed)
    expect(host.registry.childrenOf('/docs/notes.md').map(edge => edge.childSessionId)).toEqual([childId])
    expect(stub.files.size).toBe(0)

    stub.persistSession(childId, [observed])
    stub.wipeRecords()
    await host.rebuild()
    expect(host.registry.childrenOf('/docs/notes.md').map(edge => edge.childSessionId)).toEqual([childId])
    expect(stub.files.size).toBe(0)
    await stub.dispose()
  })

  it('host entry loads when the initial bridge write fails for a reason other than the sandbox', async () => {
    const stub = createHostStub({ failBridgeWrite: new Error('EROFS: read-only file system') })
    apply(stub.ctx)
    const host = await lineageHost(stub.ctx)

    // The bridge is derived: a refused write costs one stale copy, never the plugin.
    expect(stub.records.has('better_quotes_lineage')).toBe(true)
    expect(stub.files.size).toBe(0)
    expect(host.registry.roots()).toEqual([])
    expect(stub.logs.some(entry => entry.level === 'warn' && entry.message.includes('cannot refresh the lineage bridge'))).toBe(true)
    await stub.dispose()
    expect(stub.closedDomains).toEqual(['better_quotes_lineage'])
  })

  it('host entry records a quote-fork when a bridge write fails for a reason other than the sandbox', async () => {
    const { stub, host, source, anchor } = await bind(createHostStub({ failBridgeWrite: new Error('EROFS: read-only file system') }))
    const fork = await host.createQuoteFork({ source, anchor, quote: 'bold fact' })

    expect(host.registry.childrenOf('/docs/notes.md').map(edge => edge.childSessionId)).toEqual([String(fork.childSessionId)])
    await host.tombstone(String(fork.childSessionId))
    expect(host.registry.parentOf(String(fork.childSessionId))?.quote).toBe('bold fact')
    expect(stub.files.size).toBe(0)
    // One contained pass per trigger: the initial write, the session the fork created, the fork, and
    // the tombstone. Every pass reports its own refusal and none of them reaches the caller.
    expect(stub.logs.filter(entry => entry.level === 'warn' && entry.message.includes('cannot refresh the lineage bridge'))).toHaveLength(4)
    await stub.dispose()
  })

  it('host entry writes the bridge when a session makes its workspace writable', async () => {
    // The deployment's sandbox fallback root is elsewhere, so the initial pass — which resolves no
    // session — is fenced exactly as it is in a real desktop before any session exists.
    const stub = createHostStub({ workspaces: ['/ws/alpha'], deploymentRoot: '/app' })
    apply(stub.ctx)
    const host = await lineageHost(stub.ctx)
    expect(stub.files.size).toBe(0)
    expect(host.registry.roots()).toEqual([])

    await stub.emitSessionCreated('/ws/alpha')

    const bridge = JSON.parse(stub.files.get(`/ws/alpha/${LINEAGE_BRIDGE_FILE}`) ?? '{}') as {
      version: number
      forest: unknown[]
    }
    expect(bridge.version).toBe(1)
    expect(bridge.forest).toEqual([])
    // The pass asked the sandbox for the activated session's own workspace, not the fallback root.
    expect(stub.writes.at(-1)?.policy).toEqual({ mode: 'workspace-write', workspaceRoot: '/ws/alpha' })
    expect(stub.logs.filter(entry => entry.level === 'error')).toEqual([])
    await stub.dispose()
  })

  it('host entry writes the activated workspace bridge only under a writable policy', async () => {
    const stub = createHostStub({ workspaces: ['/ws/alpha'], deploymentRoot: '/app', sandboxMode: 'read-only' })
    apply(stub.ctx)
    const host = await lineageHost(stub.ctx)
    await stub.emitSessionCreated('/ws/alpha')

    // A `read-only` deployment stays read-only: the pass runs, is refused, and reports instead of
    // writing a bridge the filesystem policy forbids.
    expect(stub.files.size).toBe(0)
    expect(stub.logs.some(entry => entry.level === 'warn' && entry.message.includes('no writable workspace root'))).toBe(true)
    expect(host.registry.roots()).toEqual([])
    await stub.dispose()
  })

  it('host entry reuses the activated session policy for later registry changes', async () => {
    const stub = createHostStub({ workspaces: ['/ws/alpha'], deploymentRoot: '/app' })
    apply(stub.ctx)
    const host = await lineageHost(stub.ctx)
    expect(stub.files.size).toBe(0)

    const fork = await host.createQuoteFork({
      source: { kind: 'document', documentPath: '/docs/notes.md', contentHash: 'hash-1' },
      anchor: { exact: 'bold fact', prefix: '', suffix: '', offsetHint: 0 },
      quote: 'bold fact',
    })

    const bridge = JSON.parse(stub.files.get(`/ws/alpha/${LINEAGE_BRIDGE_FILE}`) ?? '{}') as {
      forest: { edges: { to: string }[] }[]
    }
    expect(bridge.forest[0]?.edges.map(edge => edge.to)).toEqual([String(fork.childSessionId)])
    // The first pass resolved no session and asked for no policy; every pass after the fork carries
    // the activated session's own workspace root.
    expect(stub.writes[0]?.policy).toBeUndefined()
    expect(stub.writes.at(-1)?.policy).toEqual({ mode: 'workspace-write', workspaceRoot: '/ws/alpha' })
    await stub.dispose()
  })

  it('reports an unavailable data layer when apply never ran', () => {
    expect(() => lineageHost(createHostStub().ctx)).toThrow(/only after apply/u)
  })
})