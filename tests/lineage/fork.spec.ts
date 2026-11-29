/** Quote-fork creation: empty child session, one logged first message, immediate send, one edge. */
import { describe, expect, it } from 'vitest'
import { documentRootId, captureDocumentAnchor, captureSessionAnchor, contentHash } from '../../src/lineage/anchor.ts'
import { parseLineageMetadata } from '../../src/lineage/metadata.ts'
import { createQuoteFork } from '../../src/lineage/fork.ts'
import { openLineageRegistry } from '../../src/lineage/registry.ts'
import type { DocumentAnchor, LineageSource } from '../../src/lineage/types.ts'
import { createHostStub, firstUserText } from './host-stub.ts'

const SOURCE_TEXT = '# Notes\n\nSome bold fact here.\n'
const RENDERED = 'Notes\n\nSome bold fact here.\n'

async function harness(): Promise<{
  stub: ReturnType<typeof createHostStub>
  registry: Awaited<ReturnType<typeof openLineageRegistry>>
  source: LineageSource
  anchor: DocumentAnchor
}> {
  const stub = createHostStub()
  const registry = await openLineageRegistry(stub.services)
  const start = RENDERED.indexOf('bold fact')
  const source: LineageSource = {
    kind: 'document',
    documentPath: '/docs/notes.md',
    contentHash: await contentHash(SOURCE_TEXT),
  }
  const anchor = captureDocumentAnchor(RENDERED, start, start + 'bold fact'.length)
  return { stub, registry, source, anchor }
}

describe('quote-fork creation', () => {
  it('createQuoteFork makes empty session and sends first message', async () => {
    const { stub, registry, source, anchor } = await harness()
    const result = await createQuoteFork(stub.services, {
      registry,
      source,
      anchor,
      quote: 'bold fact',
      question: 'Why is this fact bold?',
    })

    // The agent factory owns the child: one session, created under the id the quote-fork named.
    expect(stub.sessions).toHaveLength(1)
    expect(stub.storeCreatedSessions).toEqual([])
    const session = stub.sessions[0]
    expect(session?.id).toBe(result.childSessionId)
    expect(session?.route).toBe('agent')
    // An empty child: the factory was asked for an identity and nothing that inherits parent history.
    expect(Object.keys(session?.createOptions as object)).toEqual(['sessionId'])
    expect(session?.events).toHaveLength(1)
    expect(session?.events[0]?.type).toBe('user/message')

    // Creation and sending are one operation: the agent exists and was driven immediately.
    expect(stub.agents).toHaveLength(1)
    expect(stub.agents[0]?.sessionId).toBe(result.childSessionId)
    expect(stub.agents[0]?.followups).toHaveLength(1)
    expect(stub.agents[0]?.followups[0]?.role).toBe('user')
    expect(firstUserText(session)).toContain('bold fact')
    expect(firstUserText(session)).toContain('Why is this fact bold?')
  })

  it('createQuoteFork rejects inheriting parent history', async () => {
    const { stub, registry, source, anchor } = await harness()
    await expect(createQuoteFork(stub.services, {
      registry,
      source,
      anchor,
      quote: 'bold fact',
      inheritedEventCount: 12,
    } as never)).rejects.toThrow(/never inherits parent history/u)
    await expect(createQuoteFork(stub.services, {
      registry,
      source,
      anchor,
      quote: 'bold fact',
      seed: [],
    } as never)).rejects.toThrow(/never inherits parent history/u)
    expect(stub.sessions).toHaveLength(0)
    expect(registry.forest()).toEqual([])
  })

  it('createQuoteFork rejects a request without lineage metadata', async () => {
    const { stub, registry } = await harness()
    await expect(createQuoteFork(stub.services, { registry, quote: 'orphan' } as never)).rejects.toThrow(/lineage metadata/u)
    expect(stub.sessions).toHaveLength(0)
    expect(registry.forest()).toEqual([])
  })

  it('createQuoteFork first message carries parseable lineage metadata', async () => {
    const { stub, registry, source, anchor } = await harness()
    const result = await createQuoteFork(stub.services, { registry, source, anchor, quote: 'bold fact' })
    const text = firstUserText(stub.session(String(result.childSessionId)))
    const metadata = parseLineageMetadata(text ?? '')
    expect(metadata).toEqual(result.metadata)
    expect(metadata?.source).toEqual(source)
    expect(metadata?.anchor).toEqual(anchor)
    expect(metadata?.quote).toBe('bold fact')
  })

  it('createQuoteFork embeds captured document anchor', async () => {
    const { stub, registry, source, anchor } = await harness()
    const result = await createQuoteFork(stub.services, { registry, source, anchor, quote: 'bold fact' })
    const metadata = parseLineageMetadata(firstUserText(stub.session(String(result.childSessionId))) ?? '')
    expect(metadata?.anchor).toEqual(anchor)
    expect(metadata?.anchor).toMatchObject({ exact: 'bold fact', prefix: 'Notes\n\nSome ', suffix: ' here.\n' })
    expect(result.edge.anchor).toEqual(anchor)
  })

  it('createQuoteFork derives parent chain for nested fork', async () => {
    const { stub, registry, source, anchor } = await harness()
    const parentFork = await createQuoteFork(stub.services, { registry, source, anchor, quote: 'bold fact' })
    expect(parentFork.metadata.parentChain).toEqual([{ kind: 'document', id: documentRootId('/docs/notes.md') }])

    const nested = await createQuoteFork(stub.services, {
      registry,
      source: {
        kind: 'session',
        sessionId: String(parentFork.childSessionId),
        messageId: String(parentFork.messageId),
        seq: 0,
      },
      anchor: { messageId: String(parentFork.messageId), seq: 0, exact: 'bold', offsetHint: 12 },
      quote: 'bold',
      parentChain: parentFork.metadata.parentChain,
    })
    expect(nested.metadata.parentChain).toEqual([
      { kind: 'document', id: documentRootId('/docs/notes.md') },
      { kind: 'session', id: String(parentFork.childSessionId) },
    ])
    expect(nested.edge.parentNode).toEqual({ kind: 'session', id: String(parentFork.childSessionId) })
    expect(String(nested.edge.rootDocumentId)).toBe('/docs/notes.md')
  })

  it('createQuoteFork records edge into registry', async () => {
    const { stub, registry, source, anchor } = await harness()
    const result = await createQuoteFork(stub.services, {
      registry,
      source,
      anchor,
      quote: 'bold fact',
      createdAt: '2026-01-05T06:07:08.000Z',
    })

    const children = registry.childrenOf(String(documentRootId('/docs/notes.md')))
    expect(children).toHaveLength(1)
    expect(children[0]).toMatchObject({
      childSessionId: String(result.childSessionId),
      rootDocumentId: documentRootId('/docs/notes.md'),
      parentNode: { kind: 'document', id: documentRootId('/docs/notes.md') },
      quote: 'bold fact',
      createdAt: '2026-01-05T06:07:08.000Z',
    })
    expect(children[0]?.anchor).toEqual(anchor)
    expect(registry.treeOf(documentRootId('/docs/notes.md'))?.root.contentHash).toBe(source.kind === 'document' ? source.contentHash : '')
  })

  it('createQuoteFork does not record edge when send fails', async () => {
    const stub = createHostStub({ failAgentCreate: new Error('agent factory rejected the turn') })
    const registry = await openLineageRegistry(stub.services)
    const start = RENDERED.indexOf('bold fact')
    await expect(createQuoteFork(stub.services, {
      registry,
      source: { kind: 'document', documentPath: '/docs/notes.md', contentHash: await contentHash(SOURCE_TEXT) },
      anchor: captureDocumentAnchor(RENDERED, start, start + 'bold fact'.length),
      quote: 'bold fact',
    })).rejects.toThrow(/rejected the turn/u)

    expect(stub.agents).toHaveLength(0)
    expect(stub.sessions).toHaveLength(0)
    expect(registry.forest()).toEqual([])
  })

  it('createQuoteFork embeds captured session anchor', async () => {
    const { stub, registry, source, anchor } = await harness()
    const parent = await createQuoteFork(stub.services, { registry, source, anchor, quote: 'bold fact' })
    const parentText = firstUserText(stub.session(String(parent.childSessionId))) ?? ''
    const sessionAnchor = captureSessionAnchor(
      { messageId: String(parent.messageId), seq: 0, text: parentText },
      parentText.indexOf('bold fact'),
      parentText.indexOf('bold fact') + 'bold fact'.length,
    )

    const nested = await createQuoteFork(stub.services, {
      registry,
      source: {
        kind: 'session',
        sessionId: String(parent.childSessionId),
        messageId: sessionAnchor.messageId,
        seq: sessionAnchor.seq,
      },
      anchor: sessionAnchor,
      quote: sessionAnchor.exact,
      parentChain: parent.metadata.parentChain,
    })

    const metadata = parseLineageMetadata(firstUserText(stub.session(String(nested.childSessionId))) ?? '')
    expect(metadata?.anchor).toEqual(sessionAnchor)
    expect(metadata?.anchor).toMatchObject({ messageId: String(parent.messageId), seq: 0, exact: 'bold fact' })
    expect(nested.edge.anchor).toEqual(sessionAnchor)
  })
})
