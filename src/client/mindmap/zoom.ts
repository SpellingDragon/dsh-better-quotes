/**
 * Zoom arithmetic for the mindmap canvas: the scales the header steps through, and the bounded scale
 * that brings one drawing inside its viewport.
 *
 * No React and no DOM: the panel holds the current scale, the drawing reports its own extent, and
 * every question about a scale is answered here. The steps are the whole range — a fit clamps into
 * them — so the header never shows a scale its own controls cannot step away from.
 * @module src/client/mindmap/zoom
 */

/** Smallest scale the canvas takes: a fitted drawing is never shrunk past readability. */
export const MIN_ZOOM = 0.5

/** Largest scale the canvas takes. */
export const MAX_ZOOM = 2

/** Scales the header steps through, ascending; the ends bound every scale the canvas takes. */
export const ZOOM_STEPS: readonly number[] = [MIN_ZOOM, 0.75, 1, 1.25, 1.5, MAX_ZOOM]

/** Extent of a box in pixels: one drawing's layout size, or the viewport that shows it. */
export interface ZoomBox {
  readonly width: number
  readonly height: number
}

/**
 * The next scale above one.
 *
 * A fitted scale lands between two steps, so the step is chosen by value rather than by index.
 * @param scale - the scale in use, a step or a fitted value between two steps.
 * @returns the smallest step above it, or the largest step at the top.
 */
export function zoomIn(scale: number): number {
  for (const step of ZOOM_STEPS) if (step > scale) return step
  return MAX_ZOOM
}

/**
 * The next scale below one.
 * @param scale - the scale in use, a step or a fitted value between two steps.
 * @returns the largest step below it, or the smallest step at the bottom.
 */
export function zoomOut(scale: number): number {
  for (let index = ZOOM_STEPS.length - 1; index >= 0; index -= 1) {
    const step = ZOOM_STEPS[index]
    if (step !== undefined && step < scale) return step
  }
  return MIN_ZOOM
}

/**
 * The scale that fits one drawing inside one viewport.
 *
 * Both extents decide, so a tall tree shrinks as much as a wide one. The ratio is capped at the
 * natural scale — a drawing smaller than its viewport is not blown up — and floored at
 * {@link MIN_ZOOM}, so a big tree stays readable and the reader pans the rest. A box without a
 * positive extent carries no ratio to fit (a viewport measured before layout); it yields the natural
 * scale instead of a shrunk one.
 * @param content - the drawing's layout extent.
 * @param viewport - the extent of the area showing it.
 * @returns the scale to draw the content at, within {@link MIN_ZOOM} and the natural scale.
 */
export function fitScale(content: ZoomBox, viewport: ZoomBox): number {
  if (content.width <= 0 || content.height <= 0 || viewport.width <= 0 || viewport.height <= 0) return 1
  const ratio = Math.min(viewport.width / content.width, viewport.height / content.height)
  return Math.min(1, Math.max(MIN_ZOOM, ratio))
}
