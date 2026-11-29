/**
 * Reading-position measurements over the translated column.
 *
 * A translated text document has no page geometry and its units live in the column's own DOM, so the
 * passage anchoring a scroll is measured here. Both functions read layout only; they keep no state and
 * are inert when the column is absent. A page document draws its translation in place on its own cards
 * and measures its position with the page reader instead.
 * @module src/client/reading/translation-scroll
 */

/** The unit identity an element carries: its own, or the first id of a pending paragraph. */
function unitIdOf(element: Element): string | undefined {
  const ready = element.getAttribute('data-bq-unit')
  if (ready !== null && ready !== '') return ready
  const pending = element.getAttribute('data-bq-pending-units')
  return pending === null || pending === '' ? undefined : pending.split(',')[0]
}

/** Unit elements of one column, in document order. */
function unitsOf(container: HTMLElement): readonly Element[] {
  const flow = container.querySelector('[data-bq-translation-flow]')
  return flow === null ? [] : [...flow.querySelectorAll('[data-bq-unit], [data-bq-pending-units]')]
}

/**
 * The unit painted at one vertical point of the container, when the platform can hit-test.
 * @param container - the scrolling document body.
 * @param y - viewport y to inspect.
 * @returns the unit element under the point, or undefined when hit-testing is unavailable or misses.
 */
function unitAt(container: HTMLElement, y: number): Element | undefined {
  if (typeof document.elementFromPoint !== 'function') return undefined
  try {
    const box = container.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + Math.min(24, box.width / 2), y)
    return hit?.closest('[data-bq-unit], [data-bq-pending-units]') ?? undefined
  } catch {
    // A non-browser DOM (tests) has no hit-testing implementation; the measured scan below serves it.
    return undefined
  }
}

/** One unit and its offset from the container's top edge. */
export interface TranslationScrollAnchor {
  readonly unitId: string
  readonly top: number
}

/**
 * Record the first unit the reader's viewport intersects.
 * @param container - the scrolling document body.
 * @returns the anchor, or undefined when no unit is in view.
 */
export function translationScrollAnchor(container: HTMLElement): TranslationScrollAnchor | undefined {
  const box = container.getBoundingClientRect()
  const hit = unitAt(container, box.top + 8)
  if (hit !== undefined) {
    const unitId = unitIdOf(hit)
    if (unitId !== undefined) return { unitId, top: hit.getBoundingClientRect().top - box.top }
  }
  for (const unit of unitsOf(container)) {
    const rect = unit.getBoundingClientRect()
    if (rect.bottom <= box.top) continue
    const unitId = unitIdOf(unit)
    if (unitId === undefined) continue
    return { unitId, top: rect.top - box.top }
  }
  return undefined
}

/**
 * Put a recorded reading position at the top of the column.
 *
 * Opening a translation, or coming back to one, starts at the paragraph the other language layer
 * recorded. A position naming no unit in this column moves nothing, so a stale or absent location
 * leaves the column where it is instead of guessing a place.
 * @param container - the scrolling document body.
 * @param location - paragraph to reveal.
 * @returns whether the location named a place in this column; false leaves the column where it is.
 */
export function scrollTranslationToLocation(
  container: HTMLElement,
  location: { readonly unitId?: string | undefined } | undefined,
): boolean {
  const unitId = location?.unitId
  if (unitId === undefined || unitId === '') return false
  const unit = container.querySelector(`[data-bq-unit="${unitId}"], [data-bq-pending-units="${unitId}"]`)
  if (unit === null) return false
  const box = container.getBoundingClientRect()
  container.scrollTop += unit.getBoundingClientRect().top - box.top
  return true
}

/**
 * Put an anchored unit back where the reader saw it after the column re-rendered.
 *
 * A pending paragraph becomes translated, a batch above the viewport lands, and the column's height
 * changes; the browser's own scroll anchoring cannot know which unit the reader was tracking. The
 * recorded unit is looked up again by identity and the scroll offset moves by the layout delta.
 * @param container - the scrolling document body.
 * @param anchor - the unit and offset recorded before the change.
 */
export function restoreTranslationScrollAnchor(
  container: HTMLElement,
  anchor: TranslationScrollAnchor,
): void {
  const selector = `[data-bq-unit="${anchor.unitId}"], [data-bq-pending-units="${anchor.unitId}"]`
  const unit = container.querySelector(selector)
  if (unit === null) return
  const box = container.getBoundingClientRect()
  const top = unit.getBoundingClientRect().top - box.top
  container.scrollTop += top - anchor.top
}
