/** UserText rule recognizing a `<quote_fork_source>` envelope inside raw or blockquoted text. */
import type { UserTextRule } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { parseLineageMetadata, PREAMBLE } from '../lineage/metadata.ts'
import type { LineageMetadata } from '../lineage/types.ts'
import type { INTERACTION_NS } from './locales.interaction.ts'

declare module '@deepseek-ai/dsh-client-ui-conversation/client' {
  interface UserTextDataMap {
    betterQuoteForkSource: LineageMetadata
  }
}

/** Locale-bound translate of the surface that renders the parsed card. */
type Translate = PropsLocale<typeof INTERACTION_NS>['t']

/** Rule ID and keyed renderer key for the quote-fork source card. */
export const QUOTE_FORK_RULE_ID = 'betterQuoteForkSource'

const OPENING = '<quote_fork_source'
const CLOSING = '</quote_fork_source>'

/**
 * Build the rule recognizing the first lineage envelope at or after `from`.
 *
 * A composer quote wraps every line in `> `, so the blockquote is dequoted before parsing, exactly as
 * the bundle rule reads a quoted bundle. A child's first message is the card in place of the protocol
 * preamble and the duplicated fragment; a user-authored message keeps its own text around the card,
 * and the question written after the envelope stays ordinary text.
 * @param _t - locale-bound translate of the surface that renders the card; reserved for rule copy.
 * @returns the rule registered by the browser plugin.
 */
export function createQuoteForkSourceRule(_t: Translate): UserTextRule<typeof QUOTE_FORK_RULE_ID> {
  return {
    id: QUOTE_FORK_RULE_ID,
    order: -10,
    match(text, from) {
      for (let index = text.indexOf(OPENING, from); index >= 0; index = text.indexOf(OPENING, index + 1)) {
        const lineStart = text.lastIndexOf('\n', index - 1) + 1
        const quotedLine = /^ {0,3}> ?/u.test(text.slice(lineStart, index))
        if (quotedLine) {
          const block = quotedBlock(text, lineStart)
          if (block === undefined) continue
          const metadata = parseLineageMetadata(block.text)
          if (metadata === undefined) continue
          if (block.start < from) continue
          return { id: QUOTE_FORK_RULE_ID, start: block.start, end: block.end, data: metadata }
        }
        const close = text.indexOf(CLOSING, index)
        if (close < 0) continue
        const end = close + CLOSING.length
        const metadata = parseLineageMetadata(text.slice(index, end))
        if (metadata === undefined) continue
        if (index < from) continue
        // The child's first message is exactly the preamble, the fragment, and this envelope. Covering
        // the preamble and the fragment with the card hides the protocol copy from the reader; a message
        // with other text before the preamble keeps that text.
        const start = protocolStart(text, index, metadata.quote)
        return { id: QUOTE_FORK_RULE_ID, start: start >= from ? start : index, end, data: metadata }
      }
      return undefined
    },
  }
}

/** Start of the protocol preamble when it and the fragment are the only content before the envelope. */
function protocolStart(text: string, envelopeStart: number, quote: string): number {
  const preambleAt = text.lastIndexOf(PREAMBLE, envelopeStart)
  if (preambleAt < 0) return envelopeStart
  const between = text.slice(preambleAt + PREAMBLE.length, envelopeStart)
  return between.trim() === quote.trim() ? preambleAt : envelopeStart
}

/** The contiguous blockquoted lines starting at `start`, dequoted. */
function quotedBlock(text: string, start: number): { start: number; end: number; text: string } | undefined {
  let cursor = start
  let end = start
  let sawQuote = false
  while (cursor < text.length) {
    const next = text.indexOf('\n', cursor)
    const lineEnd = next === -1 ? text.length : next
    const line = text.slice(cursor, lineEnd)
    if (!/^ {0,3}>/u.test(line)) break
    sawQuote = true
    end = lineEnd
    if (next === -1) break
    cursor = next + 1
  }
  if (!sawQuote) return undefined
  return {
    start,
    end,
    text: text.slice(start, end).split('\n').map(line => line.replace(/^ {0,3}> ?/u, '')).join('\n'),
  }
}
