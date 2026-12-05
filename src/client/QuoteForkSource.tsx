/**
 * Transcript card for a quote-fork's source: the quoted fragment and a link back to where it came from.
 *
 * Registered as its own keyed renderer beside the bundle card, so a message carrying only ordinary text
 * renders exactly as before and a message carrying both kinds of envelope gets both cards. The source
 * link opens the source itself: a document goes back to the reading view, a session to that session.
 * @module src/client/QuoteForkSource
 */
import type { ReactNode } from 'react'
import type { UserTextNodeProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { INTERACTION_NS } from './locales.interaction.ts'
import { documentName } from './document-title.ts'
import { QUOTE_FORK_RULE_ID } from './quote-fork-rule.ts'

/** Business face the quote-fork source card is registered with. */
export interface QuoteForkSourceInjected {
  /**
   * Open the reading view at one document.
   * @param documentPath - path the fragment was quoted from.
   */
  openDocument(documentPath: string): void
  /**
   * Open one session.
   * @param sessionId - session the fragment was quoted from.
   */
  openSession(sessionId: string): void
}

/** Composed props for the quote-fork source rule's keyed user-text renderer. */
export type QuoteForkSourceProps =
  UserTextNodeProps<typeof QUOTE_FORK_RULE_ID>
  & QuoteForkSourceInjected
  & PropsLocale<typeof INTERACTION_NS>

/**
 * Render the quote-fork source card.
 * @param props - parsed lineage metadata, the source gestures, and copy.
 * @returns the card; the quoted fragment plus a link naming its source.
 */
export function QuoteForkSource({ node, openDocument, openSession, t }: QuoteForkSourceProps): ReactNode {
  const metadata = node.data
  const source = metadata.source
  const label = source.kind === 'document'
    ? t('quoteFork.sourceDocument', { path: documentName(source.documentPath) })
    : source.kind === 'web'
      ? t('quoteFork.sourceWeb', { url: documentName(source.url) })
      : t('quoteFork.sourceSession', { session: source.sessionId })
  const open = (): void => {
    if (source.kind === 'document') openDocument(source.documentPath)
    else if (source.kind === 'web') openDocument(source.url)
    else openSession(source.sessionId)
  }
  return (
    <span className="bq-quotefork" data-quote-fork-source="">
      <span className="bq-quotefork-head">
        <span>{t('quoteFork.title')}</span>
        <button
          type="button"
          className="bq-quotefork-link"
          title={source.kind === 'document' ? source.documentPath : source.kind === 'web' ? source.url : source.sessionId}
          onClick={open}
        >
          {label}
        </button>
      </span>
      <span className="bq-quotefork-quote">{metadata.quote}</span>
    </span>
  )
}
