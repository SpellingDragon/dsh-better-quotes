// @vitest-environment jsdom
/**
 * Probe (leaf 2.18): can a quote-fork child's Conversation be embedded in the reading view's right
 * split, and does the registration contribute only the framework's Conversation rather than a transcript
 * of its own?
 *
 * The embeddability itself is a property of dsh at `dsh-v0.2.1-rc.3`, read from its sources rather than
 * guessed: `conversation.content` is a SlotFactory whose input carries `variant: 'embedded'`
 * (`ui-conversation/contract/slots.ts`), the renderer hands a `SessionProvider` seat to any entry that
 * declares a non-root child (`ui-renderer/scoped-slots.tsx` `standardKit`), and `sessions.retain` returns
 * a reference this plugin owns (`api-session-controller/contract/sessions.ts`). The precedent is
 * `ui-subagent/src/client/sidebar-chat/index.tsx`, which embeds a child session in a right-Sidebar tab
 * exactly this way.
 *
 * What a jsdom run can prove is this plugin's half: the reading panel declares the session-scoped child,
 * the inject face retains one reference for the child it embeds, the child slot asks the shared factory
 * for its embedded variant, and no message markup comes from this plugin. Whether the real factory paints
 * a live Conversation and composer in a running dsh profile is the real-machine leg recorded in the run
 * notes.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { cleanup, render } from '@testing-library/react'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { registerInteraction } from '../src/client/interaction.ts'
import {
  DISCUSSION_SLOT,
  EmbeddedDiscussion,
  FixedChatView,
  type EmbeddedDiscussionProps,
} from '../src/client/reading/DiscussionPane.tsx'
import type { ReadingViewInjected } from '../src/client/reading/ReadingView.tsx'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { createStubRuntime, type StubRuntime } from './interaction-fixture.client.ts'

const runtimes: StubRuntime[] = []

// The reading panel's markdown renderer is dsh's shared primitive package; this probe drives the
// discussion slot, not the document renderer, so the import is stubbed exactly as the registration
// specs stub it.
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    IconContextInjectionOutlineRegular: () => null,
  }
})

function start(): StubRuntime {
  const runtime = createStubRuntime({})
  registerInteraction(runtime.ctx)
  runtimes.push(runtime)
  return runtime
}

afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  vi.restoreAllMocks()
  cleanup()
})

/** One bound child session whose Conversation is already past its first turn. */
const ACTIVE_CHILD = {
  id: 'child-1',
  blank: false,
  awaitingFirstTurn: false,
  running: false,
  openState: 'open',
} as unknown as SessionSnapshot

/** The session list row the embedded occurrence reads for its blank state. */
const SESSIONS = {
  ids: [],
  byId: { 'child-1': { blank: false } },
  phase: 'ready',
  projectionsBySession: {},
} as unknown as SessionListState

/**
 * Standard props of the embedded discussion entry, as the renderer binds them inside a session scope.
 * @param renderFactorySlot - the factory dispatch the renderer hands every entry.
 * @returns the composed props of the child slot component.
 */
function embeddedProps(renderFactorySlot: EmbeddedDiscussionProps['renderFactorySlot']): EmbeddedDiscussionProps {
  return {
    sessionId: 'child-1' as SessionId,
    useSession: <S,>(select: (value: SessionSnapshot) => S): S => select(ACTIVE_CHILD),
    useConversation: <S,>(select: (value: { activeTargets: ReadonlySet<string> }) => S): S =>
      select({ activeTargets: new Set<string>() }),
    useSessions: <S,>(select: (state: SessionListState) => S): S => select(SESSIONS),
    renderFactorySlot,
  } as unknown as EmbeddedDiscussionProps
}

describe('conversation embed probe', () => {
  it('requests the embedded conversation content factory for the focused child session', () => {
    const runtime = start()
    const face = runtime.face<ReadingViewInjected>('main')

    face.discussChild('child-1')

    // The apply world took exactly one reference for the child it embeds, and publishes it to the renderer.
    expect(runtime.retained).toHaveLength(1)
    expect(runtime.retained[0]).toMatchObject({ sessionId: 'child-1', source: 'betterQuotesDiscussion' })
    expect(face.hooks.discussion.getSnapshot()?.childSessionId).toBe('child-1')

    // The registered child slot renders the shared Conversation factory in its embedded variant.
    const renderFactorySlot = vi.fn(() => createElement('div', { 'data-embedded-conversation': '' }))
    const ui = render(createElement(EmbeddedDiscussion, embeddedProps(renderFactorySlot)))

    expect(renderFactorySlot).toHaveBeenCalledWith(
      'conversation.content',
      { variant: 'embedded', phase: 'active', hero: false },
      { slots: { views: FixedChatView } },
    )
    expect(ui.container.querySelector('[data-embedded-conversation]')).not.toBeNull()
    // The discussion slot is the child of the reading panel registration, so the renderer binds it.
    expect(runtime.registration(DISCUSSION_SLOT)).toBeDefined()
  })

  it('renders no self built transcript and releases the child reference on disposal', () => {
    const runtime = start()
    const face = runtime.face<ReadingViewInjected>('main')

    face.discussChild('child-1')
    const renderFactorySlot = vi.fn(() => createElement('div', { 'data-embedded-conversation': '' }))
    const ui = render(createElement(EmbeddedDiscussion, embeddedProps(renderFactorySlot)))

    // Everything inside the discussion is the factory's: no message rows, no composer, no quote echo.
    for (const selector of ['[data-bq-transcript]', '[data-chat-node-key]', '.bq-discussion-message', 'form']) {
      expect(ui.container.querySelector(selector)).toBeNull()
    }
    expect(ui.container.querySelector('[data-bq-discussion-body]')?.childElementCount).toBe(1)

    runtime.dispose()

    // The plugin's single reference is released with the registration; nothing keeps the child open.
    expect(runtime.retained[0]?.release).toHaveBeenCalledOnce()
    expect(face.hooks.discussion.getSnapshot()).toBeUndefined()
    expect(runtime.registration(DISCUSSION_SLOT)).toBeUndefined()
  })

  it('retains one child at a time and releases the previous reference when the child changes', () => {
    const runtime = start()
    const face = runtime.face<ReadingViewInjected>('main')

    expect(face.hooks.discussion.getSnapshot()).toBeUndefined()
    face.discussChild('child-1')
    face.discussChild('child-1')
    face.discussChild('child-2')

    // Repeating the same child retains nothing new; a different child releases the previous reference.
    expect(runtime.retained.map(entry => entry.sessionId)).toEqual(['child-1', 'child-2'])
    expect(runtime.retained[0]?.release).toHaveBeenCalledOnce()
    expect(runtime.retained[1]?.release).not.toHaveBeenCalled()
    expect(face.hooks.discussion.getSnapshot()?.childSessionId).toBe('child-2')
  })
})

describe('fixed chat view', () => {
  it('routes the embedded occurrence to the child session chat view', () => {
    const renderSlot = vi.fn(() => null)
    render(createElement(FixedChatView, { renderSlot } as unknown as ConversationViewsProps))

    expect(renderSlot).toHaveBeenCalledWith('conversation.session', { view: 'chat' })
  })
})
