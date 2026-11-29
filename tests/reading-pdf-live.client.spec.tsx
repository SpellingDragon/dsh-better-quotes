// @vitest-environment jsdom
/**
 * The reading view over a live PDF: real page images rasterize lazily, the positioned text layer upgrades
 * a page only when it reproduces the extraction, and the projection stays the extracted text throughout.
 *
 * Only three things are doubles: the PDF library's TextLayer (its DOM output is reproduced here), the
 * IntersectionObserver (jsdom has none), and the document's raster/text reads. The handoff, the reader
 * hook, the queue, the cards, and the alignment check are the production code paths.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
import type { PageViewport } from 'pdfjs-dist'
import { interactionZh } from '../src/client/locales.interaction.ts'
import type { PdfContentPage } from '../src/client/pdf/pdf-content.ts'
import { retainPdfDocument } from '../src/client/pdf/pdf-live-document.ts'
import { PdfPages } from '../src/client/pdf/PdfPages.tsx'
import { PdfToolbar } from '../src/client/pdf/PdfToolbar.tsx'
import { PDF_PAGE_SCALE, type PdfDocument, type PdfPageSize } from '../src/client/pdf/pdf-runtime.ts'
import { DEFAULT_PAGE, usePdfReader, type PdfReader } from '../src/client/pdf/use-pdf-reader.ts'

/**
 * A TextLayer double that emits the DOM PDF.js emits (a span per run, a br per line end), and a viewport
 * double. The real library cannot load in this environment, so only these two exports are replaced; the
 * alignment check and the cards run against the double's faithful DOM.
 */
const { FakeTextLayer, FakePageViewport } = vi.hoisted(() => {
  class FakeTextLayer {
    static cleanups = 0
    private readonly source: { readonly items: readonly { str?: string; hasEOL?: boolean }[] }
    private readonly container: HTMLElement
    constructor(options: { textContentSource: { items: readonly { str?: string; hasEOL?: boolean }[] }; container: HTMLElement }) {
      this.source = options.textContentSource
      this.container = options.container
    }
    async render(): Promise<void> {
      for (const item of this.source.items) {
        if (item.str === undefined) continue
        const span = document.createElement('span')
        span.textContent = item.str
        this.container.append(span)
        if (item.hasEOL === true) this.container.append(document.createElement('br'))
      }
      this.container.style.setProperty('--min-font-size', '1')
      this.container.setAttribute('data-main-rotation', '0')
    }
    cancel(): void { /* nothing pending in the double */ }
    static cleanup(): void { FakeTextLayer.cleanups += 1 }
  }
  class FakePageViewport {
    constructor(parameters: object) { Object.assign(this, parameters) }
  }
  return { FakeTextLayer, FakePageViewport }
})

vi.mock('pdfjs-dist', () => ({ TextLayer: FakeTextLayer, PageViewport: FakePageViewport }))

/** An IntersectionObserver double the test drives by hand. */
class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []
  readonly callback: (entries: IntersectionObserverEntry[]) => void
  readonly elements = new Set<Element>()
  constructor(callback: (entries: IntersectionObserverEntry[]) => void) {
    this.callback = callback
    FakeIntersectionObserver.instances.push(this)
  }
  observe(element: Element): void { this.elements.add(element) }
  unobserve(element: Element): void { this.elements.delete(element) }
  disconnect(): void { this.elements.clear() }
  trigger(element: Element, isIntersecting: boolean): void {
    const rect = new DOMRect(0, 0, 0, 0)
    this.callback([{
      boundingClientRect: rect,
      intersectionRatio: isIntersecting ? 1 : 0,
      intersectionRect: rect,
      isIntersecting,
      rootBounds: rect,
      target: element,
      time: 0,
    }])
  }
}

const t = (key: string, params?: Record<string, unknown>): string => {
  let text = (interactionZh as Record<string, string>)[key] ?? key
  for (const [name, value] of Object.entries(params ?? {})) text = text.replaceAll(`{${name}}`, String(value))
  return text
}

/** Text runs whose concatenation with line-end newlines is exactly `text`, shaped as PDF.js TextItems. */
function itemsOf(text: string) {
  const parts = text.split('\n')
  return parts.map((str, index) => ({
    str,
    dir: 'ltr',
    transform: [1, 0, 0, 1, 0, 0],
    width: 10,
    height: 10,
    fontName: 'fake',
    hasEOL: index < parts.length - 1,
  }))
}

const PAGES: readonly PdfContentPage[] = [
  { kind: 'text', pageNumber: 1, text: 'Alpha line\nBeta line' },
  { kind: 'text', pageNumber: 2, text: 'Gamma line' },
  { kind: 'text', pageNumber: 3, text: 'Delta line\nEpsilon line' },
]
const PROJECTION = PAGES.map(page => (page.kind === 'text' ? page.text : '')).join('\n')

/** A live document double recording raster and teardown; `size` is the page size every raster reports. */
function liveDocument(size: PdfPageSize = { width: 816, height: 1056 }, pages: readonly PdfContentPage[] = PAGES) {
  const rendered: number[] = []
  let destroyed = 0
  const document: PdfDocument = {
    numPages: pages.reduce((count, page) => Math.max(count, page.pageNumber), 0),
    async getPage(n: number) {
      const page = pages.find(page => page.pageNumber === n)
      return { getTextContent: async () => ({ items: itemsOf(page?.kind === 'text' ? page.text : '') }), cleanup: () => undefined }
    },
    async renderPage(n: number, scale = PDF_PAGE_SCALE) {
      rendered.push(n)
      const factor = scale / PDF_PAGE_SCALE
      return { image: `data:image/png;base64,p${n}`, width: size.width * factor, height: size.height * factor }
    },
    async pageTextLayer(n: number) {
      const page = pages.find(page => page.pageNumber === n)
      return {
        textContent: { items: itemsOf(page?.kind === 'text' ? page.text : ''), styles: {}, lang: null },
        viewport: new FakePageViewport({ viewBox: [0, 0, 612, 792], userUnit: 1, scale: PDF_PAGE_SCALE, rotation: 0 }) as PageViewport,
      }
    },
    async destroy() { destroyed += 1 },
  }
  return { document, rendered, destroyed: () => destroyed }
}

function Harness({ pages, selectionActive, onReader }: {
  pages: readonly PdfContentPage[]
  selectionActive: boolean
  onReader?: ((reader: PdfReader | undefined) => void) | undefined
}): ReactNode {
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const reader = usePdfReader({ pages, bodyRef, selectionActive })
  useEffect(() => { onReader?.(reader) })
  return (
    <div>
      {reader !== undefined && <PdfToolbar reader={reader} t={t} />}
      <div ref={bodyRef} data-bq-reading-body="">
        {reader !== undefined && <PdfPages pages={pages} reader={reader} t={t} />}
      </div>
    </div>
  )
}

const bodyOf = (container: HTMLElement): HTMLElement => container.querySelector('[data-bq-reading-body]') as HTMLElement
const cardOf = (container: HTMLElement, n: number): HTMLElement => container.querySelector(`[data-bq-pdf-page="${n}"]`) as HTMLElement
const projectionOf = (container: HTMLElement): string => bodyOf(container).textContent ?? ''
const io = (): FakeIntersectionObserver => FakeIntersectionObserver.instances[FakeIntersectionObserver.instances.length - 1] as FakeIntersectionObserver

beforeEach(() => {
  FakeIntersectionObserver.instances = []
  FakeTextLayer.cleanups = 0
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
})
afterEach(() => {
  vi.unstubAllGlobals()
  cleanup()
})

describe('reading view over a live PDF', () => {
  it('keeps the extracted projection complete before any page rasterizes', () => {
    const { document } = liveDocument()
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} selectionActive={false} />)

    expect(bodyOf(ui.container).querySelector('[data-bq-pdf-pages]')?.getAttribute('data-bq-pdf-mode')).toBe('live')
    expect(ui.container.querySelectorAll('[data-bq-pdf-page]')).toHaveLength(3)
    expect(projectionOf(ui.container)).toBe(PROJECTION)
    // Nothing rasterizes until a page is near the viewport.
    expect(ui.container.querySelectorAll('.bq-pdf-image')).toHaveLength(0)
  })

  it('takes the document\'s page size from the first rasterized page and keeps it for the cards', async () => {
    const size = { width: 816, height: 1160 }
    const { document } = liveDocument(size)
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const readers: PdfReader[] = []
    const ui = render(<Harness pages={PAGES} selectionActive={false} onReader={reader => { if (reader !== undefined) readers.push(reader) }} />)
    const reader = (): PdfReader => readers[readers.length - 1] as PdfReader
    const cardHeight = (): number => Number.parseFloat(cardOf(ui.container, 1).style.height)

    // Until a page rasterizes the reader has no page size, and every card stands at the assumed page.
    expect(reader().pageSize).toBeUndefined()
    const column = reader().fitWidth
    expect(cardHeight()).toBeCloseTo(DEFAULT_PAGE.height * column / DEFAULT_PAGE.width, 5)

    io().trigger(cardOf(ui.container, 1), true)

    await waitFor(() => { expect(reader().pageSize).toEqual(size) })
    // Every card is as tall as the document's page is at the column's width.
    expect(cardHeight()).toBeCloseTo(size.height * column / size.width, 5)
    for (const card of ui.container.querySelectorAll('[data-bq-pdf-page]')) {
      expect(Number.parseFloat((card as HTMLElement).style.height)).toBeCloseTo(size.height * column / size.width, 5)
    }
  })

  it('rasterizes a visible page and upgrades its text layer without changing the projection', async () => {
    const { document, rendered } = liveDocument()
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} selectionActive={false} />)

    io().trigger(cardOf(ui.container, 1), true)

    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-image')).not.toBeNull() })
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')).not.toBeNull() })
    expect(rendered).toEqual([1])
    expect(cardOf(ui.container, 1).querySelector('.bq-pdf-image')?.getAttribute('src')).toBe('data:image/png;base64,p1')
    // The positioned runs carry exactly the page's extracted text.
    expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')?.textContent).toBe('Alpha line\nBeta line')
    expect(projectionOf(ui.container)).toBe(PROJECTION)
    // The folio badge is generated content, not projection text.
    expect(projectionOf(ui.container)).not.toContain('1')
  })

  it('drops a mounted text layer when page 1 switches to another document', async () => {
    const replacementPages = PAGES.map(page => ({ ...page }))
    const first = liveDocument()
    const second = liveDocument(undefined, replacementPages)
    retainPdfDocument(PAGES, first.document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} selectionActive={false} />)
    io().trigger(cardOf(ui.container, 1), true)
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')).not.toBeNull() })
    const card = cardOf(ui.container, 1)
    const oldHost = card.querySelector('.bq-pdf-text-host') as HTMLElement
    expect(oldHost.textContent).toBe('Alpha line\nBeta line')

    retainPdfDocument(replacementPages, second.document, new AbortController().signal)
    ui.rerender(<Harness pages={replacementPages} selectionActive={true} />)

    // Page numbers and extracted text stay equal: only the document identity changes. The card stays mounted,
    // but the previous document's host cannot survive that change while a selection defers an ordinary swap.
    expect(cardOf(ui.container, 1)).toBe(card)
    expect(oldHost.isConnected).toBe(false)
    expect(card.querySelector('.bq-pdf-text-host')).toBeNull()
    expect(card.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha line\nBeta line')
    expect(projectionOf(ui.container)).toBe(PROJECTION)

    ui.rerender(<Harness pages={replacementPages} selectionActive={false} />)
    await waitFor(() => { expect(second.rendered).toEqual([1]) })
    await waitFor(() => {
      expect(card.querySelector('.bq-pdf-text-host')?.textContent).toBe('Alpha line\nBeta line')
    })
    expect(card.querySelector('.bq-pdf-text-host')).not.toBe(oldHost)
    expect(card.querySelector('.bq-pdf-image')).not.toBeNull()
    expect(projectionOf(ui.container)).toBe(PROJECTION)
  })

  it('drops a mounted text layer when page 1 changes text within the same document', async () => {
    const pages: PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'Original text\nSecond line' }]
    const { document, rendered } = liveDocument(undefined, pages)
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} selectionActive={false} />)
    io().trigger(cardOf(ui.container, 1), true)
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')).not.toBeNull() })
    const card = cardOf(ui.container, 1)
    const oldHost = card.querySelector('.bq-pdf-text-host') as HTMLElement
    expect(oldHost.textContent).toBe('Original text\nSecond line')

    // The double reads this array after the mutation, so its document object and page number stay identical.
    pages[0] = { kind: 'text', pageNumber: 1, text: 'Updated text\nNew line' }
    ui.rerender(<Harness pages={pages} selectionActive={true} />)

    expect(cardOf(ui.container, 1)).toBe(card)
    expect(oldHost.isConnected).toBe(false)
    expect(card.querySelector('.bq-pdf-text-host')).toBeNull()
    expect(card.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Updated text\nNew line')
    expect(projectionOf(ui.container)).toBe('Updated text\nNew line')

    ui.rerender(<Harness pages={pages} selectionActive={false} />)
    await waitFor(() => {
      expect(card.querySelector('.bq-pdf-text-host')?.textContent).toBe('Updated text\nNew line')
    })
    expect(card.querySelector('.bq-pdf-text-host')).not.toBe(oldHost)
    expect(rendered).toEqual([1])
    expect(projectionOf(ui.container)).toBe('Updated text\nNew line')
  })

  it('remounts the page card and upgrades the new page when only the page number changes', async () => {
    const pages: PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'Shared page text' }]
    const { document, rendered } = liveDocument(undefined, pages)
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} selectionActive={false} />)
    io().trigger(cardOf(ui.container, 1), true)
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')).not.toBeNull() })
    const oldCard = cardOf(ui.container, 1)
    const oldHost = oldCard.querySelector('.bq-pdf-text-host') as HTMLElement

    pages[0] = { kind: 'text', pageNumber: 2, text: 'Shared page text' }
    ui.rerender(<Harness pages={pages} selectionActive={true} />)

    const card = cardOf(ui.container, 2)
    expect(card).not.toBe(oldCard)
    expect(oldCard.isConnected).toBe(false)
    expect(oldHost.isConnected).toBe(false)
    expect(card.querySelector('.bq-pdf-text-host')).toBeNull()
    expect(card.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Shared page text')
    expect(projectionOf(ui.container)).toBe('Shared page text')

    ui.rerender(<Harness pages={pages} selectionActive={false} />)
    io().trigger(card, true)
    await waitFor(() => { expect(rendered).toEqual([1, 2]) })
    await waitFor(() => { expect(card.querySelector('.bq-pdf-text-host')?.textContent).toBe('Shared page text') })
    expect(projectionOf(ui.container)).toBe('Shared page text')
  })

  it('evicts a page image and overlay when the page leaves the active margin, keeping the projection', async () => {
    const { document } = liveDocument()
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} selectionActive={false} />)
    io().trigger(cardOf(ui.container, 1), true)
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')).not.toBeNull() })

    io().trigger(cardOf(ui.container, 2), true)
    await waitFor(() => { expect(cardOf(ui.container, 2).querySelector('.bq-pdf-image')).not.toBeNull() })
    io().trigger(cardOf(ui.container, 1), false)
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-image')).toBeNull() })
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')).toBeNull() })

    // The evicted page still contributes its text through the plain block.
    expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha line\nBeta line')
    expect(projectionOf(ui.container)).toBe(PROJECTION)
  })

  it('defers the text-layer upgrade while a fragment selection is held', async () => {
    const { document } = liveDocument()
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} selectionActive={true} />)

    io().trigger(cardOf(ui.container, 1), true)
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-image')).not.toBeNull() })
    // The image arrives but the overlay swap waits for the selection to clear.
    expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')).toBeNull()
    expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-plain')).not.toBeNull()

    ui.rerender(<Harness pages={PAGES} selectionActive={false} />)
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')).not.toBeNull() })
    expect(projectionOf(ui.container)).toBe(PROJECTION)
  })

  it('turns the overlay off and on through the toolbar without touching the projection', async () => {
    const { document } = liveDocument()
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} selectionActive={false} />)
    io().trigger(cardOf(ui.container, 1), true)
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')).not.toBeNull() })

    const toggle = ui.container.querySelector('.bq-pdf-text-toggle') as HTMLElement
    toggle.click()
    await waitFor(() => { expect(ui.container.querySelectorAll('.bq-pdf-text-host')).toHaveLength(0) })
    expect(projectionOf(ui.container)).toBe(PROJECTION)

    toggle.click()
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')).not.toBeNull() })
    expect(projectionOf(ui.container)).toBe(PROJECTION)
  })

  it('releases text-layer caches when the view unmounts, and the document once a newer load supersedes it', async () => {
    const { document, destroyed } = liveDocument()
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} selectionActive={false} />)
    io().trigger(cardOf(ui.container, 1), true)
    await waitFor(() => { expect(cardOf(ui.container, 1).querySelector('.bq-pdf-text-host')).not.toBeNull() })

    ui.unmount()
    await waitFor(() => { expect(FakeTextLayer.cleanups).toBeGreaterThan(0) })
    // The document stays open for the reading view that mounts again: it is shown as pages, not as text.
    expect(destroyed()).toBe(0)
    const again = render(<Harness pages={PAGES} selectionActive={false} />)
    await waitFor(() => {
      expect(again.container.querySelector('[data-bq-pdf-pages]')?.getAttribute('data-bq-pdf-mode')).toBe('live')
    })

    again.unmount()
    retainPdfDocument(PAGES.map(page => ({ ...page })), liveDocument().document, new AbortController().signal)
    await waitFor(() => { expect(destroyed()).toBe(1) })
  })
})