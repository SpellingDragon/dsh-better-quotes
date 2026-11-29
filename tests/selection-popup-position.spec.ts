/**
 * Fragment-popup placement: under the selection when the window has room, above it when it does not,
 * inside the window's edges, and never over the reading header.
 */
import { describe, expect, it } from 'vitest'
import { clampPopupPosition } from '../src/client/selection/popup-position.ts'

/** The window most cases measure against. */
const VIEWPORT = { width: 1024, height: 768 }

/** The popup's declared box. */
const POPUP = { width: 320, height: 176 }

describe('clampPopupPosition', () => {
  it('opens under the fragment when the window has room below it', () => {
    const position = clampPopupPosition(
      { top: 100, bottom: 120, left: 40 },
      VIEWPORT,
      { ...POPUP, headerBottom: 0 },
    )

    expect(position).toEqual({ top: 128, left: 40 })
  })

  it('moves above the fragment when the window bottom is too close', () => {
    const position = clampPopupPosition(
      { top: 700, bottom: 720, left: 40 },
      VIEWPORT,
      { ...POPUP, headerBottom: 0 },
    )

    // Below would end at 904 of 768, so the popup goes over the fragment instead of past the window.
    expect(position.top).toBe(700 - POPUP.height - 8)
  })

  it('keeps the popup inside both window edges', () => {
    const left = clampPopupPosition({ top: 100, bottom: 120, left: -20 }, VIEWPORT, { ...POPUP, headerBottom: 0 })
    const right = clampPopupPosition({ top: 100, bottom: 120, left: 1000 }, VIEWPORT, { ...POPUP, headerBottom: 0 })

    expect(left.left).toBe(8)
    expect(right.left).toBe(VIEWPORT.width - POPUP.width - 8)
  })

  it('starts below the header even when the fragment sits inside it', () => {
    const position = clampPopupPosition(
      { top: 10, bottom: 30, left: 40 },
      VIEWPORT,
      { ...POPUP, headerBottom: 120 },
    )

    expect(position.top).toBe(128)
  })

  it('never ends past the window bottom', () => {
    const position = clampPopupPosition(
      { top: 1000, bottom: 1020, left: 40 },
      VIEWPORT,
      { ...POPUP, headerBottom: 0 },
    )

    expect(position.top).toBe(VIEWPORT.height - POPUP.height - 8)
  })

  it('keeps the popup under the header when the window cannot hold both', () => {
    const position = clampPopupPosition(
      { top: 10, bottom: 30, left: 40 },
      { width: 320, height: 150 },
      { ...POPUP, headerBottom: 100 },
    )

    expect(position).toEqual({ top: 108, left: 8 })
  })
})
