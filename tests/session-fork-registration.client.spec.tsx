// @vitest-environment jsdom
/**
 * The registered session-fragment contribution, driven end to end.
 *
 * The component and the confirm face come from `registerInteraction` itself: the component is the one
 * `conversation.input.overlay` seats under `better-quotes-session-fragment`, and the face is the
 * registration's own inject factory, so confirming travels the production path from the DOM selection to
 * `sessions.create` / `sessions.using` / `openSession` rather than a helper called directly.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'
import { captureSessionAnchor } from '../src/lineage/anchor.ts'
import { parseLineageMetadata } from '../src/lineage/metadata.ts'
import { LINEAGE_BRIDGE_FILE } from '../src/lineage/transport.ts'
import type { LineageBridge } from '../src/lineage/types.ts'
import { registerInteraction } from '../src/client/interaction.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { SessionSelection, type SessionSelectionInjected } from '../src/client/selection/SessionSelection.tsx'
import { snapshotOf, userNode } from './fixtures.client.ts'
import { createStubRuntime, page, translate, type StubRuntime } from './interaction-fixture.client.ts'

// The registration's module graph reaches the shared primitives; the ones it renders are not under test
// here, so they stand in with their visible contract.
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    Tag: ({ children }: { children?: unknown }) => createElement('span', null, children as never),
    Tooltip: ({ children }: { children?: unknown }) => children,
    IconContextInjectionOutlineRegular: () => null,
  }
})

/** Model-facing text of the one rendered message the transcript holds. */
const MESSAGE = 'alpha beta gamma'

/** The fragment every case selects: `beta`, at the same offsets the message text carries it. */
const FRAGMENT = { start: 6, end: 10 }

/** Model-facing text that carries the fragment twice, so only the selection tells the two apart. */
const REPEATED_MESSAGE = 'beta then beta'

/** The second `beta` of {@link REPEATED_MESSAGE}, which is the one the repeated-fragment case selects. */
const SECOND_FRAGMENT = { start: 10, end: 14 }

/** Session whose creation edge the bridge records, and therefore the parent of the new child. */
const PARENT_SESSION = 'child-2'

/** The session the fixture's `sessions.create` answers with. */
const CHILD_SESSION = 'child-1'

/** Registration id production seats the contribution under, inside the composer's overlay list. */
const CONTRIBUTION = 'better-quotes-session-fragment'

/** The question a reader drafts beside the quoted fragment. */
const QUESTION = 'why this fragment?'

const runtimes: StubRuntime[] = []

afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  vi.restoreAllMocks()
  cleanup()
})

/**
 * Start the interaction registration over the stub browser context.
 * @param options - session identity, bridge pages, and any failure the stub should report.
 * @returns the runtime the case drives and inspects.
 */
function start(options: Parameters<typeof createStubRuntime>[0] = {}): StubRuntime {
  const runtime = createStubRuntime(options)
  registerInteraction(runtime.ctx)
  runtimes.push(runtime)
  return runtime
}

/**
 * One bridge whose document root records a creation edge to {@link PARENT_SESSION}.
 * @returns the parsed bridge document the Host would have written for the reader's root.
 */
function sessionBridge(): LineageBridge {
  return {
    version: 1,
    generatedAt: '2026-04-01T00:00:00.000Z',
    forest: [{
      root: { kind: 'document', path: '/notes.txt', contentHash: 'hash-1' },
      nodes: [
        { id: '/notes.txt', kind: 'document' },
        { id: PARENT_SESSION, kind: 'session', title: 'Parent fork' },
      ],
      edges: [{
        from: '/notes.txt',
        to: PARENT_SESSION,
        quote: 'beta',
        anchor: { exact: 'beta', prefix: 'Alpha ', suffix: ' gamma', offsetHint: 6 },
      }],
    }],
  }
}

/** The Chat snapshot of the transcript the contribution observes: one durable user message. */
function chatOf(text: string = MESSAGE): ChatSnapshot {
  return snapshotOf([userNode({
    key: 'message-row',
    seq: 2,
    time: 1,
    messageId: 'message-2',
    content: [{ type: 'text', text }],
  })])
}

/**
 * Compose the props the renderer seats on this session-scoped overlay entry.
 *
 * The inject face is the registration's own factory, so the confirm verb under test is the production
 * closure over the browser context; `useConversation` is the session standard seat, answered here with
 * the fixture snapshot.
 * @param runtime - the started registration.
 * @param sessionId - the session the entry renders under.
 * @param chat - the Chat snapshot the selection is measured against.
 * @returns the props of the registered component.
 */
function contributionProps(
  runtime: StubRuntime,
  sessionId: string,
  chat: ChatSnapshot,
): Parameters<typeof SessionSelection>[0] {
  const conversation = { views: new Map<string, ChatSnapshot>([['chat', chat]]) }
  return {
    ...runtime.face<SessionSelectionInjected>('conversation.input.overlay', CONTRIBUTION),
    sessionId,
    useConversation: (<S,>(select: (snapshot: typeof conversation) => S): S => select(conversation)),
    t: translate,
  } as unknown as Parameters<typeof SessionSelection>[0]
}

/**
 * Render the registered contribution beside one message row, the way the composer and the Chat renderer
 * do.
 * @param runtime - the started registration.
 * @param sessionId - the session the entry renders under.
 * @param text - model-facing text of the message row the case selects inside.
 * @returns the rendered harness and its queries.
 */
function mount(runtime: StubRuntime, sessionId: string, text: string = MESSAGE) {
  const registration = runtime.registration('conversation.input.overlay', CONTRIBUTION)
  if (registration === undefined) throw new Error('the session fragment contribution is not registered')
  const component = registration.component as typeof SessionSelection
  return render(createElement(
    'div',
    null,
    createElement(component, contributionProps(runtime, sessionId, chatOf(text))),
    createElement('article', { 'data-chat-node-key': 'message-row' }, text),
  ))
}

/**
 * Select the fragment inside the rendered message row and report it as a browser does.
 * @param container - the rendered harness holding the message row.
 * @param fragment - the message offsets the reader drags over; the default is the first case's fragment.
 */
function selectFragment(
  container: HTMLElement,
  fragment: { start: number; end: number } = FRAGMENT,
): void {
  const row = container.querySelector('[data-chat-node-key]')
  if (row === null) throw new Error('the harness rendered no message row')
  const text = row.firstChild
  if (text === null) throw new Error('the message row carries no text node')
  const range = document.createRange()
  range.setStart(text, fragment.start)
  range.setEnd(text, fragment.end)
  const selection = document.getSelection()
  if (selection === null) throw new Error('the document has no selection')
  selection.removeAllRanges()
  selection.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
}

describe('session fork registration', () => {
  it('creates a nested quote fork through the registered session selection contribution', async () => {
    const runtime = start({
      sessionId: PARENT_SESSION,
      byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(sessionBridge()))] },
    })
    const fork = vi.fn()
    ;(runtime.ctx as unknown as { sessions: { fork: unknown } }).sessions.fork = fork

    const ui = mount(runtime, PARENT_SESSION)

    // The production registration is what seats both halves: this component in the composer's overlay
    // list, under this id, with its own confirm closure as the injected face.
    expect(runtime.registration('conversation.input.overlay', CONTRIBUTION)?.component).toBe(SessionSelection)

    selectFragment(ui.container)
    await waitFor(() => {
      expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('beta')
    })

    fireEvent.change(ui.getByPlaceholderText(interactionZh['selection.questionPlaceholder']), {
      target: { value: QUESTION },
    })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))

    // The child is created, its first message logged through the session binding, and then opened: the
    // three production verbs the registered face reaches. The child's lineage tab is raised once the
    // workspace has switched to it.
    await waitFor(() => { expect(runtime.opened).toEqual([CHILD_SESSION]) })
    await waitFor(() => {
      expect(runtime.tabsOpened).toEqual([{ sessionId: CHILD_SESSION, kind: 'better-quotes-lineage' }])
    })
    expect(runtime.sessions.create).toHaveBeenCalledOnce()
    expect(runtime.sessions.using).toHaveBeenCalledWith(CHILD_SESSION, { source: 'betterQuotes' }, expect.any(Function))
    // No native fork is involved: the child starts empty on purpose.
    expect(fork).not.toHaveBeenCalled()

    const prompt = runtime.sessions.prompts[0]?.text ?? ''
    const metadata = parseLineageMetadata(prompt)
    expect(metadata?.source).toEqual({
      kind: 'session',
      sessionId: PARENT_SESSION,
      messageId: 'message-2',
      seq: 2,
    })
    expect(metadata?.anchor).toEqual(
      captureSessionAnchor({ messageId: 'message-2', seq: 2, text: MESSAGE }, FRAGMENT.start, FRAGMENT.end),
    )
    expect(metadata?.quote).toBe('beta')
    // Root to parent: the document the parent was forked from, then the parent session itself.
    expect(metadata?.parentChain).toEqual([
      { kind: 'document', id: '/notes.txt' },
      { kind: 'session', id: PARENT_SESSION },
    ])
    expect(prompt).toContain(QUESTION)

    // The drafts are spent with the fork the reader confirmed.
    expect(ui.queryByLabelText(interactionZh['selection.quote'])).toBeNull()
  })

  it('records the selected occurrence in a repeated-fragment nested fork', async () => {
    const runtime = start({
      sessionId: PARENT_SESSION,
      byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(sessionBridge()))] },
    })

    const ui = mount(runtime, PARENT_SESSION, REPEATED_MESSAGE)

    // Both `beta`s are rendered verbatim inside the one row, so the selection's own position is the only
    // evidence of which occurrence the reader quoted.
    selectFragment(ui.container, SECOND_FRAGMENT)
    await waitFor(() => {
      expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('beta')
    })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))

    await waitFor(() => { expect(runtime.opened).toEqual([CHILD_SESSION]) })

    const metadata = parseLineageMetadata(runtime.sessions.prompts[0]?.text ?? '')
    expect(metadata?.source).toEqual({
      kind: 'session',
      sessionId: PARENT_SESSION,
      messageId: 'message-2',
      seq: 2,
    })
    expect(metadata?.quote).toBe('beta')
    // The envelope carries the occurrence the reader selected, not the first one holding the same text.
    const anchor = metadata?.anchor
    if (anchor === undefined || !('messageId' in anchor)) throw new Error('the envelope carried no session anchor')
    expect(anchor.messageId).toBe('message-2')
    expect(anchor.seq).toBe(2)
    expect(anchor.offsetHint).toBe(SECOND_FRAGMENT.start)
    expect(anchor).toEqual(
      captureSessionAnchor(
        { messageId: 'message-2', seq: 2, text: REPEATED_MESSAGE },
        SECOND_FRAGMENT.start,
        SECOND_FRAGMENT.end,
      ),
    )
  })

  it('keeps an orphan session fragment draft without creating a child', async () => {
    // A plain conversation the bridge records no creation edge for: its chain never reaches a document
    // root, so no parent chain can be built and no child may be invented.
    const runtime = start({
      sessionId: 'session-1',
      byPath: {
        [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify({ version: 1, generatedAt: '', forest: [] }))],
      },
    })

    const ui = mount(runtime, 'session-1')

    selectFragment(ui.container)
    await waitFor(() => {
      expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('beta')
    })

    fireEvent.change(ui.getByPlaceholderText(interactionZh['selection.questionPlaceholder']), {
      target: { value: QUESTION },
    })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))

    // The failure is visible in the reader's own words, and both drafts survive it.
    const expected = interactionZh['selection.failed']
      .replace('{reason}', interactionZh['selection.parentUnavailable'])
    await waitFor(() => { expect(ui.getByRole('alert').textContent).toBe(expected) })
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('beta')
    const question = ui.getByPlaceholderText(interactionZh['selection.questionPlaceholder'])
    expect((question as HTMLInputElement).value).toBe(QUESTION)

    expect(runtime.sessions.create).not.toHaveBeenCalled()
    expect(runtime.sessions.using).not.toHaveBeenCalled()
    expect(runtime.sessions.prompts).toEqual([])
    expect(runtime.opened).toEqual([])
  })
})
