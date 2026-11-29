/**
 * Fragment quote-fork selection inside the current session transcript.
 *
 * The contribution lives in the composer's session-scoped overlay list but portals the popup to the
 * document body: the docked composer clips its own overflow, and the marker the popup is portaled under
 * is what the stylesheet positions it over the input with.
 *
 * Only a selection that starts inside a rendered message is read. A selection outside the transcript —
 * what clicking into the question input leaves behind — is the reader reading or typing, so it leaves
 * this occurrence's fragment, question, and reported failure untouched. A selection inside a message
 * that does not measure as one fragment of it ends the draft, the same way cancel does. The fragment and
 * its question live as long as the popup does, and changing sessions replaces the occurrence, dropping
 * both.
 *
 * The draft is also what an attempt is bound to: a fork settles on the fragment it was confirmed for, so
 * a reader who selects another fragment while it is in flight neither loses that fragment to its success
 * nor reads its failure.
 * @module src/client/selection/SessionSelection
 */
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionAnchor } from '../../lineage/types.ts'
import { INTERACTION_NS } from '../locales.interaction.ts'
import { measureSessionSelection, type SessionFragmentQuote } from './session-selection.ts'
import { SelectionPopup } from './SelectionPopup.tsx'

/** Attribute the Chat renderer puts on every rendered message row; `measureSessionSelection` reads the same one. */
const MESSAGE_ROW = 'data-chat-node-key'

/** The events after which the selection may have moved. */
const SELECTION_EVENTS = ['selectionchange', 'pointerup', 'keyup'] as const

/** One session fragment submitted for a nested quote-fork. */
export interface SessionQuoteForkRequest {
  /** Parent session containing the selected message. */
  readonly sessionId: string
  /** Durable message locator and text offsets. */
  readonly anchor: SessionAnchor
  /** Selected fragment, verbatim. */
  readonly quote: string
  /** Optional question drafted with the fragment. */
  readonly question: string
}

/** Business face of the transcript selection contribution. */
export interface SessionSelectionInjected {
  /**
   * Create a child whose parent is the selected fragment's session.
   * @param request - parent session, session anchor, quote, and optional question.
   * @returns completion; a failure rejects and leaves the draft visible.
   */
  confirmSessionFork(request: SessionQuoteForkRequest): Promise<void>
}

/** Props supplied by the session-scoped composer overlay or the reading split's translation seat. */
export type SessionSelectionProps =
  & {
    /** Session whose rendered messages the selection is read in. */
    readonly sessionId: SessionId
    /** Chat snapshot of that session. */
    readonly useConversation: PropsRuntime<'conversation.input.overlay'>['useConversation']
  }
  & InjectFace<SessionSelectionInjected>
  & PropsLocale<typeof INTERACTION_NS>

/**
 * The draft one occurrence of the popup holds.
 *
 * The fragment's own identity is the draft's: a settlement may only consume or report on the fragment
 * its attempt was confirmed for, and a fragment measured again by the pointer or key release keeps the
 * object it already has, so that attempt still lands on it.
 */
interface SessionDraft {
  /** The measured fragment this occurrence is about, and the token a settlement is bound to. */
  readonly fragment: SessionFragmentQuote
  /** Question drafted with the fragment. */
  question: string
  /** Why the attempt on this occurrence failed; absent while none has. */
  failure: string | undefined
}

/**
 * Observe selections inside rendered messages and offer the shared fragment popup for them.
 * @param props - current session, Chat snapshot hook, confirm callback, and copy.
 * @returns a portaled popup for a fragment, or nothing while no message fragment is selected.
 */
export function SessionSelection(props: SessionSelectionProps): ReactNode {
  const [draft, setDraft] = useState<SessionDraft | undefined>(undefined)
  const [pending, setPending] = useState(false)
  const chat = props.useConversation(snapshot => snapshot.views.get('chat'))

  /** Drop the draft: no child is created, and the next fragment starts from an empty question. */
  const discard = (): void => {
    setDraft(undefined)
  }

  useEffect(() => {
    const report = (): void => {
      const selection = document.getSelection()
      if (messageRowOf(selection) === null) return
      const measured = measureSessionSelection(chat, selection)
      if (measured === null) {
        discard()
        return
      }
      // The alert describes the attempt on the fragment that was on screen; another fragment has no
      // attempt of its own yet.
      setDraft(current => current !== undefined && sameFragment(current.fragment, measured)
        ? { ...current, failure: undefined }
        : { fragment: measured, question: current?.question ?? '', failure: undefined })
    }
    for (const event of SELECTION_EVENTS) document.addEventListener(event, report)
    return () => {
      for (const event of SELECTION_EVENTS) document.removeEventListener(event, report)
    }
  }, [chat])

  if (draft === undefined) return null

  const confirm = (): void => {
    if (pending) return
    const attempt = draft.fragment
    setPending(true)
    setDraft(current => current === undefined ? current : { ...current, failure: undefined })
    void props.confirmSessionFork({
      sessionId: String(props.sessionId),
      anchor: attempt.anchor,
      quote: attempt.text,
      question: draft.question,
    }).then(
      () => {
        setPending(false)
        // The fork consumed the occurrence it was confirmed for. A fragment selected while it was in
        // flight is not its to drop.
        setDraft(current => current?.fragment === attempt ? undefined : current)
      },
      (cause: unknown) => {
        setPending(false)
        const failure = cause instanceof Error ? cause.message : String(cause)
        // The failure is that occurrence's, reported where it happened.
        setDraft(current => current?.fragment === attempt ? { ...current, failure } : current)
      },
    )
  }

  return createPortal(
    <div className="bq-session-selection" data-bq-session-selection="">
      <SelectionPopup
        quote={draft.fragment.text}
        question={draft.question}
        pending={pending}
        failure={draft.failure}
        onQuestion={(question) => {
          setDraft(current => current === undefined ? current : { ...current, question })
        }}
        onConfirm={confirm}
        onCancel={discard}
        t={props.t}
      />
    </div>,
    document.body,
  )
}

/**
 * Whether two measurements are the same draft.
 *
 * A pointer or key release re-measures the selection that has not moved, so an occurrence keeps its
 * identity while it names the same message and the same fragment of that message.
 * @param current - fragment the draft on screen belongs to.
 * @param measured - fragment just measured from the document selection.
 * @returns whether the draft already holds this fragment.
 */
function sameFragment(current: SessionFragmentQuote, measured: SessionFragmentQuote): boolean {
  return current.text === measured.text
    && current.anchor.messageId === measured.anchor.messageId
    && current.anchor.seq === measured.anchor.seq
    && current.anchor.offsetHint === measured.anchor.offsetHint
}

/**
 * The rendered message row a selection starts in.
 * @param selection - current document selection, or null when the document has none.
 * @returns the row the selection starts inside, or null when it starts outside every rendered message.
 */
function messageRowOf(selection: Selection | null): Element | null {
  if (selection === null || selection.rangeCount === 0) return null
  const node = selection.getRangeAt(0).startContainer
  const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement
  return element?.closest(`[${MESSAGE_ROW}]`) ?? null
}
