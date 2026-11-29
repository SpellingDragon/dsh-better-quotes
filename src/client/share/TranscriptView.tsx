/**
 * The read-only transcript pane: one packaged session log rendered as messages, quote cards, packaged media,
 * and the non-message events that were not messages.
 *
 * Nothing here writes: there is no composer, no send action, and no way to continue the session. The
 * provenance line states the source machine's own fields verbatim and claims no identity on this machine.
 * @module src/client/share/TranscriptView
 */
import { useMemo, useState, type ReactNode } from 'react'
import { MarkdownText, type MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { NS } from './locales.ts'
import type { TranscriptBlock, TranscriptView as Transcript } from './transcript.ts'

/** What the transcript pane renders. */
export interface TranscriptViewProps {
  /** The projected transcript. */
  readonly view: Transcript
  /** Package path to `data:` URL of the packaged bytes, so media renders without a remote request. */
  readonly media: ReadonlyMap<string, string>
  readonly t: TranslateNS<typeof NS>
}

/**
 * Render one packaged transcript.
 * @param props - the transcript, its packaged media, and copy.
 * @returns the reading pane.
 */
export function TranscriptView({ view, media, t }: TranscriptViewProps): ReactNode {
  const { provenance } = view
  const labels = useMemo<MarkdownLabels>(() => markdownLabels(t), [t])
  // The raw log repeats every line the projection above already shows, so it mounts when the reader asks
  // for it rather than sitting hidden in the pane.
  const [raw, setRaw] = useState(false)
  return (
    <div className="bq-share-reading" data-reading="transcript">
      <p className="bq-share-document-status">
        {t('share.transcript.provenance', { sessionId: provenance.sessionId })}
        {provenance.cwd === undefined ? null : ` · ${provenance.cwd}`}
        {provenance.agentPreset === undefined ? null : ` · ${provenance.agentPreset}`}
      </p>
      {view.messages.map((message, index) => (
        <article key={`${String(message.seq)}-${String(index)}`} className="bq-share-message" data-role={message.role}>
          <span className="bq-share-message-role">{message.role}</span>
          {message.blocks.map((block, blockIndex) => (
            <Block key={`${String(blockIndex)}-${block.kind}`} block={block} media={media} t={t} labels={labels} />
          ))}
        </article>
      ))}
      {view.events.length === 0 ? null : (
        <details className="bq-share-events">
          <summary>{t('share.transcript.events', { count: view.events.length })}</summary>
          {view.events.map((event, index) => (
            <p key={`${event.type}-${String(index)}`} className="bq-share-event-row" data-event={event.type}>
              {event.type}: {event.json}
            </p>
          ))}
        </details>
      )}
      <details className="bq-share-events" onToggle={(event) => { setRaw(event.currentTarget.open) }}>
        <summary>{t('share.transcript.raw')}</summary>
        {raw ? <pre className="bq-share-event-row">{view.raw}</pre> : null}
      </details>
    </div>
  )
}

/**
 * Render one content block.
 * @param props - the block, the packaged media, and copy.
 * @returns the block.
 */
function Block({ block, media, t, labels }: {
  readonly block: TranscriptBlock
  readonly media: ReadonlyMap<string, string>
  readonly t: TranslateNS<typeof NS>
  readonly labels: MarkdownLabels
}): ReactNode {
  if (block.kind === 'text') {
    return block.text.trim() === '' ? null : <MarkdownText text={block.text} labels={labels} />
  }
  if (block.kind === 'quote') {
    return (
      <blockquote className="bq-share-quote" data-block="quote">
        <span className="bq-share-message-role">{t('share.transcript.quote')}</span>
        <p>{block.quote}</p>
      </blockquote>
    )
  }
  if (block.kind === 'image') {
    const url = media.get(block.path)
    return url === undefined
      ? <p className="bq-share-document-status" data-missing={block.path}>{block.path}</p>
      : <img className="bq-share-media" alt={block.path} src={url} />
  }
  const url = media.get(block.path)
  return url === undefined
    ? <p className="bq-share-document-status" data-missing={block.path}>{block.name}</p>
    : <a className="bq-share-document-status" href={url} download={block.name} data-file={block.path}>{block.name}</a>
}

/**
 * The markdown chrome copy this pane renders with.
 * @param t - bound translate for this namespace.
 * @returns the labels MarkdownText needs.
 */
export function markdownLabels(t: TranslateNS<typeof NS>): MarkdownLabels {
  return {
    code: { copyLabel: t('share.markdown.copy'), copiedLabel: t('share.markdown.copied') },
    footnotes: t('share.markdown.footnotes'),
  }
}
