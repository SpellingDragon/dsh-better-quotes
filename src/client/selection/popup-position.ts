/**
 * Where the fragment-quote popup opens: beside the selection, inside the window, and clear of the header.
 *
 * The popup is `fixed`, so its coordinates are window coordinates and so is the box of the fragment it
 * quotes. Three rules decide the place: it opens under the fragment, moves above it when the bottom of
 * the window is too close, and never covers the reading header — the control the reader leaves the
 * variant with. The arithmetic is pure, so the placement is testable without a browser.
 * @module src/client/selection/popup-position
 */

/** Where the popup's top-left corner sits, in window coordinates. */
export interface PopupPosition {
  /** Distance from the window's top edge. */
  readonly top: number
  /** Distance from the window's left edge. */
  readonly left: number
}

/** Space between the fragment and the popup, and between the popup and the window edges. */
const GAP = 8

/**
 * Place the popup for one fragment.
 *
 * The header's lower edge outranks the window's: a window too short for both keeps the popup below the
 * header and lets it overflow instead of sliding it under the header the reader still has to reach.
 * @param anchor - box of the selected fragment, in window coordinates.
 * @param viewport - window size, in pixels.
 * @param options - popup size and the lower edge of the header it must stay below.
 * @returns the top-left corner the popup takes.
 */
export function clampPopupPosition(
  anchor: { readonly top: number; readonly bottom: number; readonly left: number },
  viewport: { readonly width: number; readonly height: number },
  options: { readonly width: number; readonly height: number; readonly headerBottom: number },
): PopupPosition {
  const below = anchor.bottom + GAP
  const above = anchor.top - options.height - GAP
  const fitsBelow = below + options.height <= viewport.height - GAP
  const floor = options.headerBottom + GAP
  const ceiling = Math.max(floor, viewport.height - options.height - GAP)
  const top = Math.min(Math.max(fitsBelow ? below : above, floor), ceiling)
  const left = Math.min(Math.max(anchor.left, GAP), Math.max(GAP, viewport.width - options.width - GAP))
  return { top, left }
}
