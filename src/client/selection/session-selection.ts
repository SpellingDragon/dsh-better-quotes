/**
 * Fragment selection inside a rendered session transcript.
 *
 * A session anchor locates its fragment by durable message identity, so a selection only qualifies when
 * it lies inside exactly one rendered message: a range crossing two messages has no single message to
 * anchor to. Within that message the reader's own range decides which occurrence of a repeated fragment
 * was selected; that position is then read against the message's model-facing text — the text a session
 * anchor searches. While the row renders the message verbatim the mapping is arithmetic, so a row that
 * adds chrome around it still anchors the fragment inside it. A row that renders the message through
 * something else (markdown, several blocks) maps no positions, and the fragment then qualifies only when
 * the message contains it exactly once. Nothing here guesses a message identity or an occurrence: a
 * fragment the message does not literally place fails closed, and the reader simply gets no popup.
 * @module src/client/selection/session-selection
 */
import type { ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'
import { captureSessionAnchor, type SessionAnchorMessage } from '../../lineage/anchor.ts'
import type { SessionAnchor } from '../../lineage/types.ts'
import { collectCandidates, type QuoteCandidate } from '../candidates.ts'
import { findMessageElement } from '../locate.ts'
import { selectionInsideRoot, type ReadableSelection } from './range-text.ts'

/** Attribute the Chat renderer puts on every rendered message row; `locate.ts` reads the same one. */
const NODE_KEY_ATTRIBUTE = 'data-chat-node-key'

/** A fragment selected inside one rendered message, ready to become a session anchor. */
export interface SessionFragmentQuote {
  /** Anchor over the message text, produced by 01-data `captureSessionAnchor`. */
  readonly anchor: SessionAnchor
  /** Quoted text, verbatim from the selection. */
  readonly text: string
}

/**
 * Measure the current selection as a fragment of one rendered message.
 * @param chat - current Chat snapshot, or undefined when that view is inactive.
 * @param selection - current DOM selection, or null when the document has none.
 * @returns the session anchor and its text, or null when the selection is not one fragment of one message.
 */
export function measureSessionSelection(
  chat: ChatSnapshot | undefined,
  selection: ReadableSelection | null | undefined,
): SessionFragmentQuote | null {
  if (chat === undefined || selection === null || selection === undefined) return null
  if (selection.rangeCount !== 1) return null
  const range = selection.getRangeAt(0)
  if (range.collapsed) return null
  const key = messageKeyOf(range.startContainer)
  if (key === undefined) return null
  const row = findMessageElement(key)
  if (row === null || !selectionInsideRoot(row, selection)) return null
  const candidate = collectCandidates(chat).find(candidate => candidate.key === key)
  if (candidate === undefined) return null
  const message = anchorMessage(candidate)
  if (message === undefined) return null
  const projection = row.textContent ?? ''
  const start = projectionOffset(row, range.startContainer, range.startOffset)
  const end = projectionOffset(row, range.endContainer, range.endOffset)
  if (end <= start) return null
  const text = projection.slice(start, end)
  if (text.trim() === '') return null
  const offset = messageOffsetOf(projection, message.text, start, end, text)
  if (offset === undefined) return null
  return { anchor: captureSessionAnchor(message, offset, offset + text.length), text }
}

/**
 * The selected fragment's character offset in the message's model-facing text.
 *
 * The range sits in the row's rendered projection; an anchor indexes the message text the same fragment
 * is searched in later. One offset survives that difference and it comes from the reader's own range:
 * wherever the row carries the whole message verbatim, a selection inside that run maps by subtraction,
 * so a repeated fragment anchors at the occurrence the reader selected and a selection in the row's
 * chrome falls outside the run and yields nothing. Anything else is a row that renders the message
 * through markdown or several blocks (a quote-fork card hides its envelope): the projection then indexes
 * no message positions, so the selection's occurrence ordinal in the projection selects the same ordinal
 * among the message's occurrences. That keeps a repeated fragment on the occurrence the reader drew and
 * still anchors a quote-fork's readable quote, whose envelope repeats the text in the source.
 * @param projection - rendered text of the message row.
 * @param messageText - model-facing text of the message the row renders.
 * @param start - inclusive offset of the selection in `projection`.
 * @param end - exclusive offset of the selection in `projection`.
 * @param text - the selected text, verbatim from `projection`.
 * @returns the fragment offset in `messageText`, or undefined when the message does not contain it.
 */
function messageOffsetOf(
  projection: string,
  messageText: string,
  start: number,
  end: number,
  text: string,
): number | undefined {
  const verbatim = occurrenceOffsets(projection, messageText)
  const [base] = verbatim
  if (base !== undefined && verbatim.length === 1) {
    return start >= base && end <= base + messageText.length ? start - base : undefined
  }
  const matches = occurrenceOffsets(messageText, text)
  if (matches.length === 0) return undefined
  const ordinal = occurrenceOffsets(projection, text).indexOf(start)
  return matches[Math.min(ordinal === -1 ? 0 : ordinal, matches.length - 1)]
}

/** The anchor's message view of one candidate: durable identity plus the text it searches. */
function anchorMessage(candidate: QuoteCandidate): SessionAnchorMessage | undefined {
  if (candidate.messageId === undefined) return undefined
  return { messageId: candidate.messageId, seq: candidate.seq, text: candidate.text }
}

/** The nearest rendered message row's key, or undefined when the node sits outside every row. */
function messageKeyOf(node: Node): string | undefined {
  const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement
  const row = element?.closest(`[${NODE_KEY_ATTRIBUTE}]`)
  return row instanceof HTMLElement ? row.dataset.chatNodeKey : undefined
}

/** Character count of the row's rendered projection from its start to one boundary point. */
function projectionOffset(row: Element, container: Node, offset: number): number {
  const measure = document.createRange()
  measure.selectNodeContents(row)
  measure.setEnd(container, offset)
  return measure.toString().length
}

/** Every offset `text` starts at in `haystack`, left to right. */
function occurrenceOffsets(haystack: string, text: string): number[] {
  if (text === '') return []
  const found: number[] = []
  for (let index = haystack.indexOf(text); index !== -1; index = haystack.indexOf(text, index + 1)) {
    found.push(index)
  }
  return found
}
