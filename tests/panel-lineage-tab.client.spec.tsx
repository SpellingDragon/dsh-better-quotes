// @vitest-environment jsdom
/**
 * The lineage tab: the children of the session it is open in whose fragment quotes are in the
 * transcript viewport, and what it does when the bridge cannot name a parent to go back to.
 *
 * The tab derives its rows from the parsed bridge and the transcript measurement the apply world
 * supplies, so both landing places of the lineage panel show the same rows from the same derivation.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { bridgeView, type LineageBridgeView } from '../src/client/lineage-bridge.ts'
import { LineageTab, type LineageTabProps } from '../src/client/panel/LineageTab.tsx'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { lineageHook, translate } from './interaction-fixture.client.ts'
import { RootDocumentId, type LineageBridge } from '../src/lineage/types.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
  }
})

afterEach(() => { cleanup() })

const SESSION = SessionId('session-1')
const SESSIONS: SessionListState = {
  ids: [SESSION],
  byId: {
    [String(SESSION)]: {
      id: SESSION,
      displayTitle: 'Parent session',
      running: false,
      blank: false,
      updatedAt: 1,
      retainedBy: {},
    },
  },
  phase: 'ready',
  projectionsBySession: {},
}

/** A session anchor inside one quoted message. */
interface QuotedIn {
  readonly to: string
  readonly quote: string
  readonly seq: number
  readonly title?: string
  readonly stale?: boolean
}

/**
 * One bridge whose root document quote-forked the session, which in turn quote-forked its children.
 * @param quoted - the quote-forks of `session-1`.
 * @param createdByRoot - whether the root document created this session; false leaves it unparented.
 * @returns the bridge document the Host writes.
 */
function bridgeOf(quoted: readonly QuotedIn[], createdByRoot = true): LineageBridge {
  const creation = {
    from: '/docs/notes.md',
    to: String(SESSION),
    quote: 'opening fragment',
    anchor: { exact: 'opening fragment', prefix: '', suffix: '', offsetHint: 0 },
  }
  return {
    version: 1,
    generatedAt: '2026-04-01T00:00:00.000Z',
    forest: [{
      root: { kind: 'document', path: '/docs/notes.md', contentHash: 'hash-1' },
      nodes: [
        { id: '/docs/notes.md', kind: 'document' },
        { id: String(SESSION), kind: 'session', title: 'Parent session' },
        ...quoted.map(entry => ({
          id: entry.to,
          kind: 'session' as const,
          ...(entry.title === undefined ? {} : { title: entry.title }),
        })),
      ],
      edges: [
        ...(createdByRoot ? [creation] : []),
        ...quoted.map(entry => ({
          from: String(SESSION),
          to: entry.to,
          quote: entry.quote,
          anchor: { messageId: `message-${entry.seq}`, seq: entry.seq, exact: entry.quote, offsetHint: 4 },
          ...(entry.stale === undefined ? {} : { stale: entry.stale }),
        })),
      ],
    }],
  }
}

/** One transcript surface: the viewport the apply world measures, and the child boxes inside it. */
const SCROLLPORT = { top: 0, left: 0, bottom: 600, right: 320 }

/**
 * Mount the tab over one parsed bridge.
 * @param bridge - the lineage bridge the apply world holds.
 * @param inView - child sessions whose quoted fragment is inside the transcript viewport.
 * @returns the rendered tab and its inject stubs.
 */
function mount(bridge: LineageBridge, inView: ReadonlySet<string>) {
  const view: LineageBridgeView = bridgeView(bridge)
  const jumpToChild = vi.fn()
  const backToParent = vi.fn()
  const locateChild = vi.fn()
  const openDocument = vi.fn()
  const openMindmap = vi.fn()
  const rootOf = (nodeId: string): RootDocumentId | undefined => {
    const candidate = RootDocumentId(nodeId)
    if (view.treeOf(candidate) !== undefined) return candidate
    const edge = view.parentOf(nodeId)
    return edge?.parentNode.kind === 'document' ? RootDocumentId(String(edge.parentNode.id)) : undefined
  }
  const props = {
    sessionId: SESSION,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(SESSIONS),
    useLineage: lineageHook(view),
    childrenOf: view.childrenOf,
    treeOf: view.treeOf,
    parentOf: view.parentOf,
    rootOf,
    openDocument,
    openMindmap,
    // Fragment boxes arrive from the browser only; a listed child's quote sits inside the scrollport.
    measure: (anchors: readonly { childSessionId: string }[]) => ({
      viewport: SCROLLPORT,
      anchors: anchors
        .filter(anchor => inView.has(anchor.childSessionId))
        .map(anchor => ({ childSessionId: anchor.childSessionId, rect: { top: 20, left: 0, bottom: 40, right: 320 } })),
    }),
    jumpToChild,
    backToParent,
    locateChild,
    t: translate,
  }

  const ui = render(<LineageTab {...(props as unknown as LineageTabProps)} />)
  return { ...ui, jumpToChild, backToParent, locateChild, openDocument, openMindmap }
}

describe('LineageTab', () => {
  it('lists the ancestor chain and every child in transcript position order', () => {
    const ui = mount(bridgeOf([
      { to: 'child-later', quote: 'quoted later', seq: 40, title: 'Later child' },
      { to: 'child-earlier', quote: 'quoted earlier', seq: 12, title: 'Earlier child' },
      { to: 'child-scrolled', quote: 'scrolled out of view', seq: 20, title: 'Scrolled child' },
    ]), new Set(['child-later', 'child-earlier']))

    // Rows follow the chain from the document root, then the children in transcript position order,
    // whatever the bridge wrote first. A child outside the scrollport still belongs to the tree.
    const listed = [...ui.container.querySelectorAll('.bq-lineage-row')]
    expect(listed.map(row => row.querySelector('.bq-lineage-row-title')?.textContent))
      .toEqual(['notes.md', 'Parent session', 'Earlier child', 'Scrolled child', 'Later child'])
    expect(ui.getByText('quoted earlier')).toBeTruthy()
    expect(ui.getByText('Scrolled child')).toBeTruthy()
    expect(ui.getByText('Parent session')).toBeTruthy()

    fireEvent.click(ui.getByText('Later child'))
    expect(ui.jumpToChild).toHaveBeenCalledWith('child-later')
  })

  it('shows a locale owned notice when the parent node is unavailable for back to parent', () => {
    // No edge creates `session-1`, so the bridge cannot name its parent.
    const orphan = mount(bridgeOf([{ to: 'child-1', quote: 'quoted once', seq: 5, title: 'Only child' }], false), new Set(['child-1']))

    expect(orphan.getByText(interactionZh['lineage.backUnavailable'])).toBeTruthy()
    expect((orphan.getByRole('button', { name: interactionZh['lineage.back'] }) as HTMLButtonElement).disabled).toBe(true)
    // Without a document root there is no chain to show; the panel names that instead of inventing one.
    expect(orphan.getByText(interactionZh['lineage.unavailable'])).toBeTruthy()
    expect(orphan.queryByText('Only child')).toBeNull()
    orphan.unmount()

    // The document root created this session, so the way back is available and no notice is shown.
    const rooted = mount(bridgeOf([{ to: 'child-1', quote: 'quoted once', seq: 5, title: 'Only child' }]), new Set(['child-1']))

    expect(rooted.queryByText(interactionZh['lineage.backUnavailable'])).toBeNull()
    const back = rooted.getByRole('button', { name: interactionZh['lineage.back'] })
    expect((back as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(back)
    expect(rooted.backToParent).toHaveBeenCalledWith(String(SESSION))
  })
})
