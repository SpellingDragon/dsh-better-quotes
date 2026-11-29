// @vitest-environment jsdom
/**
 * The reading view's discussion split: the focused fragment's quote-fork child is read beside the
 * document, and the document never leaves the reading view to make room for it.
 *
 * The embedded Conversation itself is the framework's (`conversation.content`, embedded variant, checked
 * by the 2.18 probe); what this spec drives is this domain's half — the session-scoped child seat, the
 * retained reference it is bound to, and the empty state that replaces it when the focused fragment has
 * no child at all.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement, useSyncExternalStore, type ReactNode } from 'react'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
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
    Toast: () => null,
  }
})

afterEach(() => { cleanup() })

const ROOT_PATH = '/docs/guide.txt'
const BODY = 'Alpha visible fragment beta.\n'
const DOCUMENT = { text: BODY, version: 'v1', contentHash: 'a'.repeat(64), format: 'markdown' as const }

/** One document root with a child quoting part of it. */
const BRIDGE: LineageBridge = {
  version: 1,
  generatedAt: '2026-04-01T00:00:00.000Z',
  forest: [{
    root: { kind: 'document', path: ROOT_PATH, contentHash: 'hash-1' },
    nodes: [
      { id: ROOT_PATH, kind: 'document' },
      { id: 'child-1', kind: 'session', title: 'Child session' },
    ],
    edges: [{
      from: ROOT_PATH,
      to: 'child-1',
      quote: 'visible fragment',
      anchor: { exact: 'visible fragment', prefix: 'Alpha ', suffix: ' beta.', offsetHint: 6 },
    }],
  }],
}

const VIEW = bridgeView(BRIDGE)
const SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }

/** One retained child reference, as `sessions.retain` hands it over. */
function retained(childSessionId: string): SessionReference {
  return {
    sessionId: SessionId(childSessionId),
    ready: Promise.resolve({}),
    binding: {},
    release: vi.fn(),
  } as unknown as SessionReference
}

interface MountOptions {
  /** The discussion the apply world retains; absent means nothing is focused. */
  readonly discussion?: ReadingDiscussion
}

/**
 * Mount the reading panel over a committed document.
 * @param options - the embedded discussion, when the case has one.
 * @returns the rendered panel and the stubs it reached.
 */
function mount(options: MountOptions = {}) {
  const instance = createReadingStore().create()
  instance.actions.beginLoad({ sessionId: SessionId('session-1'), address: { kind: 'document', path: ROOT_PATH }, rootDocumentId: documentRootId(ROOT_PATH) })
  instance.actions.commitDocument(DOCUMENT)

  const jumpToChild = vi.fn()
  const discussChild = vi.fn()
  const focusFragment = vi.fn()
  const SessionProvider = vi.fn(({ children }: { children?: ReactNode }) => createElement('div', null, children))
  const renderSlot = vi.fn(() => createElement('span', { 'data-embedded-discussion': '' }, 'embedded discussion'))

  const props = {
    useStore: <S,>(selector: (state: ReadingState) => S): S => useSyncExternalStore(
      (notify: () => void) => instance.subscribe(notify),
      () => selector(instance.getSnapshot()),
    ),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(SESSIONS),
    useDiscussion: <S,>(selector: (value: ReadingDiscussion | undefined) => S): S => selector(options.discussion),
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
    openChild: vi.fn(),
    openMindmap: vi.fn(),
    SessionProvider,
    renderSlot,
    t: translate,
  }

  const ui = render(createElement(ReadingView, props as unknown as ReadingViewProps))
  return { ...ui, instance, jumpToChild, discussChild, focusFragment, SessionProvider, renderSlot }
}

describe('reading discussion split', () => {
  it('shows the focused child discussion beside the document without leaving the reading view', async () => {
    const reference = retained('child-1')
    const ui = mount({ discussion: { childSessionId: 'child-1', reference } })

    // The document keeps the left column: no session was opened and no other panel was selected.
    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent).toBe(BODY)
    expect(ui.jumpToChild).not.toHaveBeenCalled()

    // A focused discussion moves the split to its page, binds the reference, and dispatches the child slot.
    await waitFor(() => { expect(ui.getByText('embedded discussion')).toBeTruthy() })
    expect(ui.SessionProvider).toHaveBeenCalledWith(expect.objectContaining({ session: reference }), {})
    expect(ui.renderSlot).toHaveBeenCalledWith(DISCUSSION_SLOT, {})

    // The tree page still lists the child, and its discuss affordance asks the apply world.
    fireEvent.click(ui.getByRole('tab', { name: interactionZh['lineage.treeTab'] }))
    expect(ui.getByText('Child session')).toBeTruthy()
    fireEvent.click(ui.getByRole('button', { name: interactionZh['lineage.discuss'] }))
    expect(ui.discussChild).toHaveBeenCalledWith('child-1')
    expect(ui.jumpToChild).not.toHaveBeenCalled()
  })

  it('keeps the document visible and reports an empty discussion when the fragment has no child', () => {
    const ui = mount()

    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent).toBe(BODY)
    fireEvent.click(ui.getByRole('tab', { name: interactionZh['lineage.discussionTab'] }))
    expect(ui.getByText(interactionZh['discussion.empty'])).toBeTruthy()
    // An empty discussion is not a failure: nothing claims the read or the bridge went wrong.
    expect(ui.queryByRole('alert')).toBeNull()
    expect(ui.renderSlot).not.toHaveBeenCalled()
    expect(ui.SessionProvider).not.toHaveBeenCalled()
  })
})
