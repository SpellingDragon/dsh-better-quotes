/**
 * Measured boxes shared by the margin markers: grouping a wrapped quote's lines per child and asking
 * whether any line is visible.
 *
 * Pure by construction: the caller measures the boxes, so nothing here reads the DOM, subscribes, or
 * depends on the order the anchors were measured in.
 * @module src/client/panel/viewport-children
 */

/** An axis-aligned box in the coordinate space of the viewport passed alongside it. */
export interface ViewportRect {
  readonly top: number
  readonly left: number
  readonly bottom: number
  readonly right: number
}

/**
 * One measured box of a child's fragment quote. A fragment that wraps occupies one box per line, so
 * one child may contribute several.
 */
export interface MeasuredAnchor {
  /** Child session whose fragment quote was measured. */
  readonly childSessionId: string
  /** Box of one line of the quoted range; the child is in view when any of its boxes intersects. */
  readonly rect: ViewportRect
}

/**
 * Group measured boxes by the child session they belong to. A wrapped fragment occupies one box per
 * line, so one child contributes several.
 * @param anchors - measured anchors in any order.
 * @returns the boxes of each child session.
 */
export function boxesByChild(anchors: readonly MeasuredAnchor[]): Map<string, ViewportRect[]> {
  const boxes = new Map<string, ViewportRect[]>()
  for (const anchor of anchors) {
    const measured = boxes.get(anchor.childSessionId)
    if (measured === undefined) boxes.set(anchor.childSessionId, [anchor.rect])
    else measured.push(anchor.rect)
  }
  return boxes
}

/**
 * Whether a box overlaps the viewport by a non-zero area.
 * @param rect - measured box.
 * @param viewport - visible box.
 * @returns true when the two share area.
 */
export function intersects(rect: ViewportRect, viewport: ViewportRect): boolean {
  const height = Math.min(rect.bottom, viewport.bottom) - Math.max(rect.top, viewport.top)
  const width = Math.min(rect.right, viewport.right) - Math.max(rect.left, viewport.left)
  return height > 0 && width > 0
}
