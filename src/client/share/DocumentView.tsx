/**
 * The packaged document pane: the text the package carries, rendered as a document, with each quote's
 * location status.
 *
 * The text is shown as packaged — no normalization, no rewrite — so a recipient judges the source the
 * quote was taken from. A quote that no longer appears reports its unknown position while keeping its place
 * in the tree, and a packaged text that disagrees with the snapshot's recorded hash reports the drift.
 * @module src/client/share/DocumentView
 */
import { useMemo, type ReactNode } from 'react'
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { NS } from './locales.ts'
import type { DocumentQuote } from './share-view.ts'
import { markdownLabels } from './TranscriptView.tsx'

/** What the document pane renders. */
export interface DocumentViewProps {
  /** Source path of the packaged document. */
  readonly path: string
  /** The packaged text. */
  readonly text: string
  /** The document's quotes with their location status. */
  readonly quotes: readonly DocumentQuote[]
  /** Whether the packaged text disagrees with the snapshot's recorded hash. */
  readonly hashDrift: boolean
  readonly t: TranslateNS<typeof NS>
}

/**
 * Render one packaged document.
 * @param props - the path, the text, its quotes, the drift flag, and copy.
 * @returns the reading pane.
 */
export function DocumentView({ path, text, quotes, hashDrift, t }: DocumentViewProps): ReactNode {
  const labels = useMemo(() => markdownLabels(t), [t])
  return (
    <div className="bq-share-reading" data-reading="document" data-path={path}>
      {hashDrift ? <p className="bq-share-banner" role="status">{t('share.document.drift')}</p> : null}
      <MarkdownText text={text} labels={labels} />
      {quotes.length === 0 ? null : (
        <section className="bq-share-document-status">
          <span className="bq-share-message-role">{t('share.document.quotes')}</span>
          <ul>
            {quotes.map(quote => (
              <li key={quote.quote} data-location={quote.location.kind}>
                {quote.quote} — {quote.location.kind === 'located' ? t('share.document.located') : t('share.document.stale')}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
