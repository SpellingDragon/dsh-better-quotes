/**
 * Marginalia presentation: the margin rail beside the reading column, and the inline chip strip that
 * replaces it when the column is narrow.
 *
 * Both presentations render the same {@link import('./marginalia-model.ts').MarginaliaMarker} list and hand the
 * same marker to the same callback, so the degradation is a stylesheet decision (`@media` on the reading
 * column's width) rather than a second derivation. Props and copy only: the markers are measured and
 * derived by the apply world.
 * @module src/client/reading/Marginalia
 */
import type { ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { INTERACTION_NS } from '../locales.interaction.ts'
import type { MarginaliaMarker } from './marginalia-model.ts'

/** Props of the margin markers. */
export interface MarginaliaProps extends PropsLocale<typeof INTERACTION_NS> {
  /** Fragments of the document that have quote-fork children, in reading order. */
  readonly markers: readonly MarginaliaMarker[]
  /** The fragment the reader focused, whose discussion the right split shows. */
  readonly focusedQuote?: string | undefined
  /**
   * Focus one fragment.
   * @param marker - the marked fragment to focus.
   */
  readonly onFocus: (marker: MarginaliaMarker) => void
}

/**
 * Render the marginalia markers.
 * @param props - markers, the focused fragment, the focus callback, and copy.
 * @returns the rail and the inline chip strip; nothing when no fragment is marked.
 */
export function Marginalia({ markers, focusedQuote, onFocus, t }: MarginaliaProps): ReactNode {
  if (markers.length === 0) return null
  const label = (marker: MarginaliaMarker): string =>
    t('marginalia.focus', { count: marker.childCount, quote: marker.quote })
  return (
    <>
      <div className="bq-marginalia-rail" data-bq-marginalia-rail="" aria-label={t('marginalia.rail')}>
        {markers.map(marker => (
          <button
            key={`${marker.top}:${marker.offsetHint}:${marker.quote}`}
            type="button"
            className="bq-marginalia-marker"
            data-bq-marginalia-marker={marker.quote}
            style={{ top: `${marker.top}px` }}
            aria-label={label(marker)}
            aria-current={marker.quote === focusedQuote ? 'true' : undefined}
            title={label(marker)}
            onClick={() => { onFocus(marker) }}
          >
            <MarkerBody marker={marker} t={t} />
          </button>
        ))}
      </div>
      <div className="bq-marginalia-chips" data-bq-marginalia-chips="" aria-label={t('marginalia.rail')}>
        {markers.map(marker => (
          <button
            key={`${marker.top}:${marker.offsetHint}:${marker.quote}`}
            type="button"
            className="bq-marginalia-chip"
            data-bq-marginalia-chip={marker.quote}
            aria-label={label(marker)}
            aria-current={marker.quote === focusedQuote ? 'true' : undefined}
            onClick={() => { onFocus(marker) }}
          >
            <MarkerBody marker={marker} t={t} />
          </button>
        ))}
      </div>
    </>
  )
}

/** One marker's visible content: its child count and the state dots of its children. */
function MarkerBody({ marker, t }: {
  readonly marker: MarginaliaMarker
  readonly t: MarginaliaProps['t']
}): ReactNode {
  return (
    <>
      <span className="bq-marginalia-count" data-bq-marginalia-count="">{marker.childCount}</span>
      {marker.staleCount > 0 && (
        <span className="bq-marginalia-state" data-bq-marginalia-stale="" title={t('lineage.stale')} />
      )}
      {marker.tombstoneCount > 0 && (
        <span className="bq-marginalia-state" data-bq-marginalia-tombstone="" title={t('lineage.tombstone')} />
      )}
    </>
  )
}
