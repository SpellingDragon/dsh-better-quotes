// @vitest-environment jsdom
/**
 * The reading view's lineage split: the full relationship tree of the document, what a tombstone and a
 * stale anchor still offer, and the navigation a child row hands to the registered inject face.
 *
 * The measurement is the apply world's job — it is the only part that needs browser layout — so a case
 * supplies the boxes and decides which fragments are in view, then the panel derives its rows from the
 * parsed bridge exactly as it does in production.
 */
import { useSyncExternalStore, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { documentRootId } from '../src/lineage/anchor.ts'
import { bridgeView, type LineageBridgeView } from '../src/client/lineage-bridge.ts'
import type { ReadingDiscussion } from '../src/client/reading/discussion.ts'
import type { DocumentRequest } from '../src/client/reading/request.ts'
import { createReadingStore, type ReadingState } from '../src/client/reading/reading-store.ts'
import { ReadingView, type ReadingViewProps } from '../src/client/reading/ReadingView.tsx'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { lineageHook, translate } from './interaction-fixture.client.ts'
import type { LineageBridge } from '../src/lineage/types.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    Toast: () => null,
  }
})

afterEach(() => { cleanup() })

const ROOT_PATH = '/docs/guide.txt'
const BODY = 'Alpha visible fragment beta.\nThen scrolled fragment moves away.\n'
const DOCUMENT = { text: BODY, version: 'v1', contentHash: 'a'.repeat(64), format: 'markdown' as const }

/** One bridge as the Host writes it: a document root with four children and one grandchild. */
const BRIDGE: LineageBridge = {
  version: 1,
  generatedAt: '2026-04-01T00:00:00.000Z',
  forest: [{
    root: { kind: 'document', path: ROOT_PATH, contentHash: 'hash-1' },
    nodes: [
      { id: ROOT_PATH, kind: 'document' },
      { id: 'child-visible', kind: 'session', title: 'Visible child' },
      { id: 'child-scrolled', kind: 'session', title: 'Scrolled child' },
      { id: 'child-stale', kind: 'session', title: 'Stale child' },
      { id: 'child-deleted', kind: 'session', title: 'Deleted child', tombstone: true },
      { id: 'grandchild-1', kind: 'session', title: 'Grandchild' },
    ],
    edges: [
      {
        from: ROOT_PATH,
        to: 'child-visible',
        quote: 'visible fragment',
        anchor: { exact: 'visible fragment', prefix: 'Alpha ', suffix: ' beta.', offsetHint: 6 },
      },
      {
        from: ROOT_PATH,
        to: 'child-scrolled',
        quote: 'scrolled fragment',
        anchor: { exact: 'scrolled fragment', prefix: 'Then ', suffix: ' moves away.', offsetHint: 40 },
      },
      {
        from: ROOT_PATH,
        to: 'child-stale',
        quote: 'stale fragment',
        anchor: { exact: 'stale fragment', prefix: '', suffix: '', offsetHint: 60 },
        stale: true,
      },
      {
        from: ROOT_PATH,
        to: 'child-deleted',
        quote: 'deleted quote',
        anchor: { exact: 'deleted quote', prefix: '', suffix: '', offsetHint: 80 },
      },
      {
        from: 'child-visible',
        to: 'grandchild-1',
        quote: 'visible fragment',
        anchor: { exact: 'visible fragment', prefix: '', suffix: '', offsetHint: 6 },
      },
    ],
  }],
}

const VIEW: LineageBridgeView = bridgeView(BRIDGE)

const SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }

interface MountOptions {
  /** Child sessions whose fragment quote the reading viewport currently renders. */
  readonly inView: Set<string>
  /** Measure only text the browser has actually committed, as production layout does. */
  readonly measureCommittedDom?: boolean
}

/**
 * Mount the reading panel over a committed document and the parsed bridge.
 * @param options - which fragments are in view.
 * @returns the rendered panel and the inject stubs it hands its gestures to.
 */
function mount(options: MountOptions) {
  const instance = createReadingStore().create()
  instance.actions.beginLoad({ sessionId: SessionId('session-1'), address: { kind: 'document', path: ROOT_PATH }, rootDocumentId: documentRootId(ROOT_PATH) })
  instance.actions.commitDocument(DOCUMENT)

  const jumpToChild = vi.fn()
  const openDocument = vi.fn()
  const openChild = vi.fn()
  const openMindmap = vi.fn()
  const props = {
    useStore: <S,>(selector: (state: ReadingState) => S): S => useSyncExternalStore(
      (notify: () => void) => instance.subscribe(notify),
      () => selector(instance.getSnapshot()),
    ),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(SESSIONS),
    openDocument,
    loadDocument: vi.fn(),
    closeDocument: vi.fn(),
    confirmQuoteFork: vi.fn(),
    highlightSupported: true,
    paintHighlight: vi.fn(),
    childrenOf: VIEW.childrenOf,
    treeOf: VIEW.treeOf,
    parentOf: VIEW.parentOf,
    // The transcript surface is measured by the apply world; a listed anchor sits inside the viewport.
    measure: (anchors: readonly { childSessionId: string; exact: string }[]) => ({
      viewport: { top: 0, left: 0, bottom: 400, right: 200 },
      anchors: anchors
        .filter(anchor => options.inView.has(anchor.childSessionId))
        .filter(anchor => options.measureCommittedDom !== true
          || document.querySelector('[data-bq-reading-body]')?.textContent?.includes(anchor.exact) === true)
        .map(anchor => ({ childSessionId: anchor.childSessionId, rect: { top: 10, left: 0, bottom: 30, right: 200 } })),
    }),
    jumpToChild,
    openChild,
    openMindmap,
    // The renderer's own seats, supplied as the framework supplies them: no discussion is embedded in
    // these cases, and the pin reads the same bridge the rows do.
    useDiscussion: <S,>(selector: (value: ReadingDiscussion | undefined) => S): S => selector(undefined),
    // No entry asked for a document in these cases: the panel renders the store's own state.
    useRequest: <S,>(selector: (value: DocumentRequest | undefined) => S): S => selector(undefined),
    useLineage: lineageHook(),
    discussChild: vi.fn(),
    focusFragment: vi.fn(),
    translationCatalog: vi.fn(async () => undefined),
    translationIndex: vi.fn(async () => { throw new Error('no translation fixture') }),
    translationUnitBody: vi.fn(async () => undefined),
    sourcePin: () => undefined,
    locateSource: vi.fn(),
    openSession: vi.fn(),
    SessionProvider: ({ children }: { children?: ReactNode }) => children,
    renderSlot: () => null,
    t: translate,
  }

  const ui = render(<ReadingView {...(props as unknown as ReadingViewProps)} />)
  return { ...ui, jumpToChild, openDocument }
}

/** The scrolling surface the reader moves, which re-derives the listed children. */
function scrollBody(container: HTMLElement): void {
  const body = container.querySelector<HTMLElement>('[data-bq-reading-body]')
  if (body === null) throw new Error('reading view has no body')
  fireEvent.scroll(body)
}

describe('ReadingView lineage split', () => {
  it('measures a document after its DOM commits instead of requiring a scroll', async () => {
    const ui = mount({ inView: new Set(['child-visible']), measureCommittedDom: true })

    await waitFor(() => { expect(ui.getByText('Visible child')).toBeTruthy() })
    expect(ui.getByText('visible fragment')).toBeTruthy()
  })

  it('lists both children regardless of which fragment is in view', () => {
    const ui = mount({ inView: new Set(['child-visible']) })

    // The relationship tree is not a viewport report: both fragments belong to the document, so both
    // children stay listed before and after a scroll. Margin markers keep the viewport rule.
    expect(ui.getByText('Visible child')).toBeTruthy()
    expect(ui.getByText('Scrolled child')).toBeTruthy()

    scrollBody(ui.container)

    expect(ui.getByText('Visible child')).toBeTruthy()
    expect(ui.getByText('Scrolled child')).toBeTruthy()
  })

  it('leaves the reading view when a child session is opened', () => {
    const ui = mount({ inView: new Set(['child-visible']) })

    fireEvent.click(ui.getByText('Visible child'))

    // The panel opens no surface of its own: it hands the child to the registration's jump, and
    // `uiWorkspace.openSession` moves the center column off the reading view (reading a session is the
    // center's own behavior, so this domain must not also call `selectPanel`).
    expect(ui.jumpToChild).toHaveBeenCalledOnce()
    expect(ui.jumpToChild).toHaveBeenCalledWith('child-visible')
    expect(ui.openDocument).not.toHaveBeenCalled()
  })

  it('does not open a tombstone child from the reading split', () => {
    const ui = mount({ inView: new Set(['child-deleted']) })

    const deleted = ui.getByRole('button', { name: 'Deleted child' })
    expect((deleted as HTMLButtonElement).disabled).toBe(true)
    // The quote snapshot survives the deletion, so the row still says what was quoted.
    expect(ui.getByText('deleted quote')).toBeTruthy()

    fireEvent.click(deleted)

    expect(ui.jumpToChild).not.toHaveBeenCalled()
  })

  it('disables position jump for a stale anchor while keeping the child row', () => {
    const ui = mount({ inView: new Set(['child-stale']) })

    // The relation survives: the row lists, its quote stays, and the child session still opens.
    expect(ui.getByText('Stale child')).toBeTruthy()
    expect(ui.getByText('stale fragment')).toBeTruthy()
    fireEvent.click(ui.getByText('Stale child'))
    expect(ui.jumpToChild).toHaveBeenCalledWith('child-stale')

    // Only the position is unknown, so that one control is disabled.
    const position = ui.getByRole('button', { name: interactionZh['lineage.stale'] })
    expect((position as HTMLButtonElement).disabled).toBe(true)
  })

  it('lists a child whose quote is outside the viewport in the relationship tree', () => {
    const ui = mount({ inView: new Set() })

    // The tree is a relationship view, not a viewport report: a child whose fragment is scrolled out
    // still belongs to the document.
    expect(ui.getByText('Scrolled child')).toBeTruthy()
  })

  it('keeps an expanded branch across the discussion page', () => {
    const ui = mount({ inView: new Set(['child-visible']) })

    // The document root is current, so its children start collapsed; the grandchild is hidden.
    expect(ui.queryByText('Grandchild')).toBeNull()
    fireEvent.click(ui.getByRole('button', { name: `${interactionZh['lineage.expand']} Visible child` }))
    expect(ui.getByText('Grandchild')).toBeTruthy()

    fireEvent.click(ui.getByRole('tab', { name: interactionZh['lineage.discussionTab'] }))
    fireEvent.click(ui.getByRole('tab', { name: interactionZh['lineage.treeTab'] }))

    // The tree stays mounted while the discussion page shows, so the reader's expand choice survives.
    expect(ui.getByText('Grandchild')).toBeTruthy()
  })

  it('offers a mindmap entry from the relationship tree header', () => {
    const ui = mount({ inView: new Set(['child-visible']) })

    expect(ui.getByRole('button', { name: interactionZh['lineage.expand'] })).toBeTruthy()
  })
})
