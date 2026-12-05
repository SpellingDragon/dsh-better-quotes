// @vitest-environment jsdom
/**
 * The turn tail's attachment entry (leaf 2.27): one additive action per file attachment a completed Turn's
 * input carried, and no address invented for bytes that are addressed by content.
 *
 * The entry is driven through the real `registerInteraction`, so the assertions cover the production
 * contribution — the registered `conversation.chat.turnTail` entry, its inject face, and the reading
 * panel that face selects — rather than a hand-wired stand-in. What the Chat standard kit supplies is
 * stubbed here: the Chat snapshot the entry reads its Turn's `user` nodes from.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import type { AttachmentId, FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { ChatSnapshot, TurnTailOwnerProps, UserMessageNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import { registerInteraction } from '../src/client/interaction.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import {
  AttachmentEntry,
  type AttachmentEntryInjected,
  type AttachmentEntryProps,
} from '../src/client/reading/AttachmentEntry.tsx'
import { READING_PANEL_ID, type ReadingViewInjected } from '../src/client/reading/ReadingView.tsx'
import { createStubRuntime, pendingReadingRequest, translate, type StubRuntime } from './interaction-fixture.client.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    IconContextInjectionOutlineRegular: () => null,
  }
})

const runtimes: StubRuntime[] = []

afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  vi.restoreAllMocks()
  cleanup()
})

/** One stored file the Turn's input carried; `attachmentId` is an opaque storage id, not a path. */
function attachment(id: string, name: string, bytes: number): FileAttachmentRef {
  return { attachmentId: id as AttachmentId, name, bytes }
}

const PAPER = attachment('att-9f2c', 'paper.pdf', 2048)
const NOTES = attachment('att-71ab', 'notes.md', 64)

/** The Turn's opening user messages: one file, one image beside a second file. */
const MESSAGES = [
  { content: [{ type: 'text', text: 'please read' }, { type: 'file', attachment: PAPER }] },
  { content: [{ type: 'image', image: {} }, { type: 'file', attachment: NOTES }] },
] as unknown as UserMessageNode[]

/** The Turn the entry is rendered for. */
const TURN = { turn: 1, status: 'closed', steps: [], data: {} } as unknown as TurnTailOwnerProps['turn']

/**
 * Render the registered turn tail entry for one completed Turn.
 * @param runtime - the started registration.
 * @param messages - the Turn's opening user messages the Chat snapshot answers with.
 * @returns the rendered entry, the gesture the tail's own owner props carry, and the Chat read it made.
 */
function mount(runtime: StubRuntime, messages: readonly UserMessageNode[] = MESSAGES) {
  const openFile = vi.fn()
  const turnDataSource = vi.fn((_turn: number, _kind: string) => ({
    getSnapshot: () => messages,
    subscribe: () => () => undefined,
  }))
  const snapshot = { nodes: { turnDataSource } } as unknown as ChatSnapshot
  const registration = runtime.registration('conversation.chat.turnTail', 'better-quotes-attachment-entry')
  const component = registration?.component
  if (component === undefined) throw new Error('the registration contributed no turn tail entry')
  const props = {
    turn: TURN,
    seq: 12,
    openFile,
    // The renderer binds the Chat standard kit for a session-scoped entry; only the Chat target matters
    // to this entry.
    useChat: <S,>(select: (snapshot: ChatSnapshot) => S): S => select(snapshot),
    ...runtime.face<AttachmentEntryInjected>('conversation.chat.turnTail', 'better-quotes-attachment-entry'),
    t: translate,
  }
  const Entry = component as (props: AttachmentEntryProps) => ReturnType<typeof AttachmentEntry>
  const ui = render(<Entry {...(props as unknown as AttachmentEntryProps)} />)
  return { ui, openFile, turnDataSource }
}

function start(): StubRuntime {
  const runtime = createStubRuntime({})
  registerInteraction(runtime.ctx)
  runtimes.push(runtime)
  return runtime
}

describe('turn tail attachment entry', () => {
  it('offers a one click open in reading view for each file attachment in the turn tail', () => {
    const runtime = start()
    const { ui, turnDataSource } = mount(runtime)

    // Only the two files are offered: the Turn's image is not a document, and the text is not either.
    const buttons = [...ui.container.querySelectorAll<HTMLElement>('[data-bq-attachment]')]
    expect(buttons.map(button => button.dataset.bqAttachment)).toEqual(['paper.pdf', 'notes.md'])
    expect(buttons[0]?.textContent).toBe(interactionZh['reading.openAttachment'].replace('{name}', 'paper.pdf'))
    // The attachments came from the Turn's opening user messages, through the per-Turn data source.
    expect(turnDataSource).toHaveBeenCalledWith(1, 'user')

    if (buttons[0] === undefined) throw new Error('the entry rendered no attachment action')
    const pageReads = runtime.pageReads.length
    const byteReads = runtime.byteReads.length
    fireEvent.click(buttons[0])

    // The click reached the reading view through the registered inject face, and read nothing.
    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(runtime.pageReads).toHaveLength(pageReads)
    expect(runtime.byteReads).toHaveLength(byteReads)
  })

  it('does not fabricate a workspace path from a content addressed attachment id', () => {
    const runtime = start()
    const { ui, openFile } = mount(runtime)
    const buttons = [...ui.container.querySelectorAll<HTMLElement>('[data-bq-attachment]')]
    const pageReads = runtime.pageReads.length
    const byteReads = runtime.byteReads.length

    for (const button of buttons) fireEvent.click(button)
    // The inject face is also driven directly: this is the whole contract the deferred content source will
    // take over, so it has to hold on its own.
    runtime.face<AttachmentEntryInjected>('conversation.chat.turnTail', 'better-quotes-attachment-entry')
      .openAttachment(PAPER)

    // No path is derived from the identifier: the tail's own file opener is never handed one, no document
    // read names one, and no request addresses one (a read of a fabricated path would be the failure).
    expect(openFile).not.toHaveBeenCalled()
    expect(runtime.pageReads).toHaveLength(pageReads)
    expect(runtime.byteReads).toHaveLength(byteReads)
    expect(pendingReadingRequest(runtime)).toBeUndefined()
    expect(runtime.selections).toEqual([READING_PANEL_ID, READING_PANEL_ID, READING_PANEL_ID])
  })

  it('renders nothing for a turn whose input carried no file', () => {
    const runtime = start()
    const only = [{ content: [{ type: 'text', text: 'no attachment here' }] }] as unknown as UserMessageNode[]
    const { ui } = mount(runtime, only)

    expect(ui.container.querySelector('[data-bq-turn-attachments]')).toBeNull()
  })
})
