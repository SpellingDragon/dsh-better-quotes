/**
 * Fragment-quote popup: what a reader sees after selecting a fragment, and the two ways out of it.
 *
 * Pure props on purpose. The quote and the question are shared drafts owned outside the component, the
 * confirm and cancel gestures are callbacks, the corner it opens at is measured by the surface that owns
 * the projection, and the attempt's progress and failure arrive as props, so the popup holds no
 * subscription and never reaches for a service. A failed confirm keeps both drafts
 * on screen and reports the failure in an alert, because losing the reader's fragment on a transient
 * error would cost them the quote they selected.
 * @module src/client/selection/SelectionPopup
 */
import type { ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { INTERACTION_NS } from '../locales.interaction.ts'
import type { PopupPosition } from './popup-position.ts'

/** Props of the fragment-quote popup. */
export type SelectionPopupProps = PropsLocale<typeof INTERACTION_NS> & {
  /** Quoted fragment, verbatim from the rendered projection. */
  readonly quote: string
  /** Question drafted with the quote; empty quotes the fragment without a question. */
  readonly question: string
  /**
   * Language layer the quoted fragment belongs to, as its reader-facing name. A reading surface names the
   * layer it quotes from, so a quotation keeps its origin; a surface without layers omits it.
   */
  readonly layerLabel?: string | undefined
  /** Whether a quote-fork is being created right now. */
  readonly pending: boolean
  /** Why the last attempt failed; absent while nothing has failed. */
  readonly failure: string | undefined
  /**
   * Where the popup opens, in window coordinates; absent leaves it to the surface's own layout. A
   * document surface measures the fragment and passes the clamped corner so the popup sits beside it.
   */
  readonly position?: PopupPosition | undefined
  /**
   * Accept the drafted question.
   * @param question - the question text, possibly empty.
   */
  readonly onQuestion: (question: string) => void
  /** Create the quote-fork from the current fragment and question. */
  readonly onConfirm: () => void
  /** Drop the fragment without creating anything. */
  readonly onCancel: () => void
}

/**
 * Render the fragment-quote popup.
 * @param props - quoted fragment and the layer it came from, drafts, progress, failure, its corner, gestures,
 * and copy.
 * @returns the popup; confirming is unavailable while an attempt is in flight or nothing is quoted.
 */
export function SelectionPopup({
  quote, question, layerLabel, pending, failure, position, onQuestion, onConfirm, onCancel, t,
}: SelectionPopupProps): ReactNode {
  const canConfirm = !pending && quote.trim() !== ''
  return (
    <div
      className="bq-selection-popup"
      role="dialog"
      aria-label={t('selection.title')}
      style={position === undefined ? undefined : { top: position.top, left: position.left }}
    >
      {layerLabel !== undefined && (
        <span className="bq-selection-layer" data-bq-selection-layer="">{layerLabel}</span>
      )}
      <output className="bq-selection-quote" aria-label={t('selection.quote')}>{quote}</output>
      <label>
        <span className="bq-lineage-hint">{t('selection.questionLabel')}</span>
        <input
          className="bq-selection-input"
          type="text"
          value={question}
          placeholder={t('selection.questionPlaceholder')}
          disabled={pending}
          onChange={(event) => { onQuestion(event.target.value) }}
        />
      </label>
      {failure !== undefined && (
        <span className="bq-selection-failure" role="alert">{t('selection.failed', { reason: failure })}</span>
      )}
      <span className="bq-selection-actions">
        <button type="button" className="bq-reading-button" onClick={onCancel}>{t('selection.cancel')}</button>
        <button type="button" className="bq-reading-button" disabled={!canConfirm} onClick={onConfirm}>
          {pending ? t('selection.pending') : t('selection.confirm')}
        </button>
      </span>
    </div>
  )
}
