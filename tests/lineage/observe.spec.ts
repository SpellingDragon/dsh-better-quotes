/**
 * Quote-fork observation: a client-created child session is recorded from its logged first message.
 *
 * The events delivered here are the ones `dsh-session` publishes after a commit, in their logged
 * shape; only the dsh services are stubbed.
 */
import { describe, expect, it } from 'vitest'
import { documentRootId } from '../../src/lineage/anchor.ts'
import { observeQuoteForks } from '../../src/lineage/observe.ts'
import { openLineageRegistry } from '../../src/lineage/registry.ts'
import { formatLineageMetadata } from '../../src/lineage/metadata.ts'
import type { LineageMetadata } from '../../src/lineage/types.ts'
import { createHostStub, type HostStub } from './host-stub.ts'

const ROOT = documentRootId('/docs/notes.md')

/** The first message a browser-side quote-fork appends to its child session. */
function forkMessage(quote = 'bold fact'): string {
  const metadata: LineageMetadata = {
    source: { kind: 'document', documentPath: '/docs/notes.md', contentHash: 'hash-1' },
    anchor: { exact: quote, prefix: 'Some ', suffix: ' here.', offsetHint: 12 },
    parentChain: [{ kind: 'document', id: String(ROOT) }],
    quote,
  }
  return formatLineageMetadata(metadata)
}

/** One `user/message` append as the append feed delivers it. */
function userMessageEvent(text: string, seq = 0): {
  type: string
  seq: number
  time: number
  data: { id: string; role: 'user'; content: { type: 'text'; text: string }[]; source: { kind: 'user' } }
} {
  return {
    type: 'user/message',
    seq,
    time: Date.parse('2026-02-01T00:00:00.000Z'),
    data: { id: `message-${String(seq)}`, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } },
  }
}

async function harness(): Promise<{ stub: HostStub; registry: Awaited<ReturnType<typeof openLineageRegistry>>; dispose: () => void }> {
  const stub = createHostStub()
  const registry = await openLineageRegistry(stub.services)
  const dispose = observeQuoteForks(stub.services, registry)
  return { stub, registry, dispose }
}

describe('quote-fork observation', () => {
  it('records edge from a client created session first message', async () => {
    const { stub, registry, dispose } = await harness()

    await stub.emitSessionEvent('session-child', userMessageEvent(forkMessage()))

    const children = registry.childrenOf(String(ROOT))
    expect(children.map(edge => edge.childSessionId)).toEqual(['session-child'])
    expect(children[0]?.quote).toBe('bold fact')
    expect(children[0]?.parentNode).toEqual({ kind: 'document', id: ROOT })
    expect(children[0]?.createdAt).toBe('2026-02-01T00:00:00.000Z')
    expect(registry.treeOf(ROOT)?.root.contentHash).toBe('hash-1')
    // The child is navigable in both directions, exactly as a Host-created fork is.
    expect(registry.parentOf('session-child')?.parentNode.id).toBe(String(ROOT))
    dispose()
  })

  it('ignores user messages without lineage envelope', async () => {
    const { stub, registry, dispose } = await harness()

    await stub.emitSessionEvent('session-plain', userMessageEvent('just a plain question'))
    await stub.emitSessionEvent('session-plain', { ...userMessageEvent('assistant answer', 1), type: 'assistant/message' })

    expect(registry.forest()).toEqual([])
    expect(stub.logs).toEqual([])
    dispose()
  })

  it('does not duplicate an edge on repeated events', async () => {
    const { stub, registry, dispose } = await harness()
    const event = userMessageEvent(forkMessage())

    await stub.emitSessionEvent('session-child', event)
    // A reconnect can replay the same append; the record is an upsert by child session id.
    await stub.emitSessionEvent('session-child', event)
    await stub.emitSessionEvent('session-child', userMessageEvent(forkMessage('a second quote'), 2))

    const children = registry.childrenOf(String(ROOT))
    expect(children).toHaveLength(1)
    expect(children[0]?.quote).toBe('a second quote')
    dispose()
  })

  it('stops recording after dispose', async () => {
    const { stub, registry, dispose } = await harness()
    dispose()

    await stub.emitSessionEvent('session-child', userMessageEvent(forkMessage()))

    expect(registry.forest()).toEqual([])
  })
})
