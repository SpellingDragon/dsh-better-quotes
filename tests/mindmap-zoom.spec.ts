/** Mindmap zoom: the header's steps and the bounded fit scale of one drawing in its viewport. */
import { describe, expect, it } from 'vitest'
import { fitScale, MAX_ZOOM, MIN_ZOOM, ZOOM_STEPS, zoomIn, zoomOut } from '../src/client/mindmap/zoom.ts'

describe('mindmap zoom', () => {
  it('computes a bounded fit scale for a content box', () => {
    // A drawing wider than the viewport shrinks by the width ratio...
    expect(fitScale({ width: 1200, height: 400 }, { width: 600, height: 600 })).toBe(0.5)
    // ...and a taller one by the height ratio: the constraining extent decides.
    expect(fitScale({ width: 400, height: 1200 }, { width: 600, height: 600 })).toBe(0.5)
    // A drawing that already fits keeps its natural scale instead of being magnified.
    expect(fitScale({ width: 200, height: 100 }, { width: 600, height: 600 })).toBe(1)
    // A drawing far larger than the viewport stops at the smallest step: the rest is panned.
    expect(fitScale({ width: 60000, height: 60000 }, { width: 600, height: 600 })).toBe(MIN_ZOOM)
  })

  it('yields the natural scale when either box has no extent to fit', () => {
    // The viewport measures zero until the canvas is laid out; fitting then must not shrink anything.
    expect(fitScale({ width: 400, height: 200 }, { width: 0, height: 0 })).toBe(1)
    expect(fitScale({ width: 0, height: 200 }, { width: 600, height: 600 })).toBe(1)
  })

  it('steps to the neighbouring scale from a fitted value and stops at the ends', () => {
    expect(ZOOM_STEPS).toEqual([0.5, 0.75, 1, 1.25, 1.5, 2])

    // A fitted 0.62 steps up to the first step above it, not to the next entry from index 0.
    expect(zoomIn(0.62)).toBe(0.75)
    expect(zoomIn(1)).toBe(1.25)
    expect(zoomIn(MAX_ZOOM)).toBe(MAX_ZOOM)

    expect(zoomOut(0.62)).toBe(0.5)
    expect(zoomOut(1)).toBe(0.75)
    expect(zoomOut(MIN_ZOOM)).toBe(MIN_ZOOM)

    // Stepping up then down returns to the step it started on, below the top where up is a stop.
    for (const step of ZOOM_STEPS.slice(0, -1)) {
      expect(zoomOut(zoomIn(step))).toBe(step)
    }
  })
})
