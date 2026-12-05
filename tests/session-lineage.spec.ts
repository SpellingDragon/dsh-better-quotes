/**
 * Session parent chains: the ancestry a nested quote-fork records on the child's first message.
 *
 * Both cases are judged against the production read face (`bridgeView` over a bridge document the Host
 * writes) and the production consumer that turns a chain into the recorded envelope's `parentChain`.
 */
import { describe, expect, it } from 'vitest'
import { buildParentChain } from '../src/lineage/metadata.ts'
import type { LineageAnchor, LineageBridge, LineageDocumentEdge, SessionSource } from '../src/lineage/types.ts'
import { bridgeView } from '../src/client/lineage-bridge.ts'
import type { LineagePanelInjected } from '../src/client/panel/LineagePanel.tsx'
import { sessionParentChain } from '../src/client/selection/session-lineage.ts'

/** Root document of the single tree every fixture below builds. */
const ROOT = '/notes.md'

const DOCUMENT_ANCHOR: LineageAnchor = { exact: 'beta', prefix: 'Alpha ', suffix: ' gamma', offsetHint: 6 }

const SESSION_ANCHOR: LineageAnchor = { messageId: 'message-7', seq: 7, exact: 'beta', offsetHint: 12 }

/**
 * One creation edge: `from` had a fragment quoted, and that quote became the session `to`.
 * @param from - parent node id, the document root or a session.
 * @param to - child session id.
 * @returns the edge, with an anchor of the kind its parent can carry.
 */
function fork(from: string, to: string): LineageDocumentEdge {
  const anchor = from === ROOT ? DOCUMENT_ANCHOR : SESSION_ANCHOR
  return { from, to, quote: anchor.exact, anchor }
}

/**
 * One bridge document holding the tree of {@link ROOT} over the given edges.
 * @param edges - the tree's creation edges.
 * @param sessions - ids of the sessions those edges name as a parent.
 * @returns the bridge as the Host writes one.
 */
function bridgeOf(edges: readonly LineageDocumentEdge[], sessions: readonly string[]): LineageBridge {
  return {
    version: 1,
    generatedAt: '2026-01-01T00:00:00.000Z',
    forest: [{
      root: { kind: 'document', path: ROOT, contentHash: 'hash' },
      nodes: [{ id: ROOT, kind: 'document' }, ...sessions.map(id => ({ id, kind: 'session' as const }))],
      edges: [...edges],
    }],
  }
}

describe('session parent chain', () => {
  it('derives root to parent chain for a nested session', () => {
    const view = bridgeView(bridgeOf(
      [fork(ROOT, 'session-1'), fork('session-1', 'session-2'), fork('session-2', 'session-3')],
      ['session-1', 'session-2'],
    ))

    const chain = sessionParentChain(view, 'session-3')

    expect(chain).toEqual([
      { kind: 'document', id: ROOT },
      { kind: 'session', id: 'session-1' },
      { kind: 'session', id: 'session-2' },
      { kind: 'session', id: 'session-3' },
    ])
    // The same walk one edge from the document root: a first-level fork records a two-link chain.
    expect(sessionParentChain(view, 'session-1')).toEqual([
      { kind: 'document', id: ROOT },
      { kind: 'session', id: 'session-1' },
    ])
    // What the child of a fork from `session-3` records. The quoting session is already the deepest link,
    // so its chain is this one rather than this one with that session appended a second time.
    const source: SessionSource = { kind: 'session', sessionId: 'session-3', messageId: 'message-9', seq: 9 }
    expect(buildParentChain({ source, parentChain: chain })).toEqual(chain)
  })

  it('accepts the panel read face a registered contribution passes into the walk', () => {
    const view = bridgeView(bridgeOf([fork(ROOT, 'session-1')], []))
    // The shape the contribution's own `reads()` hands the walk; nothing else is asked of it.
    const reads: Pick<LineagePanelInjected, 'parentOf'> = { parentOf: nodeId => view.parentOf(nodeId) }

    expect(sessionParentChain(reads, 'session-1')).toEqual([
      { kind: 'document', id: ROOT },
      { kind: 'session', id: 'session-1' },
    ])
  })

  it('refuses an orphan or cyclic parent chain', () => {
    const view = bridgeView(bridgeOf(
      [fork('session-2', 'session-3'), fork('session-3', 'session-2'), fork('session-4', 'session-4')],
      ['session-2', 'session-3', 'session-4'],
    ))

    // No creation edge at all: a session the bridge records no fork for is not anchored under a guessed root.
    expect(sessionParentChain(view, 'session-1')).toBeUndefined()
    // A loop between two sessions never reaches a document root.
    expect(sessionParentChain(view, 'session-2')).toBeUndefined()
    // A session its own parent is the same loop, caught by the starting link.
    expect(sessionParentChain(view, 'session-4')).toBeUndefined()
  })
})
