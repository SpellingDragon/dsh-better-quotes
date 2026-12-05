// @vitest-environment jsdom
/** The observer reports fragment selections made inside its root and detaches cleanly. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { observeSelection } from '../src/client/selection/observe-selection.ts'

const SELECTION_EVENTS = ['selectionchange', 'pointerup', 'keyup'] as const

afterEach(() => {
  window.getSelection()?.removeAllRanges()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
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

describe('observeSelection', () => {
  it('reports a selection change inside the observed root', () => {
    const root = mountRoot()
    const onChange = vi.fn()
    const dispose = observeSelection(root, onChange)
    select(textNode(element('#root p')), 6, textNode(element('#root p')), 10)

    document.dispatchEvent(new Event('selectionchange'))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith({ text: 'beta', start: 6, end: 10 })

    // A pointer release and a key release re-read the selection after the gesture that moved it.
    document.dispatchEvent(new Event('pointerup'))
    document.dispatchEvent(new Event('keyup'))
    expect(onChange).toHaveBeenCalledTimes(3)
    dispose()
  })

  it('detaches every listener on disposal', () => {
    const root = mountRoot()
    const onChange = vi.fn()
    const remove = vi.spyOn(document, 'removeEventListener')
    observeSelection(root, onChange)()

    for (const event of SELECTION_EVENTS) {
      expect(remove).toHaveBeenCalledWith(event, expect.any(Function))
    }

    select(textNode(element('#root p')), 6, textNode(element('#root p')), 10)
    for (const event of SELECTION_EVENTS) document.dispatchEvent(new Event(event))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('ignores a selection outside the observed root', () => {
    const root = mountRoot()
    const onChange = vi.fn()
    const dispose = observeSelection(root, onChange)

    select(textNode(element('#outside')), 0, textNode(element('#outside')), 3)
    document.dispatchEvent(new Event('selectionchange'))
    expect(onChange).not.toHaveBeenCalled()
    dispose()
  })

  it('reports a collapsed selection inside the root as no fragment', () => {
    const root = mountRoot()
    const onChange = vi.fn()
    const dispose = observeSelection(root, onChange)

    select(textNode(element('#root p')), 4, textNode(element('#root p')), 4)
    document.dispatchEvent(new Event('selectionchange'))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith(null)
    dispose()
  })
})
