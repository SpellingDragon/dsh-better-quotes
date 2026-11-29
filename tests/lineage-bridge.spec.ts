/** Shared bridge reader: paging to eof, one commit per document, and the local lineage read face. */
import type { WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { describe, expect, it } from 'vitest'
import {
  bridgeView,
  createLineageBridgeSource,
  LINEAGE_BRIDGE_MAX_CHARS,
  LINEAGE_BRIDGE_MAX_PAGES,
  LineageBridgeReadError,
  loadLineageBridge,
  type LineageBridgeChangeSource,
  type LineageBridgeRead,
} from '../src/client/lineage-bridge.ts'
import { LINEAGE_BRIDGE_FILE } from '../src/lineage/transport.ts'
import { RootDocumentId, type LineageBridge } from '../src/lineage/types.ts'

const sessionId = SessionId('session-1')
const ROOT_PATH = '/docs/notes.md'
const ROOT = RootDocumentId(ROOT_PATH)

interface BridgeEdgeInput {
  readonly from: string
  readonly to: string
  readonly quote: string
  readonly offsetHint?: number
}

function bridgeDocument(edges: readonly BridgeEdgeInput[]): LineageBridge {
  const ids = new Set<string>([ROOT_PATH])
  for (const edge of edges) {
    ids.add(edge.from)
    ids.add(edge.to)
  }
  return {
    version: 1,
    generatedAt: '2026-03-04T05:06:07.000Z',
    forest: [{
      root: { kind: 'document', path: ROOT_PATH, contentHash: 'hash-1' },
      nodes: [...ids].sort().map(id => ({ id, kind: id === ROOT_PATH ? 'document' as const : 'session' as const })),
      edges: edges.map(edge => ({
        from: edge.from,
        to: edge.to,
        quote: edge.quote,
        anchor: { exact: edge.quote, prefix: '', suffix: '', offsetHint: edge.offsetHint ?? 0 },
      })),
    }],
  }
}

const ONE_CHILD = bridgeDocument([{ from: ROOT_PATH, to: 'child-1', quote: 'first quote' }])
const TWO_CHILDREN = bridgeDocument([
  { from: ROOT_PATH, to: 'child-1', quote: 'first quote', offsetHint: 4 },
  { from: 'child-1', to: 'child-2', quote: 'second quote', offsetHint: 12 },
])

function bridgeText(document: LineageBridge): string {
  return `${JSON.stringify(document, null, 2)}\n`
}

/** One page as the workspace-file Remote reports it. */
function pageOf(version: string, offset: number, text: string, lines: number, eof: boolean): WorkspaceFileText {
  return { absolutePath: `/workspace/${LINEAGE_BRIDGE_FILE}`, version, offset, text, lines, eof }
}

interface ReadCall {
  readonly offset: number
  readonly keys: readonly string[]
}

/** Page reader over one text, cut into `pageSize`-line pages the way the Host's read does. */
function pageReader(text: string, pageSize: number, version = 'version-1'): { read: LineageBridgeRead; calls: ReadCall[] } {
  const lines = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n')
  const calls: ReadCall[] = []
  const read: LineageBridgeRead = async (_sessionId, _path, range) => {
    const offset = range.offset ?? 1
    calls.push({ offset, keys: Object.keys(range).sort() })
    const start = offset - 1
    const slice = lines.slice(start, start + pageSize)
    return {
      ok: true,
      value: pageOf(version, offset, slice.join('\n'), slice.length, start + slice.length >= lines.length),
    }
  }
  return { read, calls }
}

/** Reader over text the test can replace between reads. */
function textReader(initial: string): { read: LineageBridgeRead; set: (text: string) => void } {
  let current = pageReader(initial, 200)
  return {
    read: (session, path, range, signal) => current.read(session, path, range, signal),
    set: text => {
      current = pageReader(text, 200)
    },
  }
}

/** Reader whose pages alternate versions, as if the Host rewrote the file mid-read. */
function driftingReader(): LineageBridgeRead {
  let page = 0
  return async (session, path, range) => {
    const version = page % 2 === 0 ? 'version-1' : 'version-2'
    page += 1
    return pageReader(bridgeText(ONE_CHILD), 2, version).read(session, path, range)
  }
}

function changeSource(): { changes: LineageBridgeChangeSource; notify: () => void } {
  const listeners = new Set<() => void>()
  return {
    changes: {
      subscribe: listener => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
    },
    notify: () => {
      for (const listener of [...listeners]) listener()
    },
  }
}

async function failureOf(operation: Promise<unknown>): Promise<LineageBridgeReadError> {
  try {
    await operation
  } catch (cause) {
    if (cause instanceof LineageBridgeReadError) return cause
    throw cause
  }
  throw new Error('expected the bridge read to fail')
}

describe('loadLineageBridge', () => {
  it('reads the lineage bridge and derives children and parent locally', async () => {
    const view = bridgeView(await loadLineageBridge(pageReader(bridgeText(TWO_CHILDREN), 200).read, sessionId))

    expect(view.roots()).toEqual([ROOT])
    expect(view.forest()).toHaveLength(1)
    expect(view.treeOf(ROOT)?.root).toEqual({ kind: 'document', id: ROOT, path: ROOT_PATH, contentHash: 'hash-1' })
    expect(view.treeOf(ROOT)?.nodes.map(node => node.kind)).toEqual(['document', 'session', 'session'])
    expect(view.treeOf(RootDocumentId('/docs/other.md'))).toBeUndefined()

    expect(view.childrenOf(String(ROOT))).toEqual([{
      childSessionId: 'child-1',
      rootDocumentId: ROOT,
      parentNode: { kind: 'document', id: ROOT },
      quote: 'first quote',
      anchor: { exact: 'first quote', prefix: '', suffix: '', offsetHint: 4 },
    }])
    expect(view.parentOf('child-2')?.parentNode).toEqual({ kind: 'session', id: 'child-1' })
    expect(view.parentOf('child-2')?.rootDocumentId).toBe(ROOT)
    expect(view.parentOf(String(ROOT))).toBeUndefined()
    expect(view.childrenOf('child-2')).toEqual([])
  })

  it('joins bridge pages until eof and keeps the first page version', async () => {
    const text = bridgeText(TWO_CHILDREN)
    const pageSize = 4
    const { read, calls } = pageReader(text, pageSize)
    const whole = bridgeView(await loadLineageBridge(pageReader(text, 200).read, sessionId))
    const joined = bridgeView(await loadLineageBridge(read, sessionId))

    expect(calls.length).toBeGreaterThan(1)
    expect(calls.map(call => call.offset)).toEqual(calls.map((_, index) => index * pageSize + 1))
    expect(calls.flatMap(call => call.keys)).not.toContain('limit')
    expect(joined.forest()).toEqual(whole.forest())
    expect(joined.parentOf('child-2')?.quote).toBe('second quote')
  })

  it('rejects a drifted bridge version and publishes no forest', async () => {
    expect((await failureOf(loadLineageBridge(driftingReader(), sessionId))).code).toBe('version-drift')

    const source = createLineageBridgeSource({ read: driftingReader(), sessionId, changes: changeSource().changes })
    await source.reload()
    expect(source.state.getSnapshot().view).toBeUndefined()
    expect(source.state.getSnapshot().failure?.code).toBe('version-drift')
    source.dispose()
  })

  it('reports too large instead of truncating the bridge', async () => {
    const endless: LineageBridgeRead = async (_sessionId, _path, range) => ({
      ok: true,
      value: pageOf('version-1', range.offset ?? 1, 'x', 1, false),
    })
    const pages = await failureOf(loadLineageBridge(endless, sessionId))
    expect(pages.code).toBe('too-large')
    expect(pages.message).toContain(String(LINEAGE_BRIDGE_MAX_PAGES))

    const oversized: LineageBridgeRead = async () => ({
      ok: true,
      value: pageOf('version-1', 1, 'x'.repeat(LINEAGE_BRIDGE_MAX_CHARS + 1), 1, true),
    })
    const chars = await failureOf(loadLineageBridge(oversized, sessionId))
    expect(chars.code).toBe('too-large')
    expect(chars.message).toContain(String(LINEAGE_BRIDGE_MAX_CHARS))
  })

  it('reads a workspace with no bridge as the empty forest', async () => {
    const read: LineageBridgeRead = async () => ({
      ok: false,
      error: { code: 'workspace-file/not-found', message: `no entry at "${LINEAGE_BRIDGE_FILE}"` },
    })

    const view = bridgeView(await loadLineageBridge(read, sessionId))
    expect(view.roots()).toEqual([])
    expect(view.forest()).toEqual([])
    expect(view.treeOf(ROOT)).toBeUndefined()

    const source = createLineageBridgeSource({ read, sessionId, changes: changeSource().changes })
    await source.reload()
    expect(source.state.getSnapshot().view?.roots()).toEqual([])
    expect(source.state.getSnapshot().failure).toBeUndefined()
    source.dispose()
  })

  it('reports a remote read failure other than a missing bridge', async () => {
    const read: LineageBridgeRead = async () => ({
      ok: false,
      error: { code: 'workspace-file/too-large', message: `"${LINEAGE_BRIDGE_FILE}" exceeds the read cap` },
    })
    const failure = await failureOf(loadLineageBridge(read, sessionId))
    expect(failure.code).toBe('read-failed')
    expect(failure.remote).toEqual({
      code: 'workspace-file/too-large',
      message: `"${LINEAGE_BRIDGE_FILE}" exceeds the read cap`,
    })

    const source = createLineageBridgeSource({ read, sessionId, changes: changeSource().changes })
    await source.reload()
    expect(source.state.getSnapshot().view).toBeUndefined()
    expect(source.state.getSnapshot().failure?.remote?.code).toBe('workspace-file/too-large')
    source.dispose()
  })

  it('reports a bridge that vanishes after its first page instead of reading it as empty', async () => {
    let page = 0
    const read: LineageBridgeRead = async (session, path, range, signal) => {
      page += 1
      if (page === 1) return pageReader(bridgeText(TWO_CHILDREN), 2).read(session, path, range, signal)
      return { ok: false, error: { code: 'workspace-file/not-found', message: `no entry at "${LINEAGE_BRIDGE_FILE}"` } }
    }

    expect((await failureOf(loadLineageBridge(read, sessionId))).code).toBe('read-failed')
    expect(page).toBeGreaterThan(1)
  })

  it('rejects malformed bridge json without publishing a partial forest', async () => {
    const page = (text: string): LineageBridgeRead => pageReader(text, 200).read
    const broken = bridgeText(ONE_CHILD).replace('"offsetHint": 0', '"offsetHint": "four"')

    for (const text of [
      'not json',
      '{"version":2,"generatedAt":"now","forest":[]}',
      '{"version":1,"generatedAt":"now","forest":{}}',
      broken,
    ]) {
      expect((await failureOf(loadLineageBridge(page(text), sessionId))).code).toBe('unreadable')
    }

    const source = createLineageBridgeSource({ read: page('not json'), sessionId, changes: changeSource().changes })
    await source.reload()
    expect(source.state.getSnapshot().view).toBeUndefined()
    expect(source.state.getSnapshot().failure?.code).toBe('unreadable')
    source.dispose()
  })

  it('reports a failure when the bridge cannot be parsed instead of using stale data', async () => {
    const reader = textReader(bridgeText(ONE_CHILD))
    const changes = changeSource()
    const source = createLineageBridgeSource({ read: reader.read, sessionId, changes: changes.changes })
    await source.reload()
    expect(source.state.getSnapshot().view?.childrenOf(String(ROOT))).toHaveLength(1)

    reader.set('{"version":1,"generatedAt":"now","forest":[{"root":')
    changes.notify()
    await source.reload()
    expect(source.state.getSnapshot().view).toBeUndefined()
    expect(source.state.getSnapshot().failure?.code).toBe('unreadable')
    source.dispose()
  })

  it('rereads the bridge when a session event changes the lineage', async () => {
    const reader = textReader(bridgeText(ONE_CHILD))
    const changes = changeSource()
    const source = createLineageBridgeSource({ read: reader.read, sessionId, changes: changes.changes })
    await source.reload()
    expect(source.state.getSnapshot().view?.treeOf(ROOT)?.nodes).toHaveLength(2)

    reader.set(bridgeText(TWO_CHILDREN))
    changes.notify()
    await source.reload()
    expect(source.state.getSnapshot().view?.treeOf(ROOT)?.nodes).toHaveLength(3)
    expect(source.state.getSnapshot().view?.parentOf('child-2')?.rootDocumentId).toBe(ROOT)
    expect(source.state.getSnapshot().failure).toBeUndefined()
    source.dispose()
  })

  it('rejects when the final bridge page resolves after abort', async () => {
    const controller = new AbortController()
    let release: () => void = () => {}
    const held = new Promise<void>(resolve => {
      release = resolve
    })
    let started = false
    const finalPage: LineageBridgeRead = async () => {
      started = true
      await held
      return { ok: true, value: pageOf('version-1', 1, bridgeText(ONE_CHILD), 1, true) }
    }

    const pending = loadLineageBridge(finalPage, sessionId, controller.signal)
    expect(started).toBe(true)
    controller.abort()
    release()
    expect((await failureOf(pending)).code).toBe('aborted')
  })

  it('abandons an aborted read without publishing a view', async () => {
    const controller = new AbortController()
    controller.abort()
    const page = pageReader(bridgeText(ONE_CHILD), 2).read
    expect((await failureOf(loadLineageBridge(page, sessionId, controller.signal))).code).toBe('aborted')

    const cancelled: LineageBridgeRead = async (_sessionId, _path, _range, signal) => {
      await new Promise<void>(resolve => {
        if (signal?.aborted === true) resolve()
        else signal?.addEventListener('abort', () => resolve(), { once: true })
      })
      return { ok: true, value: pageOf('version-1', 1, bridgeText(ONE_CHILD), 1, true) }
    }
    const source = createLineageBridgeSource({ read: cancelled, sessionId, changes: changeSource().changes })
    source.dispose()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(source.state.getSnapshot().view).toBeUndefined()
    expect(source.state.getSnapshot().failure).toBeUndefined()
  })
})
