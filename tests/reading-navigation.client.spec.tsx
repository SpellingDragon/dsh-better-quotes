// @vitest-environment jsdom
/**
 * Reading view navigation: the navigation list chooses which child's discussion is embedded, while the
 * row title keeps its own explicit, full-screen meaning.
 *
 * The upgrade is additive on purpose. A reader browsing the lineage stays in the document and swaps the
 * discussion beside it; a reader who wants the session itself still opens it full screen from the row
 * title, and the quote-fork creation path is untouched.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement, useSyncExternalStore, type ReactNode } from 'react'
import { cleanup, fireEvent, render, within } from '@testing-library/react'
import type { SessionListState, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { documentRootId } from '../src/lineage/anchor.ts'
import { bridgeView } from '../src/client/lineage-bridge.ts'
import type { LineageBridge } from '../src/lineage/types.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { DISCUSSION_SLOT } from '../src/client/reading/DiscussionPane.tsx'
import type { ReadingDiscussion } from '../src/client/reading/discussion.ts'
import type { DocumentRequest } from '../src/client/reading/request.ts'
import { createReadingStore, type ReadingState } from '../src/client/reading/reading-store.ts'
import { ReadingView, type ReadingViewProps } from '../src/client/reading/ReadingView.tsx'
import { lineageHook, translate } from './interaction-fixture.client.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
  }
})

afterEach(() => { cleanup() })

const ROOT_PATH = '/docs/guide.txt'
const BODY = 'Alpha visible fragment beta.\n'
const DOCUMENT = { text: BODY, version: 'v1', contentHash: 'a'.repeat(64), format: 'markdown' as const }

/** One document root with two children, each quoting a different fragment. */
const BRIDGE: LineageBridge = {
  version: 1,
  generatedAt: '2026-04-01T00:00:00.000Z',
  forest: [{
    root: { kind: 'document', path: ROOT_PATH, contentHash: 'hash-1' },
    nodes: [
      { id: ROOT_PATH, kind: 'document' },
      { id: 'child-1', kind: 'session', title: 'First child' },
      { id: 'child-2', kind: 'session', title: 'Second child' },
    ],
    edges: [
      {
        from: ROOT_PATH,
        to: 'child-1',
        quote: 'visible fragment',
        anchor: { exact: 'visible fragment', prefix: 'Alpha ', suffix: ' beta.', offsetHint: 6 },
      },
      {
        from: ROOT_PATH,
        to: 'child-2',
        quote: 'Alpha',
        anchor: { exact: 'Alpha', prefix: '', suffix: ' visible', offsetHint: 0 },
      },
    ],
  }],
}

const VIEW = bridgeView(BRIDGE)
const SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }

function retained(childSessionId: string): SessionReference {
  return {
    sessionId: SessionId(childSessionId),
    ready: Promise.resolve({}),
    binding: {},
    release: vi.fn(),
  } as unknown as SessionReference
}

/**
 * Mount the reading panel over a committed document with two listed children.
 * @returns the rendered panel, its inject stubs, and a way to publish another embedded discussion.
 */
function mount() {
  const instance = createReadingStore().create()
  instance.actions.beginLoad({ sessionId: SessionId('session-1'), address: { kind: 'document', path: ROOT_PATH }, rootDocumentId: documentRootId(ROOT_PATH) })
  instance.actions.commitDocument(DOCUMENT)

  const jumpToChild = vi.fn()
  const discussChild = vi.fn()
  const focusFragment = vi.fn()
  const renderSlot = vi.fn(() => createElement('span', { 'data-embedded-discussion': '' }, 'embedded discussion'))
  let discussion: ReadingDiscussion | undefined

  const props = (): Record<string, unknown> => ({
    useStore: <S,>(selector: (state: ReadingState) => S): S => useSyncExternalStore(
      (notify: () => void) => instance.subscribe(notify),
      () => selector(instance.getSnapshot()),
    ),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(SESSIONS),
    useDiscussion: <S,>(selector: (value: ReadingDiscussion | undefined) => S): S => selector(discussion),
    // No entry asked for a document in these cases: the panel renders the store's own state.
    useRequest: <S,>(selector: (value: DocumentRequest | undefined) => S): S => selector(undefined),
    useLineage: lineageHook(),
    openDocument: vi.fn(),
    loadDocument: vi.fn(),
    closeDocument: vi.fn(),
    confirmQuoteFork: vi.fn(),
    highlightSupported: true,
    paintHighlight: vi.fn(),
    childrenOf: VIEW.childrenOf,
    treeOf: VIEW.treeOf,
    parentOf: VIEW.parentOf,
    measure: (anchors: readonly { childSessionId: string }[]) => ({
      viewport: { top: 0, left: 0, bottom: 400, right: 200 },
      anchors: anchors.map(anchor => ({ childSessionId: anchor.childSessionId, rect: { top: 10, left: 0, bottom: 30, right: 200 } })),
    }),
    jumpToChild,
    backToParent: vi.fn(),
    discussChild,
    focusFragment,
    translationCatalog: vi.fn(async () => undefined),
    translationIndex: vi.fn(async () => { throw new Error('no translation fixture') }),
    translationUnitBody: vi.fn(async () => undefined),
    // The banner above the transcript reads this; these cases have no quote-fork edge to pin.
    sourcePin: () => undefined,
    locateSource: vi.fn(),
    openSession: vi.fn(),
    SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
    renderSlot,
    t: translate,
  })

  const ui = render(createElement(ReadingView, props() as unknown as ReadingViewProps))
  return {
    ...ui,
    instance,
    jumpToChild,
    discussChild,
    renderSlot,
    /** Publish the discussion the apply world would retain after a discuss request. */
    embed(childSessionId: string): void {
      discussion = { childSessionId, reference: retained(childSessionId) }
      ui.rerender(createElement(ReadingView, props() as unknown as ReadingViewProps))
    },
  }
}

describe('reading view navigation', () => {
  it('switches the embedded discussion when a navigation row discuss button is clicked', () => {
    const ui = mount()

    // The reader picks the second child's fragment: that row asks the apply world to embed that child.
    const rows = ui.getAllByRole('listitem')
    const second = rows.find(row => row.textContent?.includes('Second child'))
    if (second === undefined) throw new Error('no row for the second child')
    fireEvent.click(within(second).getByRole('button', { name: interactionZh['lineage.discuss'] }))
    expect(ui.discussChild).toHaveBeenCalledWith('child-2')
    expect(ui.jumpToChild).not.toHaveBeenCalled()
    expect(ui.renderSlot).not.toHaveBeenCalled()
    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent).toBe(BODY)

    // The apply world retains that child and publishes it; the split now embeds it, document unchanged.
    ui.embed('child-2')
    expect(ui.renderSlot).toHaveBeenCalledWith(DISCUSSION_SLOT, {})
    expect(ui.getByText('embedded discussion')).toBeTruthy()
    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent).toBe(BODY)
    expect(ui.jumpToChild).not.toHaveBeenCalled()
  })

  it('keeps the full screen jump on the row title and never replaces it with the embedded path', () => {
    const ui = mount()
    ui.embed('child-1')

    // A newly focused discussion moves the split to its page; the tree keeps its own row action.
    fireEvent.click(ui.getByRole('tab', { name: interactionZh['lineage.treeTab'] }))
    fireEvent.click(ui.getByRole('button', { name: 'Second child' }))

    // The title keeps its own explicit action: it opens the session instead of the discussion beside it.
    expect(ui.jumpToChild).toHaveBeenCalledWith('child-2')
    expect(ui.discussChild).not.toHaveBeenCalled()
    // The embedded discussion is not dropped by a jump the framework performs.
    expect(ui.renderSlot).toHaveBeenCalledWith(DISCUSSION_SLOT, {})
  })
})
