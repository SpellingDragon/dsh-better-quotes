// @vitest-environment jsdom
/** A fragment selection is measured over the rendered projection a document anchor is captured on. */
import { afterEach, describe, expect, it } from 'vitest'
import { measureSelection } from '../src/client/selection/range-text.ts'
import type { ReadableSelection } from '../src/client/selection/range-text.ts'

afterEach(() => {
  window.getSelection()?.removeAllRanges()
  document.body.innerHTML = ''
})

function mountRoot(): HTMLElement {
  document.body.innerHTML = '<div id="root"><p>alpha beta</p><p>gamma <em>delta</em></p></div><div id="outside">elsewhere</div>'
  return element('#root')
}

function element(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector)
  if (found === null) throw new Error(`absent ${selector}`)
  return found
}

function textNode(of: Element): Node {
  const child = of.firstChild
  if (child === null) throw new Error('element has no text child')
  return child
}

function select(start: Node, startOffset: number, end: Node, endOffset: number): void {
  const range = document.createRange()
  range.setStart(start, startOffset)
  range.setEnd(end, endOffset)
  const selection = window.getSelection()
  if (selection === null) throw new Error('document has no selection')
  selection.removeAllRanges()
  selection.addRange(range)
}

describe('measureSelection', () => {
  it('measures a single contiguous range as text and offsets inside the root', () => {
    const root = mountRoot()
    // The rendered projection of the root is "alpha betagamma delta".
    expect(root.textContent).toBe('alpha betagamma delta')

    select(textNode(element('#root p')), 6, textNode(element('#root p')), 10)
    expect(measureSelection(root, window.getSelection())).toEqual({ text: 'beta', start: 6, end: 10 })

    // A range spanning two paragraphs stays one fragment with contiguous projection offsets.
    const second = element('#root p + p')
    select(textNode(element('#root p')), 6, textNode(second), 5)
    const spanned = measureSelection(root, window.getSelection())
    expect(spanned).toEqual({ text: 'betagamma', start: 6, end: 15 })
    expect(root.textContent?.slice(spanned?.start, spanned?.end)).toBe('betagamma')
  })

  it('rejects a multi range selection and a range crossing the root boundary', () => {
    const root = mountRoot()
    select(textNode(element('#root p')), 0, textNode(element('#root p')), 5)
    const selection = window.getSelection()
    if (selection === null) throw new Error('document has no selection')
    const several: ReadableSelection = {
      rangeCount: 2,
      getRangeAt: index => selection.getRangeAt(index),
    }
    expect(measureSelection(root, several)).toBeNull()

    select(textNode(element('#root p')), 3, textNode(element('#outside')), 2)
    expect(measureSelection(root, window.getSelection())).toBeNull()
  })

  it('rejects a collapsed or whitespace only selection', () => {
    const root = mountRoot()
    select(textNode(element('#root p')), 4, textNode(element('#root p')), 4)
    expect(measureSelection(root, window.getSelection())).toBeNull()

    // The single space before the <em> element is a range with no content of its own.
    select(textNode(element('#root p + p')), 5, textNode(element('#root p + p')), 6)
    expect(measureSelection(root, window.getSelection())).toBeNull()
  })
})
