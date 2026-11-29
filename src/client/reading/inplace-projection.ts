/**
 * The reading projection of a translated page, in source order.
 *
 * A drawn unit contributes its translation where its source range stood; an undrawn unit contributes its
 * original words and its mark. Keeping that order in the DOM makes `textContent`, selection offsets and
 * document anchors describe the same page the reader sees.
 * @module src/client/reading/inplace-projection
 */

/** One unit's source range and whether the layer draws its translation. */
export interface ProjectionUnit {
  readonly id: string
  readonly start: number
  readonly end: number
  readonly placed: boolean
}

/** One ordered piece of the page projection. */
export type ProjectionPart =
  | { readonly kind: 'source'; readonly text: string; readonly start: number }
  | { readonly kind: 'unit'; readonly id: string; readonly start: number; readonly end: number }

/**
 * Build the page's projection in source order.
 * @param text - the page's extracted text.
 * @param units - the page's units with their current placement; input order is normalized by source range.
 * @returns source slices and unit nodes interleaved where the units stand in the document.
 */
export function inplaceProjection(text: string, units: readonly ProjectionUnit[]): readonly ProjectionPart[] {
  const parts: ProjectionPart[] = []
  let cursor = 0
  const ordered = units
    .filter(unit => Number.isFinite(unit.start) && Number.isFinite(unit.end))
    .sort((left, right) => left.start - right.start || left.end - right.end)
  for (const unit of ordered) {
    const start = Math.min(Math.max(unit.start, cursor), text.length)
    const end = Math.min(Math.max(unit.end, start), text.length)
    if (start > cursor) parts.push({ kind: 'source', text: text.slice(cursor, start), start: cursor })
    if (unit.placed) {
      parts.push({ kind: 'unit', id: unit.id, start, end })
    } else {
      if (end > start) parts.push({ kind: 'source', text: text.slice(start, end), start })
      parts.push({ kind: 'unit', id: unit.id, start, end })
    }
    cursor = end
  }
  if (cursor < text.length) parts.push({ kind: 'source', text: text.slice(cursor), start: cursor })
  return parts
}
