// @vitest-environment jsdom
/** The text layer's DOM is made to carry exactly the extracted projection, or rejected. */
import { describe, expect, it } from 'vitest'
import { alignPdfTextLayer } from '../src/client/pdf/pdf-text-layer.ts'

/** One text run as PDF.js reports it. */
function run(str: string, hasEOL = false): { readonly str: string; readonly hasEOL: boolean } {
  return { str, hasEOL }
}

const MARKER = { type: 'beginMarkedContent', tag: 'Span' }

/** Build the DOM a TextLayer render produces: a span per run, a br per line end. */
function layerDom(items: readonly unknown[]): HTMLElement {
  const container = document.createElement('div')
  for (const item of items) {
    if (typeof item !== 'object' || item === null || !('str' in item)) continue
    const span = document.createElement('span')
    span.textContent = String(item.str)
    container.append(span)
    if ('hasEOL' in item && item.hasEOL === true) container.append(document.createElement('br'))
  }
  return container
}

describe('PDF text layer alignment', () => {
  it('turns line-end breaks into newline text nodes so the layer text is the extraction', () => {
    const items = [run('First line', true), run('Second line'), MARKER, run(' then more', true)]
    const container = layerDom(items)
    // Before alignment the br carries no character, so the layer is not yet the projection.
    expect(container.textContent).toBe('First lineSecond line then more')

    const ok = alignPdfTextLayer(container, items, 'First line\nSecond line then more\n')

    expect(ok).toBe(true)
    expect(container.textContent).toBe('First line\nSecond line then more\n')
    expect(container.querySelectorAll('br')).toHaveLength(0)
  })

  it('rejects a layer that dropped runs instead of publishing a wrong projection', () => {
    const items = [run('Keep', true), run('Drop me', true)]
    const container = layerDom([run('Keep', true)])

    const ok = alignPdfTextLayer(container, items, 'Keep\nDrop me\n')

    expect(ok).toBe(false)
  })

  it('accepts an empty-str line end as a newline, matching extraction', () => {
    const items = [run(''), run('a', true), run('', true)]
    const container = layerDom(items)

    expect(alignPdfTextLayer(container, items, 'a\n\n')).toBe(true)
    expect(container.textContent).toBe('a\n\n')
  })
})