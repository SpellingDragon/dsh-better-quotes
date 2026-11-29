/**
 * Measure a fragment selection against the rendered projection of one root.
 *
 * Offsets index `root.textContent`, the rendered projection a document anchor is captured over;
 * markdown source offsets do not exist in that projection (D7). Nothing here reads layout: lengths
 * come from range text, so the same offsets hold in a browser and in a DOM without layout.
 * @module src/client/selection/range-text
 */

/** The part of a DOM `Selection` a measurement reads. */
export interface ReadableSelection {
  readonly rangeCount: number
  /**
   * Read one selected range.
   * @param index - range position, always 0 for a measurement.
   * @returns the selected range.
   */
  getRangeAt(index: number): Range
}

/** One fragment measured against the rendered projection of its root. */
export interface FragmentRange {
  /** Projected text between `start` and `end`, verbatim. */
  readonly text: string
  /** Inclusive character offset in the root's rendered projection. */
  readonly start: number
  /** Exclusive character offset in the root's rendered projection. */
  readonly end: number
}

/**
 * Whether the selection has a range lying inside the observed root.
 *
 * Separates "the user selected something here" from "the user selected somewhere else": an observer
 * reports a selection that no longer forms a fragment inside the root, and stays silent about a
 * selection made outside it.
 * @param root - root whose rendered projection is measured.
 * @param selection - current DOM selection, or null when the document has none.
 * @returns whether the selection has a range whose two ends lie inside `root`.
 */
export function selectionInsideRoot(
  root: Element,
  selection: ReadableSelection | null | undefined,
): boolean {
  if (selection === null || selection === undefined || selection.rangeCount === 0) return false
  const range = selection.getRangeAt(0)
  return root.contains(range.startContainer) && root.contains(range.endContainer)
}

/**
 * Measure the current selection as one fragment.
 *
 * Exactly one range qualifies: several ranges are several fragments, and a quote-fork carries one
 * fragment quote. A range crossing the root has no offsets in this projection, so it yields null
 * rather than a clipped fragment. A collapsed or whitespace-only selection is no fragment either.
 * @param root - root whose rendered projection is measured.
 * @param selection - current DOM selection, or null when the document has none.
 * @returns the measured fragment, or null when the selection is not one fragment inside `root`.
 */
export function measureSelection(
  root: Element,
  selection: ReadableSelection | null | undefined,
): FragmentRange | null {
  if (selection === null || selection === undefined) return null
  if (!selectionInsideRoot(root, selection)) return null
  if (selection.rangeCount !== 1) return null
  const range = selection.getRangeAt(0)
  if (range.collapsed) return null
  const start = projectionLength(root, range.startContainer, range.startOffset)
  const end = projectionLength(root, range.endContainer, range.endOffset)
  const text = (root.textContent ?? '').slice(start, end)
  if (text.trim() === '') return null
  return { text, start, end }
}

/** Character count of the rendered projection from the root's start to one boundary point. */
function projectionLength(root: Element, container: Node, offset: number): number {
  const measure = document.createRange()
  measure.selectNodeContents(root)
  measure.setEnd(container, offset)
  return measure.toString().length
}
