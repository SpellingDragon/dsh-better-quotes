// @vitest-environment jsdom
/** The session fragment overlay: which transcript selections qualify, and the draft the popup keeps. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor, act } from '@testing-library/react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'
import { captureSessionAnchor } from '../src/lineage/anchor.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { SessionSelection, type SessionQuoteForkRequest, type SessionSelectionProps } from '../src/client/selection/SessionSelection.tsx'
import { snapshotOf, userNode } from './fixtures.client.ts'
import { translate } from './interaction-fixture.client.ts'

const MESSAGE = 'alpha beta gamma'
const MESSAGE_KEY = 'message-row'

const chat: ChatSnapshot = snapshotOf([
  userNode({ key: MESSAGE_KEY, seq: 3, time: 1, messageId: 'message-3', content: [{ type: 'text', text: MESSAGE }] }),
])

const anchor = captureSessionAnchor({ messageId: 'message-3', seq: 3, text: MESSAGE }, 6, 10)

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

/** One rendered message row carrying the attribute the Chat renderer puts on every row. */
function renderMessage(): HTMLElement {
  const row = document.createElement('div')
  row.dataset.chatNodeKey = MESSAGE_KEY
  row.append(document.createTextNode(MESSAGE))
  document.body.append(row)
  return row
}

/** Select a character span of one element's text, as a drag inside it does, and report the change. */
function selectText(element: Element, from: number, to: number): void {
  const node = element.firstChild as Text
  const range = document.createRange()
  range.setStart(node, from)
  range.setEnd(node, to)
  const selection = document.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
}

/** Collapse the selection inside one element, as a click into the rendered text does. */
function collapseInside(element: Element): void {
  selectText(element, 3, 3)
}

/**
 * Let React apply whatever an observer reported.
 *
 * The overlay answers a DOM event by setting state, so a synchronous assertion right after the dispatch
 * would read the DOM before that update lands and would hold for a listener that never ran.
 */
async function flush(): Promise<void> {
  await act(async () => {})
}

/** An attempt held open until the case settles it, the way a fork waiting on the Host does. */
function deferred(): { readonly promise: Promise<void>; resolve(): void; reject(cause: unknown): void } {
  let resolve!: () => void
  let reject!: (cause: unknown) => void
  const promise = new Promise<void>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

function mount(overrides: Partial<SessionSelectionProps> = {}) {
  const confirmSessionFork = vi.fn(async (_request: SessionQuoteForkRequest) => undefined)
  const props = {
    sessionId: SessionId('session-1'),
    useConversation: (<T,>(select: (snapshot: { views: { get: () => ChatSnapshot } }) => T): T =>
      select({ views: { get: () => chat } })) as never,
    confirmSessionFork,
    t: translate,
    ...overrides,
  } as SessionSelectionProps
  return { ...render(<SessionSelection {...props} />), props, confirmSessionFork }
}

const quoteLabel = interactionZh['selection.quote']
const questionLabel = interactionZh['selection.questionLabel']
const confirmLabel = interactionZh['selection.confirm']
const cancelLabel = interactionZh['selection.cancel']

describe('SessionSelection', () => {
  it('shows a fragment popup for a selection inside one rendered message', async () => {
    const ui = mount()
    const row = renderMessage()

    selectText(row, 6, 10)

    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta') })
    expect((ui.getByLabelText(questionLabel) as HTMLInputElement).value).toBe('')
    expect(ui.queryByRole('alert')).toBeNull()
  })

  it('does not open for a selection outside rendered messages', async () => {
    const ui = mount()
    const row = renderMessage()
    const outside = document.createElement('p')
    outside.append(document.createTextNode(MESSAGE))
    document.body.append(outside)

    selectText(outside, 6, 10)

    await flush()
    expect(ui.queryByRole('dialog')).toBeNull()
    // The same gesture inside a message is what opens the popup, so the silence above is the observer's
    // answer about this selection rather than a listener that never ran.
    selectText(row, 6, 10)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta') })
  })

  it('portals the popup outside the composer container the overlay renders in', async () => {
    const ui = mount()
    const row = renderMessage()

    selectText(row, 6, 10)

    await waitFor(() => { expect(ui.getByRole('dialog')).toBeDefined() })
    const dialog = ui.getByRole('dialog')
    const marker = document.querySelector('[data-bq-session-selection]')
    expect(marker).not.toBeNull()
    expect(marker?.contains(dialog)).toBe(true)
    expect(ui.container.contains(dialog)).toBe(false)
  })

  it('confirms the measured anchor, the fragment, and the drafted question', async () => {
    const ui = mount()
    const row = renderMessage()
    selectText(row, 6, 10)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta') })

    fireEvent.change(ui.getByLabelText(questionLabel), { target: { value: 'why beta?' } })
    fireEvent.click(ui.getByRole('button', { name: confirmLabel }))

    await waitFor(() => { expect(ui.confirmSessionFork).toHaveBeenCalledOnce() })
    expect(ui.confirmSessionFork.mock.calls[0]?.[0]).toEqual({
      sessionId: 'session-1',
      anchor,
      quote: 'beta',
      question: 'why beta?',
    })
    await waitFor(() => { expect(ui.queryByRole('dialog')).toBeNull() })
  })

  it('keeps the fragment and the typed question when the selection moves outside the messages', async () => {
    const ui = mount()
    const row = renderMessage()
    selectText(row, 6, 10)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta') })
    fireEvent.change(ui.getByLabelText(questionLabel), { target: { value: 'why beta?' } })

    const elsewhere = document.createElement('p')
    elsewhere.append(document.createTextNode('outside the transcript'))
    document.body.append(elsewhere)
    selectText(elsewhere, 0, 7)

    await flush()
    expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta')
    expect((ui.getByLabelText(questionLabel) as HTMLInputElement).value).toBe('why beta?')
    expect(ui.confirmSessionFork).not.toHaveBeenCalled()
  })

  it('drops the draft on cancel without creating a child', async () => {
    const ui = mount()
    const row = renderMessage()
    selectText(row, 6, 10)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta') })
    fireEvent.change(ui.getByLabelText(questionLabel), { target: { value: 'why beta?' } })

    fireEvent.click(ui.getByRole('button', { name: cancelLabel }))

    await waitFor(() => { expect(ui.queryByRole('dialog')).toBeNull() })
    expect(ui.confirmSessionFork).not.toHaveBeenCalled()

    // The draft went with the popup, so the next fragment starts from an empty question.
    selectText(row, 11, 16)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('gamma') })
    expect((ui.getByLabelText(questionLabel) as HTMLInputElement).value).toBe('')
  })

  it('keeps the quote and the question and reports why a refused fork was not created', async () => {
    const reason = interactionZh['selection.parentUnavailable']
    const ui = mount({ confirmSessionFork: vi.fn(async () => { throw new Error(reason) }) as never })
    const row = renderMessage()
    selectText(row, 6, 10)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta') })
    fireEvent.change(ui.getByLabelText(questionLabel), { target: { value: 'why beta?' } })

    fireEvent.click(ui.getByRole('button', { name: confirmLabel }))

    await waitFor(() => { expect(ui.getByRole('alert').textContent).toContain(reason) })
    expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta')
    expect((ui.getByLabelText(questionLabel) as HTMLInputElement).value).toBe('why beta?')
  })

  it('drops a fragment the transcript no longer holds a selection for', async () => {
    const ui = mount()
    const row = renderMessage()
    selectText(row, 6, 10)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta') })

    collapseInside(row)

    await waitFor(() => { expect(ui.queryByRole('dialog')).toBeNull() })
  })

  it('reports a failure only for the fragment it happened on', async () => {
    const reason = interactionZh['selection.parentUnavailable']
    const ui = mount({ confirmSessionFork: vi.fn(async () => { throw new Error(reason) }) as never })
    const row = renderMessage()
    selectText(row, 6, 10)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta') })
    fireEvent.click(ui.getByRole('button', { name: confirmLabel }))
    await waitFor(() => { expect(ui.getByRole('alert').textContent).toContain(reason) })

    selectText(row, 11, 16)

    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('gamma') })
    expect(ui.queryByRole('alert')).toBeNull()
  })

  it('keeps a newly selected draft when an earlier fork succeeds', async () => {
    const earlier = deferred()
    const confirmSessionFork = vi.fn()
      .mockImplementationOnce(() => earlier.promise)
      .mockImplementationOnce(async () => undefined)
    const ui = mount({ confirmSessionFork: confirmSessionFork as never })
    const row = renderMessage()
    selectText(row, 6, 10)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta') })
    fireEvent.change(ui.getByLabelText(questionLabel), { target: { value: 'why beta?' } })
    fireEvent.click(ui.getByRole('button', { name: confirmLabel }))
    await waitFor(() => { expect(confirmSessionFork).toHaveBeenCalledTimes(1) })

    // The reader moves to another fragment while the first fork is still being created.
    selectText(row, 11, 16)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('gamma') })

    await act(async () => { earlier.resolve() })

    // The fork that settled consumed the fragment it was made on, and no other draft with it.
    expect(ui.getByLabelText(quoteLabel).textContent).toBe('gamma')
    expect((ui.getByLabelText(questionLabel) as HTMLInputElement).value).toBe('why beta?')
    // The settled attempt releases the popup: the new fragment can be forked in its own right.
    fireEvent.click(ui.getByRole('button', { name: confirmLabel }))
    await waitFor(() => { expect(confirmSessionFork).toHaveBeenCalledTimes(2) })
    expect(confirmSessionFork.mock.calls[1]?.[0]).toMatchObject({ quote: 'gamma', question: 'why beta?' })
    await waitFor(() => { expect(ui.queryByRole('dialog')).toBeNull() })
  })

  it('does not report an earlier failure on a newly selected draft', async () => {
    const reason = interactionZh['selection.parentUnavailable']
    const earlier = deferred()
    const confirmSessionFork = vi.fn(() => earlier.promise)
    const ui = mount({ confirmSessionFork: confirmSessionFork as never })
    const row = renderMessage()
    selectText(row, 6, 10)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('beta') })
    fireEvent.click(ui.getByRole('button', { name: confirmLabel }))
    await waitFor(() => { expect(confirmSessionFork).toHaveBeenCalledTimes(1) })

    selectText(row, 11, 16)
    await waitFor(() => { expect(ui.getByLabelText(quoteLabel).textContent).toBe('gamma') })

    await act(async () => { earlier.reject(new Error(reason)) })

    // The failure belonged to the fragment it happened on; the fragment on screen never attempted one.
    expect(ui.getByLabelText(quoteLabel).textContent).toBe('gamma')
    expect(ui.queryByRole('alert')).toBeNull()
    expect(ui.getByRole('button', { name: confirmLabel })).toBeTruthy()
  })
})
