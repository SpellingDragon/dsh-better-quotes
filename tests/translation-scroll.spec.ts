// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import {
  restoreTranslationScrollAnchor,
  scrollTranslationToLocation,
  translationScrollAnchor,
} from '../src/client/reading/translation-scroll.ts'

/** One layout box the tests install on a real DOM element. */
function box(top: number, bottom: number): DOMRect {
  return {
    top, bottom, left: 0, right: 600, width: 600, height: bottom - top, x: 0, y: top,
    toJSON: () => ({}),
  } as DOMRect
}

/** A reading body with one flow and the given unit elements and boxes. */
function flowOf(unitBoxes: readonly { readonly attrs: Readonly<Record<string, string>>; readonly top: number; readonly bottom: number }[]): HTMLElement {
  document.body.innerHTML = '<div data-bq-reading-body><div data-bq-translation-flow></div></div>'
  const body = document.querySelector('[data-bq-reading-body]') as HTMLElement
  vi.spyOn(body, 'getBoundingClientRect').mockReturnValue(box(0, 400))
  const flow = body.querySelector('[data-bq-translation-flow]') as HTMLElement
  for (const unit of unitBoxes) {
    const element = document.createElement('p')
    for (const [name, value] of Object.entries(unit.attrs)) element.setAttribute(name, value)
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(box(unit.top, unit.bottom))
    flow.append(element)
  }
  return body
}

describe('translation scroll measurements', () => {
  it('reveals the recorded paragraph at the top of the column', () => {
    const body = flowOf([
      { attrs: { 'data-bq-unit': 'a' }, top: 10, bottom: 100 },
      { attrs: { 'data-bq-pending-units': 'b' }, top: 200, bottom: 300 },
    ])

    // The location names a paragraph: the column moves by that paragraph's own offset.
    expect(scrollTranslationToLocation(body, { unitId: 'b' })).toBe(true)
    expect(body.scrollTop).toBe(200)
    // A stale or absent location leaves the column where it is instead of guessing a place.
    expect(scrollTranslationToLocation(body, { unitId: 'gone' })).toBe(false)
    expect(scrollTranslationToLocation(body, undefined)).toBe(false)
  })

  it('anchors on the first unit below the container top and restores its offset', () => {
    const body = flowOf([
      { attrs: { 'data-bq-unit': 'a' }, top: -80, bottom: -10 },
      { attrs: { 'data-bq-pending-units': 'b' }, top: 120, bottom: 220 },
    ])

    const anchor = translationScrollAnchor(body)
    expect(anchor).toEqual({ unitId: 'b', top: 120 })

    // The batch above landed and moved the anchored unit down by 60.
    const b = body.querySelector('[data-bq-pending-units="b"]') as HTMLElement
    b.getBoundingClientRect = () => box(180, 280)
    body.scrollTop = 500
    restoreTranslationScrollAnchor(body, anchor!)
    expect(body.scrollTop).toBe(560)
  })

  it('restores a pending paragraph after it becomes translated', () => {
    const body = flowOf([
      { attrs: { 'data-bq-pending-units': 'b' }, top: 120, bottom: 220 },
    ])
    const anchor = translationScrollAnchor(body)
    const b = body.querySelector('[data-bq-pending-units="b"]') as HTMLElement
    b.removeAttribute('data-bq-pending-units')
    b.setAttribute('data-bq-unit', 'b')
    b.getBoundingClientRect = () => box(300, 340)
    body.scrollTop = 200
    restoreTranslationScrollAnchor(body, anchor!)
    expect(body.scrollTop).toBe(380)
  })
})
