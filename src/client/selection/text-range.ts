/**
 * Character-offset ranges over a rendered projection.
 *
 * A rendered projection is a DOM subtree, not a string: markdown turns source punctuation into elements,
 * so the offset a selection was measured at has to be walked back onto text nodes before the browser can
 * paint or scroll it. Both helpers read positions only — layout comes from the browser, and a DOM without
 * layout yields no boxes rather than invented ones.
 * @module src/client/selection/text-range
 */
import type { ViewportRect } from '../panel/viewport-children.ts'

/**
 * Build a range over one character range of a rendered projection.
 * @param root - element whose text content is the projection.
 * @param start - inclusive character offset.
 * @param end - exclusive character offset.
 * @returns the range, or null when the projection is shorter than the offsets claim.
 */
export function textRange(root: Element, start: number, end: number): Range | null {
  const from = pointAt(root, start)
  const to = pointAt(root, end)
  if (from === undefined || to === undefined) return null
  const range = document.createRange()
  range.setStart(from.node, from.offset)
  range.setEnd(to.node, to.offset)
  return range
}

/**
 * Measure every rendered box of one fragment.
 *
 * A wrapped fragment occupies one box per line, which is what lets a caller decide whether any part of it
 * is in view. Boxes came from layout: a DOM with no layout reports none, and nothing is invented there.
 * @param root - element whose projection is searched.
 * @param exact - fragment text, verbatim.
 * @param offsetHint - recorded occurrence; used when it still matches, otherwise exact text is searched.
 * @returns the fragment's boxes; empty when it is not rendered or has no layout.
 */
export function textBoxes(root: Element, exact: string, offsetHint?: number): readonly ViewportRect[] {
  if (exact === '') return []
  const projected = root.textContent ?? ''
  const start = offsetHint !== undefined && projected.slice(offsetHint, offsetHint + exact.length) === exact
    ? offsetHint
    : projected.indexOf(exact)
  if (start < 0) return []
  const range = textRange(root, start, start + exact.length)
  if (range === null) return []
  const measured = [...range.getClientRects()].map(rectOf).filter(visible)
  if (measured.length > 0) return measured
  const fallback = rectOf(range.getBoundingClientRect())
  return visible(fallback) ? [fallback] : []
}

/** The text node and offset one character offset of a projection falls in. */
function pointAt(root: Element, offset: number): { readonly node: Node; readonly offset: number } | undefined {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let remaining = offset
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0
    if (remaining <= length) return { node, offset: remaining }
    remaining -= length
  }
  return undefined
}

/** One DOM rectangle as the axis-aligned box the row model reads. */
function rectOf(rect: DOMRect): ViewportRect {
  return { top: rect.top, left: rect.left, bottom: rect.bottom, right: rect.right }
}

/** Whether a measured box has area at all. */
function visible(rect: ViewportRect): boolean {
  return rect.bottom > rect.top || rect.right > rect.left
}
