/**
 * Source pin: the fragment a quote-fork child was created from, pinned above that child's discussion.
 *
 * The surface answers one question — "which paragraph is this about?" — so both frames that ask it use
 * this component: a full-screen child wears the compact pin in its session header, and an embedded
 * discussion wears the banner above its transcript (the embedded conversation factory carries no session
 * header). A session with no creation edge renders nothing: an ordinary session has no source to pin,
 * and inventing one would state a lineage the bridge does not record.
 *
 * Pure props: the read model arrives through the inject face, the three gestures are callbacks, and the
 * copy comes from the interaction dictionary.
 * @module src/client/selection/SourcePin
 */
import type { ReactNode } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { documentName } from '../document-title.ts'
import type { LineageBridgeState } from '../lineage-bridge.ts'
import { INTERACTION_NS } from '../locales.interaction.ts'
import type { SourcePinSource } from './source-pin-model.ts'

/** Which chrome carries the pin: a session header row, or the top of an embedded discussion. */
export type SourcePinVariant = 'compact' | 'banner'

/** Business face the source pin is registered with. */
export interface SourcePinInjected {
  /**
   * Read the source pin of one session.
   * @param sessionId - session to read the quote-fork creation edge for.
   * @returns the pin, or undefined when the session was not created by a quote-fork.
   */
  sourcePin(sessionId: string): SourcePinSource | undefined
  /**
   * Return to the document at the root of the session's lineage tree.
   * @param documentPath - document to open in the reading view.
   */
  openDocument(documentPath: string): void
  /**
   * Show the fragment in its own source, reusing the locate path of that source.
   * @param sessionId - the quote-fork child whose fragment is located.
   */
  locateSource(sessionId: string): void
  /**
   * Open the session that quoted the fragment.
   * @param sessionId - the quoting session.
   */
  openSession(sessionId: string): void
}

/** Props of one pin, in whichever chrome carries it. */
export type SourcePinProps = SourcePinInjected & PropsLocale<typeof INTERACTION_NS> & {
  /** Which chrome carries the pin. */
  readonly variant: SourcePinVariant
  /** Session the pin describes. */
  readonly sessionId: string
}

/**
 * Props of the full-screen contribution: the session header's action list seats the pin, and the session
 * standard kit names the session it describes.
 *
 * The header's single-occupant cells are already taken — `conversation.session.header.lineage` is the
 * subagent breadcrumb's, and a second registration in one cell fails the load of the whole plugin. An
 * entry in the header's ordered action list joins that breadcrumb instead of replacing it.
 */
export interface SourcePinHeaderInjected extends SourcePinInjected {
  hooks: {
    /** Current bridge snapshot; the renderer binds it as `useLineage` so a later edge reveals the pin. */
    readonly lineage: HostObservable<LineageBridgeState>
  }
}

export type SourcePinHeaderProps =
  & PropsRuntime<'conversation.session.header.actions'>
  & InjectFace<SourcePinHeaderInjected>
  & PropsLocale<typeof INTERACTION_NS>

/**
 * Render the source pin of one session.
 * @param props - variant, session, the pin read model, the gestures, and copy.
 * @returns the pinned fragment and its document origin; nothing for a session with no creation edge.
 */
export function SourcePin({
  variant, sessionId, sourcePin, openDocument, locateSource, openSession, t,
}: SourcePinProps): ReactNode {
  const source = sourcePin(sessionId)
  if (source === undefined) return null
  const parentSessionId = source.parentSessionId
  // The compact header keeps the fragment as a one-line title beside its document, so the fork's subject
  // survives without the multi-line block that used to raise the header. The banner has no transcript of
  // its own, so it keeps the full quote.
  const compact = variant === 'compact'
  return (
    <span className={`bq-sourcepin bq-sourcepin-${variant}`} data-source-pin={variant}>
      <span className="bq-sourcepin-head">
        {!compact && <span className="bq-lineage-hint">{t('quoteFork.title')}</span>}
        {compact && <span className="bq-sourcepin-excerpt" title={source.quote}>{compactQuote(source.quote)}</span>}
        {compact && <span className="bq-lineage-hint bq-sourcepin-source-hint">{t('quoteFork.source')}</span>}
        <button
          type="button"
          className="bq-sourcepin-link"
          title={source.documentPath}
          onClick={() => { openDocument(source.documentPath) }}
        >
          {compact
            ? documentName(source.documentPath)
            : t('quoteFork.sourceDocument', { path: source.documentPath })}
        </button>
        {!source.stale && (
          <button
            type="button"
            className="bq-reading-button"
            onClick={() => { locateSource(sessionId) }}
          >
            {t('lineage.locate')}
          </button>
        )}
        {parentSessionId !== undefined && (
          <button
            type="button"
            className="bq-reading-button"
            onClick={() => { openSession(parentSessionId) }}
          >
            {t('lineage.back')}
          </button>
        )}
        {source.stale && <span className="bq-lineage-hint">{t('lineage.stale')}</span>}
      </span>
      {!compact && <span className="bq-sourcepin-quote">{source.quote}</span>}
    </span>
  )
}

/** The one-line fragment title a compact pin shows; the full quote stays in the first message card. */
function compactQuote(quote: string): string {
  const compact = quote.replace(/\s+/g, ' ').trim()
  return compact.length <= 40 ? compact : `${compact.slice(0, 39)}…`
}

/**
 * Render the compact pin as the session header's action contribution.
 *
 * The session standard kit's `sessionId` is the session this header stands for, which is the session to
 * read a creation edge for; a subagent crumb and the scope's current session can differ.
 * @param props - the header's session, the pin read model, the gestures, and copy.
 * @returns the compact pin for that session, or nothing when it is not a quote-fork child.
 */
export function SourcePinHeader(props: SourcePinHeaderProps): ReactNode {
  props.useLineage(value => value)
  return (
    <SourcePin
      variant="compact"
      sessionId={String(props.sessionId)}
      sourcePin={props.sourcePin}
      openDocument={props.openDocument}
      locateSource={props.locateSource}
      openSession={props.openSession}
      t={props.t}
    />
  )
}
