/**
 * The translated document body of one translation node: the document's paragraph units in document order,
 * as one column.
 *
 * Pure presentation. Unit metas arrive from the translation index and bodies from the unit files. A unit
 * whose body has not arrived renders its own paragraph in the source text the caller can resolve, so the
 * reader keeps the passage they were reading while its batch is out (D12); without source metadata the
 * same paragraph stays an empty placeholder. A document whose pages have a geometry — a PDF — draws its
 * translation in place over the page cards instead and never uses this column. Only `[data-bq-unit]`
 * paragraphs are measured as quotable units and every label travels as an attribute, so a fragment is
 * anchored inside translated text alone.
 * @module src/client/reading/TranslatedPages
 */
import type { ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { INTERACTION_NS } from '../locales.interaction.ts'
import type { TranslationUnitMeta } from '../../lineage/translation.ts'

/** One unit as the reader holds it: its plan entry and its translated body when loaded. */
export interface TranslatedUnit {
  readonly meta: TranslationUnitMeta
  readonly text: string | undefined
}

/** Props of the translated document body. */
export type TranslatedPagesProps = PropsLocale<typeof INTERACTION_NS> & {
  /** Units in document order, ready and waiting alike. */
  readonly units: readonly TranslatedUnit[]
  /**
   * Source text of one unit, which a waiting unit shows until its translation replaces it; a unit this
   * answers with nothing renders an empty placeholder carrying its accessibility name alone.
   */
  readonly sourceText?: ((unit: TranslationUnitMeta) => string | undefined) | undefined
}

/**
 * Render the translated document.
 * @param props - units, the source text a waiting unit shows, and copy.
 * @returns the paragraphs of the document in order, as one column.
 */
export function TranslatedPages({ units, sourceText, t }: TranslatedPagesProps): ReactNode {
  // Block ordinals name the units of the document; they follow document order, not how the reader's
  // paragraphs happen to be laid out.
  const ordinals = new Map<string, number>()
  let ordinal = 0
  for (const { meta } of units) ordinals.set(meta.id, (ordinal += 1))

  // The waiting mark opens a run of untranslated paragraphs; repeating it on every paragraph would
  // turn a long stretch of source text into chrome. The dim tone and left rule still mark the rest.
  let previousReady = true
  return (
    <div className="bq-translation-flow" data-bq-translation-flow="">
      {units.map((unit) => {
        // A body is what makes a unit quotable; an empty one falls back to the waiting paragraph so the
        // reader never sees a blank translated block.
        const ready = unit.meta.status === 'ready' && unit.text !== undefined
        const paragraph = ready
          ? translatedParagraph(unit)
          : pendingParagraph(unit.meta, sourceText?.(unit.meta), t, ordinals, previousReady)
        previousReady = ready
        return paragraph
      })}
    </div>
  )
}

/**
 * Render one translated unit.
 * @param unit - the unit: its plan entry and the body that landed.
 * @returns the paragraph a fragment of translated text is measured in.
 */
function translatedParagraph(unit: TranslatedUnit): ReactNode {
  return (
    <p
      key={unit.meta.id}
      className="bq-translation-paragraph"
      data-bq-unit={unit.meta.id}
      data-bq-kind={unit.meta.kind}
    >
      {unit.text}
    </p>
  )
}

/**
 * Render one unit whose translation has not arrived.
 *
 * The paragraph carries the source text, so it keeps the reader's place and the column's line rhythm;
 * the mark that says it is waiting is generated content from an attribute, never a text node, and the
 * paragraph has no `data-bq-unit`, so the selection observer reports no quotable fragment for it.
 * @param meta - plan entry of the waiting unit.
 * @param source - source text the caller resolved, when it has one.
 * @param t - copy.
 * @param ordinals - block ordinals of the document's units.
 * @param runsStart - whether this paragraph opens a run of waiting units.
 * @returns the paragraph.
 */
function pendingParagraph(
  meta: TranslationUnitMeta,
  source: string | undefined,
  t: PropsLocale<typeof INTERACTION_NS>['t'],
  ordinals: ReadonlyMap<string, number>,
  runsStart: boolean,
): ReactNode {
  const failed = meta.status === 'failed'
  // An empty slice names no passage either: the paragraph then carries its accessibility name alone.
  const text = source === undefined || source.trim() === '' ? undefined : source
  const named = t('translation.blockLabel', { index: ordinals.get(meta.id) ?? 0 })
  const note = failed ? t('translation.failedUnit') : t('translation.pendingUnit')
  return (
    <p
      key={meta.id}
      className="bq-translation-pending"
      role="note"
      // Visible source text is what the reader needs spoken; the name replaces it only when there is
      // no text to read.
      aria-label={text === undefined ? `${named} · ${note}` : undefined}
      data-bq-pending-units={meta.id}
      data-bq-status={failed ? 'failed' : 'pending'}
      {...(runsStart ? { 'data-bq-pending-mark': failed ? t('translation.failedMark') : t('translation.pendingMark') } : {})}
    >
      {text}
    </p>
  )
}
