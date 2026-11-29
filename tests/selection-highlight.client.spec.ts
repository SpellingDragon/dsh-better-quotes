// @vitest-environment jsdom
/** Fragment highlighting over the CSS Custom Highlight API, including its absence. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createFragmentHighlight, highlightSupported } from '../src/client/selection/highlight.ts'
import { FRAGMENT_HIGHLIGHT_NAME } from '../src/client/styles.interaction.ts'

/** Stand-in for the browser's `Highlight` constructor: it only records the ranges it was handed. */
class FakeHighlight {
  readonly ranges: readonly Range[]
  constructor(...ranges: readonly Range[]) {
    this.ranges = ranges
  }
}

const registry = new Map<string, unknown>()
const highlights = {
  set: (name: string, highlight: unknown): unknown => registry.set(name, highlight),
  delete: (name: string): boolean => registry.delete(name),
}

beforeEach(() => {
  registry.clear()
  Object.assign(globalThis, { Highlight: FakeHighlight, CSS: { highlights } })
})

afterEach(() => {
  registry.clear()
  Object.assign(globalThis, { Highlight: undefined, CSS: undefined })
})

function fragment(): Range {
  const range = document.createRange()
  const node = document.createTextNode('alpha beta gamma')
  range.setStart(node, 6)
  range.setEnd(node, 10)
  return range
}

describe('fragment highlight', () => {
  it('paints a named highlight and removes only its own key on disposal', () => {
    registry.set('another-feature', new FakeHighlight())
    const painter = createFragmentHighlight()

    painter.paint(fragment())

    expect(painter.supported).toBe(true)
    expect(registry.get(FRAGMENT_HIGHLIGHT_NAME)).toBeInstanceOf(FakeHighlight)

    painter.dispose()

    expect(registry.has(FRAGMENT_HIGHLIGHT_NAME)).toBe(false)
    expect(registry.has('another-feature')).toBe(true)
  })

  it('reports unsupported when the highlight API is absent', () => {
    Object.assign(globalThis, { Highlight: undefined, CSS: undefined })
    const painter = createFragmentHighlight()

    painter.paint(fragment())
    painter.dispose()

    expect(highlightSupported()).toBe(false)
    expect(painter.supported).toBe(false)
    expect(registry.size).toBe(0)
  })
})
