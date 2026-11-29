// @vitest-environment jsdom
/**
 * The in-place layer inside the page cards: geometry comes from the open document's text content, and a page
 * whose runs do not reproduce its extraction keeps its original text with every paragraph marked.
 *
 * A patch repaints the ground the page painted in its line box, so the cards read their own raster before they
 * cover anything: a paragraph standing on one flat color is drawn with that color, a paragraph on a ruled
 * ground keeps its original words, and a card whose image has not landed yet covers nothing.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import type { PageViewport } from 'pdfjs-dist'
import { interactionZh } from '../src/client/locales.interaction.ts'
import type { PdfContentPage } from '../src/client/pdf/pdf-content.ts'
import { retainPdfDocument } from '../src/client/pdf/pdf-live-document.ts'
import { PdfPages, type InPlaceSource } from '../src/client/pdf/PdfPages.tsx'
import { readPageItems } from '../src/client/pdf/pdf-page-items.ts'
import { pageBlocksResult, type PageRect, type UnitLine } from '../src/client/pdf/page-blocks.ts'
import { PDF_PAGE_SCALE, type PdfDocument } from '../src/client/pdf/pdf-runtime.ts'
import { usePdfReader } from '../src/client/pdf/use-pdf-reader.ts'
import type { RasterPixel } from '../src/client/reading/inplace-background.ts'
import { inplaceProjection } from '../src/client/reading/inplace-projection.ts'
import { translate } from './interaction-fixture.client.ts'

const PAGES: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'Alpha beta' }]

/** A viewport double carrying the numbers the card reads. */
class Viewport {
  constructor(parameters: object) { Object.assign(this, parameters) }
}

/** One text run as the document double reports it, in the producer's own coordinates. */
interface Run {
  readonly str: string
  readonly y: number
  readonly width: number
  readonly x?: number
  readonly height?: number
  readonly scale?: number
  readonly hasEOL?: boolean
}

/** One font's metrics as the document double reports them. */
interface Style {
  readonly fontFamily: string
  readonly ascent: number
  readonly descent: number
  readonly vertical: boolean
}

/** A document double whose text content is exactly these runs, counting its page reads. */
function documentWithRuns(runs: readonly Run[], options: { readonly rotation?: number; readonly styles?: Record<string, Style>; readonly viewportHeight?: number } = {}): PdfDocument & { reads: number } {
  const document = {
    reads: 0,
    numPages: 1,
    async getPage() { return { getTextContent: async () => ({ items: [] }), cleanup: () => undefined } },
    async renderPage() { return { image: 'data:image/png;base64,paper', width: 816, height: 1056 } },
    async pageTextLayer() {
      document.reads += 1
      return {
        textContent: {
          items: runs.map(run => ({
            str: run.str,
            dir: 'ltr',
            transform: [1, 0, 0, run.scale ?? 1, run.x ?? 10, run.y],
            width: run.width,
            height: run.height ?? 8,
            fontName: 'fake',
            hasEOL: run.hasEOL ?? true,
          })),
          styles: options.styles ?? { fake: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
          lang: null,
        },
        viewport: new Viewport({ width: 816, height: options.viewportHeight ?? 1056, scale: PDF_PAGE_SCALE, rotation: options.rotation ?? 0 }) as PageViewport,
      }
    },
    async destroy() { return undefined },
  }
  return document
}

/** A document double whose single run reproduces (or misses) the page text, counting its reads. */
function documentWith(reproduce: boolean, rotation = 0): PdfDocument & { reads: number } {
  return documentWithRuns([{ str: reproduce ? 'Alpha beta' : 'Other text', y: 200, width: 60 }], { rotation })
}

/** A raster pixel of one ground, channels straight-alpha 0–255 as a canvas reports them. */
function ground(r: number, g: number, b: number, a = 255): RasterPixel {
  return { r, g, b, a }
}

/** The page's paper where it paints a white background, and its ground where it paints nothing. */
const PAPER = ground(255, 255, 255)
/** Ordinary dark source ink. */
const INK = ground(32, 32, 32)
/** An unpainted sampler pixel, which cannot prove an opaque ground for an RGB patch. */
const CLEAR = ground(0, 0, 0, 0)
/** A figure's fill, and the rule a table paints across a row. */
const BROWN = ground(139, 69, 19)
const RULE = ground(96, 96, 96)

/** Side, in raster pixels, of the image double's page: larger than any page the fixtures draw on. */
const RASTER_SIDE = 4000

/** One raster as the image double hands it over: the ground it paints, and whether its decode waits. */
interface RasterFixture {
  readonly paint: (x: number, y: number) => RasterPixel
  readonly wait: boolean
}

/** The rasters the image double decodes, by the data URL a page's image carries. */
const RASTERS = new Map<string, RasterFixture>()

/** Decodes the image double is holding back, released by the case that drives them. */
const heldDecodes: (() => void)[] = []

/**
 * An image double: it decodes the raster its data URL names, and nothing else.
 *
 * A decode that a case holds back stands for a page image the browser has not finished with, which is the
 * window in which the layer must cover nothing.
 */
class RasterImage {
  onload: (() => void) | undefined
  onerror: (() => void) | undefined
  naturalWidth = 0
  naturalHeight = 0
  pixels: ((x: number, y: number) => RasterPixel) | undefined
  set src(value: string) {
    const raster = RASTERS.get(value)
    if (raster === undefined) {
      this.onerror?.()
      return
    }
    const decode = (): void => {
      this.pixels = raster.paint
      this.naturalWidth = RASTER_SIDE
      this.naturalHeight = RASTER_SIDE
      this.onload?.()
    }
    if (raster.wait) heldDecodes.push(decode)
    else decode()
  }
}

/**
 * A 2D context over the image it was drawn with: the ground probe reads come back from the raster itself.
 *
 * The layer measures its copy in the same context it first obtained, so this one measures too, at half an em
 * per character over a font box of one em — narrower than the em the fitter reserves, which keeps a line the
 * layout placed inside its box.
 * @returns the context, standing in for the page's canvas.
 */
function rasterContext(): CanvasRenderingContext2D {
  let pixels: ((x: number, y: number) => RasterPixel) | undefined
  const context = {
    font: '',
    measureText(this: { font: string }, text: string): {
      readonly width: number
      readonly fontBoundingBoxAscent: number
      readonly fontBoundingBoxDescent: number
      readonly actualBoundingBoxAscent: number
      readonly actualBoundingBoxDescent: number
    } {
      const size = Number(/^([\d.]+)px /.exec(this.font)?.[1] ?? '0')
      return {
        width: text.length * size * 0.5,
        fontBoundingBoxAscent: size * 0.8,
        fontBoundingBoxDescent: size * 0.2,
        actualBoundingBoxAscent: size * 0.5,
        actualBoundingBoxDescent: size * 0.2,
      }
    },
    drawImage(image: RasterImage): void { pixels = image.pixels },
    getImageData(x: number, y: number, width: number, height: number): { readonly data: Uint8ClampedArray } {
      const data = new Uint8ClampedArray(width * height * 4)
      for (let row = 0; row < height; row += 1) {
        for (let column = 0; column < width; column += 1) {
          const pixel = pixels?.(x + column, y + row) ?? CLEAR
          const at = (row * width + column) * 4
          data[at] = pixel.r
          data[at + 1] = pixel.g
          data[at + 2] = pixel.b
          data[at + 3] = pixel.a
        }
      }
      return { data }
    },
  }
  return context as unknown as CanvasRenderingContext2D
}

/**
 * Let the cards read their page image: a canvas this page can name, and a context that answers from the raster
 * it was drawn with.
 */
function stubRasterCanvas(): void {
  vi.stubGlobal('CanvasRenderingContext2D', class {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => rasterContext())
}

/**
 * A document double whose single page rasterizes to the ground this case paints.
 * @param key - name of the raster in the image double's table.
 * @param paint - the ground the page's raster holds at one pixel.
 * @param wait - whether the decode waits for the case to release it.
 * @returns the document.
 */
function documentOverRaster(key: string, paint: (x: number, y: number) => RasterPixel, wait = false): PdfDocument {
  const url = `data:image/png;base64,${key}`
  RASTERS.set(url, { paint, wait })
  // The page reports a face's own box around the baseline, as a producer's style table does, so its line boxes
  // are tall enough to carry a probe at each corner.
  const body = documentWithRuns([{ str: 'Alpha beta', y: 200, width: 60 }], {
    styles: { fake: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
  })
  return { ...body, async renderPage() { return { image: url, width: 816, height: 1056 } } }
}

let wordRasterSequence = 0

/** A real-scale text line whose raster paints the supplied pixels. */
async function documentWithWordRaster(paint: (x: number, y: number) => RasterPixel): Promise<{
  readonly document: PdfDocument
  readonly line: UnitLine
  readonly glyph: PageRect
}> {
  const body = documentWithRuns([{ str: 'Alpha beta', y: 200, width: 60, scale: 8 }], {
    styles: { fake: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
    viewportHeight: 1056 * PDF_PAGE_SCALE,
  })
  const page = PAGES[0]
  if (page === undefined) throw new Error('fixture page missing')
  const read = await readPageItems(body, page)
  if (read === undefined) throw new Error('fixture geometry missing')
  const line = pageBlocksResult({ ...read, units: [{ id: 'page-1-block-1', start: 0, end: 10 }] }).blocks.get('page-1-block-1')?.lines[0]
  const glyph = line?.glyphBoxes?.[0]
  if (line === undefined || glyph === undefined) throw new Error('fixture line missing')
  const url = `data:image/png;base64,word-raster-${String(++wordRasterSequence)}`
  RASTERS.set(url, { paint, wait: false })
  return { document: { ...body, async renderPage() { return { image: url, width: 816, height: 1056 } } }, line, glyph }
}

/**
 * Make a page rasterize: the observer reports the card as being in view, and the case waits for its image.
 * @param container - the rendered reading body.
 * @returns the page's image element, once the card has drawn it.
 */
async function showRaster(container: HTMLElement): Promise<HTMLImageElement> {
  const card = container.querySelector<HTMLElement>('[data-bq-pdf-page="1"]') as HTMLElement
  act(() => { ManualIntersectionObserver.last?.show(card, true) })
  return waitFor(() => {
    const found = card.querySelector<HTMLImageElement>('img.bq-pdf-image')
    expect(found).not.toBeNull()
    return found as HTMLImageElement
  })
}

/** An IntersectionObserver double a case fires by hand, for a page card that must rasterize. */
class ManualIntersectionObserver {
  static last: ManualIntersectionObserver | undefined
  readonly callback: (entries: IntersectionObserverEntry[]) => void
  constructor(callback: (entries: IntersectionObserverEntry[]) => void) {
    this.callback = callback
    ManualIntersectionObserver.last = this
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] { return [] }
  show(target: Element, isIntersecting: boolean): void {
    this.callback([{
      target,
      intersectionRatio: isIntersecting ? 1 : 0,
      boundingClientRect: target.getBoundingClientRect(),
      intersectionRect: target.getBoundingClientRect(),
      isIntersecting,
      rootBounds: null,
      time: 0,
    }])
  }
}

/** An IntersectionObserver double: jsdom has none, and the reader needs one to enter live mode. */
class InertIntersectionObserver {
  readonly callback: (entries: IntersectionObserverEntry[]) => void
  constructor(callback: (entries: IntersectionObserverEntry[]) => void) { this.callback = callback }
  observe(target: Element, _options?: IntersectionObserverInit): void {
    const rect = target.getBoundingClientRect()
    this.callback([{ target, intersectionRatio: 1, boundingClientRect: rect, intersectionRect: rect, isIntersecting: true, rootBounds: null, time: 0 }])
  }
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] { return [] }
}

const SOURCE: InPlaceSource = {
  unitsOf: (): readonly { id: string; status: 'missing' | 'failed' | 'ready'; text?: string }[] => [
    { id: 'page-1-block-1', status: 'ready', text: '第一段' },
  ],
  rangesOf: () => [{ id: 'page-1-block-1', start: 0, end: 10 }],
}

/** One page's units and the ranges one plan of them covers. */
function sourceWith(ranges: readonly { readonly id: string; readonly start: number; readonly end: number }[]): InPlaceSource {
  return {
    unitsOf: () => [{ id: 'page-1-block-1', status: 'ready', text: '第一段' }],
    rangesOf: () => ranges,
  }
}

/** The box a block draws itself at, as the layer reports it. */
function rectOf(block: Element | null): { x: number; y: number; width: number; height: number } {
  const parts = (block?.getAttribute('data-bq-rect') ?? '').split(',').map(Number)
  return { x: parts[0] ?? 0, y: parts[1] ?? 0, width: parts[2] ?? 0, height: parts[3] ?? 0 }
}

function Harness({ pages, document, inplace }: {
  readonly pages: readonly PdfContentPage[]
  readonly document: PdfDocument
  readonly inplace?: InPlaceSource
}): ReactNode {
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const reader = usePdfReader({ pages, bodyRef, selectionActive: false })
  useEffect(() => {
    if (reader?.mode === 'live') reader.setTextLayer(false)
  }, [reader?.mode])
  return (
    <div ref={bodyRef} data-bq-reading-body="">
      {reader !== undefined && <PdfPages pages={pages} reader={reader} inplace={inplace} t={translate} />}
    </div>
  )
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
  // The cards read the ground of a page they rasterize from that page's own image.
  vi.stubGlobal('Image', RasterImage)
  stubRasterCanvas()
  RASTERS.set('data:image/png;base64,paper', { paint: () => PAPER, wait: false })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  RASTERS.clear()
  heldDecodes.length = 0
  ManualIntersectionObserver.last = undefined
  cleanup()
})

describe('in-place layer over the page cards', () => {
  it('draws the translation inside the page card at the block rectangle', async () => {
    const document = documentWith(true)
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)

    const block = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-pdf-page="1"] [data-bq-inplace-block="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    // The card is the page's own; the layer is drawn inside its surface, at the paragraph's rectangle.
    expect(block?.closest('[data-bq-pdf-page]')?.getAttribute('data-bq-pdf-page')).toBe('1')
    expect(block?.getAttribute('data-bq-rect')).toMatch(/^[\d.]+,[\d.]+,[\d.]+,[\d.]+$/)
    expect(block?.getAttribute('data-bq-unit')).toBe('page-1-block-1')
    expect(block?.textContent).toBe('第一段')
    expect(block?.querySelectorAll('[data-bq-inplace-patch]').length).toBe(1)
  })

  it('projection: translated and original units stay in source order', async () => {
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'Alpha beta\nGamma delta\nEpsilon zeta' }]
    const document = documentWithRuns([
      { str: 'Alpha beta', y: 300, width: 60 },
      { str: 'Gamma delta', y: 260, width: 65 },
      { str: 'Epsilon zeta', y: 220, width: 70 },
    ])
    const source: InPlaceSource = {
      unitsOf: () => [
        { id: 'page-1-block-1', status: 'ready', text: '第一段' },
        { id: 'page-1-block-2', status: 'missing' },
        { id: 'page-1-block-3', status: 'ready', text: '第三段' },
      ],
      rangesOf: () => [
        { id: 'page-1-block-1', start: 0, end: 10 },
        { id: 'page-1-block-2', start: 11, end: 22 },
        { id: 'page-1-block-3', start: 23, end: 35 },
      ],
    }
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={source} />)

    await waitFor(() => { expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(2) })
    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent).toBe('第一段\nGamma delta\n第三段')
    expect(inplaceProjection('First\nMiddle\nLast', [
      { id: 'first', start: 0, end: 5, placed: true },
      { id: 'middle', start: 6, end: 12, placed: false },
      { id: 'last', start: 13, end: 17, placed: true },
    ])).toEqual([
      { kind: 'unit', id: 'first', start: 0, end: 5 },
      { kind: 'source', text: '\n', start: 5 },
      { kind: 'source', text: 'Middle', start: 6 },
      { kind: 'unit', id: 'middle', start: 6, end: 12 },
      { kind: 'source', text: '\n', start: 12 },
      { kind: 'unit', id: 'last', start: 13, end: 17 },
    ])
    expect(inplaceProjection('ABCDEFGH', [
      { id: 'late', start: 5, end: 8, placed: true },
      { id: 'early', start: 0, end: 3, placed: true },
    ])).toEqual([
      { kind: 'unit', id: 'early', start: 0, end: 3 },
      { kind: 'source', text: 'DE', start: 3 },
      { kind: 'unit', id: 'late', start: 5, end: 8 },
    ])
    expect(inplaceProjection('ABCDEFGH', [
      { id: 'first', start: 0, end: 5, placed: false },
      { id: 'tail', start: 3, end: 8, placed: false },
    ])).toEqual([
      { kind: 'source', text: 'ABCDE', start: 0 },
      { kind: 'unit', id: 'first', start: 0, end: 5 },
      { kind: 'source', text: 'FGH', start: 5 },
      { kind: 'unit', id: 'tail', start: 5, end: 8 },
    ])
  })

  it('reads one page\'s text once, even when a translation revision re-renders the cards', async () => {
    const document = documentWith(true)
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')).not.toBeNull() })

    // A revision arrives: the layer's source is a new object, the document and page are not.
    ui.rerender(<Harness pages={PAGES} document={document} inplace={{ ...SOURCE }} />)
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')).not.toBeNull() })
    expect(document.reads).toBe(1)
  })

  it('renders one text mask per page quality and reuses it across range revisions', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    const maskUrl = 'data:image/png;base64,cached-text-mask'
    RASTERS.set(maskUrl, { paint: () => CLEAR, wait: false })
    const renderPage = vi.fn(async (_pageNumber: number, _scale?: number) => ({ image: 'data:image/png;base64,paper', width: 816, height: 1056 }))
    const renderTextMask = vi.fn(async (_pageNumber: number, _scale?: number) => maskUrl)
    const document = { ...documentWith(true), renderPage, renderTextMask }
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    expect(renderTextMask).not.toHaveBeenCalled()

    await showRaster(ui.container)
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    expect(renderTextMask).toHaveBeenCalledTimes(1)
    expect(renderTextMask.mock.calls[0]?.[0]).toBe(1)
    expect(renderTextMask.mock.calls[0]?.[1]).toBe(renderPage.mock.calls[0]?.[1])

    ui.rerender(<Harness pages={PAGES} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 3 }])} />)
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    expect(renderTextMask).toHaveBeenCalledTimes(1)
  })

  it('does not render a text mask without a translation layer', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    const renderTextMask = vi.fn(async () => 'data:image/png;base64,unused-text-mask')
    const document = { ...documentWith(true), renderTextMask }
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} />)

    await showRaster(ui.container)
    await waitFor(() => { expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta') })
    expect(renderTextMask).not.toHaveBeenCalled()
  })

  it('in-place geometry: changing text in the same document re-reads and moves the patch', async () => {
    const runs: Run[] = [{ str: 'Old', x: 10, y: 200, width: 20 }]
    const document = documentWithRuns(runs)
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'Old' }]
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 3 }])} />)
    const first = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    const oldRect = rectOf(first)

    runs[0] = { str: 'New', x: 100, y: 200, width: 20 }
    const replacement: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'New' }]
    retainPdfDocument(replacement, document, new AbortController().signal)
    ui.rerender(<Harness pages={replacement} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 3 }])} />)

    await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')
      expect(found).not.toBeNull()
      expect(rectOf(found).x).toBeGreaterThan(oldRect.x + 50)
    })
    expect(document.reads).toBe(2)
    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent).not.toContain('Old')
  })

  it('in-place geometry: a new page object with the same text re-reads moved runs', async () => {
    const runs: Run[] = [{ str: 'Same', x: 10, y: 200, width: 40 }]
    const document = documentWithRuns(runs)
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'Same' }]
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 4 }])} />)
    const first = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    const oldRect = rectOf(first)

    runs[0] = { str: 'Same', x: 100, y: 200, width: 40 }
    const replacement: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'Same' }]
    retainPdfDocument(replacement, document, new AbortController().signal)
    ui.rerender(<Harness pages={replacement} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 4 }])} />)

    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')
      expect(found).not.toBeNull()
      expect(rectOf(found).x).toBeGreaterThan(oldRect.x + 50)
    })
    expect(document.reads).toBe(2)
  })

  it('keeps the original and marks every paragraph on a rotated page, where no upright box exists', async () => {
    const document = documentWith(true, 90)
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)

    await waitFor(() => {
      expect(ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')).not.toBeNull()
    })
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta')
  })

  it('keeps the original and marks every paragraph when the runs do not reproduce the extraction', async () => {
    const document = documentWith(false)
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)

    await waitFor(() => {
      expect(ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')).not.toBeNull()
    })
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')?.getAttribute('data-bq-mark'))
      .toBe(interactionZh['translation.pendingMark'])
  })

  it('plan-change geometry: a new range set re-derives the page blocks', async () => {
    // Two lines of one page: a unit over the first line only, then the same unit over both.
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'Alpha beta\nGamma delta' }]
    const document = documentWithRuns([
      { str: 'Alpha beta', y: 300, width: 60 },
      { str: 'Gamma delta', y: 260, width: 65 },
    ])
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 10 }])} />)

    const oneLine = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    // The unit covers the first line: one patch, the height of that line's box plus its anti-alias pad,
    // and the one-device-row allowance the bottom edge carries past the pad.
    expect(oneLine?.querySelectorAll('[data-bq-inplace-patch]').length).toBe(1)
    const before = rectOf(oneLine)
    expect(before.height).toBeCloseTo(1.87, 2)

    // The plan changes — the unit now covers both lines — while the document and the page stay the same.
    // The blocks are derived again from the same runs: the previous plan's boxes are not reused. Its range
    // ends at the second line's own end, as a plan's does: a unit that stops inside a run keeps its original
    // instead of getting a block.
    ui.rerender(<Harness pages={pages} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 22 }])} />)
    // The first frame of the new plan carries neither the old boxes nor the old projection.
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta\nGamma delta')
    const twoLines = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')
      expect(found?.querySelectorAll('[data-bq-inplace-patch]').length).toBe(2)
      return found
    })
    const after = rectOf(twoLines)
    expect(after.height).toBeCloseTo(55.2, 2)
    expect(after.height).toBeGreaterThan(before.height)
    // The page's runs were still read once: what repeated was the block derivation, not the extraction.
    expect(document.reads).toBe(1)
  })

  it('in-place projection: a whitespace-only slot keeps the whole unit original', async () => {
    const text = 'one\ntwo\nthree\nfour'
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text }]
    const document = documentWithRuns([
      { str: 'one', y: 500, width: 60 },
      { str: 'two', y: 480, width: 60 },
      { str: 'three', y: 460, width: 60 },
      { str: 'four', y: 440, width: 60 },
    ])
    const source: InPlaceSource = {
      unitsOf: () => [{ id: 'page-1-block-1', status: 'ready', text: '甲  乙' }],
      rangesOf: () => [{ id: 'page-1-block-1', start: 0, end: text.length }],
    }
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={source} />)
    await waitFor(() => {
      expect(ui.container.querySelector('[data-bq-inplace-block]') !== null
        || ui.container.querySelector('[data-bq-inplace-waiting]') !== null).toBe(true)
    })
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('[data-bq-inplace-waiting]')?.getAttribute('data-bq-mark'))
      .toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent).toBe('one\ntwo\nthree\nfour')
  })

  it('in-place projection: a zero-width whitespace-only slot keeps the whole unit original', async () => {
    const source: InPlaceSource = {
      unitsOf: () => [{ id: 'page-1-block-1', status: 'ready', text: '\u200B\u200B' }],
      rangesOf: () => [{ id: 'page-1-block-1', start: 0, end: 10 }],
    }
    const document = documentWith(true)
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={source} />)
    await waitFor(() => {
      expect(ui.container.querySelector('[data-bq-inplace-block]') !== null
        || ui.container.querySelector('[data-bq-inplace-waiting]') !== null).toBe(true)
    })
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('[data-bq-inplace-waiting]')?.getAttribute('data-bq-mark'))
      .toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta')
  })

  it('in-place projection: a zero-width whitespace-only slot made of variation selectors keeps the original', async () => {
    const source: InPlaceSource = {
      unitsOf: () => [{ id: 'page-1-block-1', status: 'ready', text: '\uFE0F\uFE0F' }],
      rangesOf: () => [{ id: 'page-1-block-1', start: 0, end: 10 }],
    }
    const document = documentWith(true)
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={source} />)
    await waitFor(() => {
      expect(ui.container.querySelector('[data-bq-inplace-waiting]') !== null).toBe(true)
    })
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta')
  })

  it('in-place geometry: explicit line ends stay separate at small type sizes', async () => {
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'A\nB' }]
    const document = documentWithRuns([
      { str: 'A', y: 200, width: 10, height: 1 },
      { str: 'B', y: 199, width: 10, height: 1 },
    ])
    const source: InPlaceSource = {
      unitsOf: () => [{ id: 'page-1-block-1', status: 'ready', text: '甲乙' }],
      rangesOf: () => [{ id: 'page-1-block-1', start: 0, end: 3 }],
    }
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={source} />)
    const block = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    expect(block?.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(2)
    expect([...(block?.querySelectorAll('.bq-inplace-line') ?? [])].map(line => line.textContent)).toEqual(['甲', '乙'])
  })

  it('in-place projection: only the drawn line ranges leave the source text', async () => {
    // A running head in the top margin, two body lines the unit fills, a figure label too narrow for a slot,
    // and the page's printed folio in the bottom margin. The unit spans the two body lines alone: the plan
    // keeps both margins and the label out of it, so the unit is placeable.
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'Running head\nBody one\nBody one again\n·\n7' }]
    const document = documentWithRuns([
      { str: 'Running head', y: 770, width: 60 },
      { str: 'Body one', y: 300, width: 80 },
      { str: 'Body one again', y: 280, width: 100 },
      { str: '·', y: 250, width: 0.5 },
      { str: '7', y: 30, width: 8 },
    ])
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 13, end: 36 }])} />)

    await waitFor(() => {
      expect(ui.container.querySelectorAll('[data-bq-inplace-patch]').length).toBe(2)
    })
    // The layer paints the two body lines, so exactly those characters leave the projection. The margins and
    // the narrow label are never painted over: they keep their original text, and stay quotable.
    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent).toBe('Running head\n第一段\n·\n7')
    const body = ui.container.querySelector('[data-bq-reading-body]')
    expect(body?.textContent).not.toContain('Body one')
    expect(body?.textContent).toContain('第一段')
    expect(body?.textContent).toContain('·')
    expect(body?.textContent).toContain('7')
  })

  it('in-place projection: a unit holding a line too narrow for a slot keeps the whole page text', async () => {
    // The same page with the unit stretched over the figure label. The label's line cannot hold a translated
    // character, so the unit has no block at all: no patch is drawn, no range leaves the projection, and the
    // original words stay readable beside the paragraph's mark.
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'Running head\nBody one\nBody one again\n·\n7' }]
    const document = documentWithRuns([
      { str: 'Running head', y: 770, width: 60 },
      { str: 'Body one', y: 300, width: 80 },
      { str: 'Body one again', y: 280, width: 100 },
      { str: '·', y: 250, width: 0.5 },
      { str: '7', y: 30, width: 8 },
    ])
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 13, end: 38 }])} />)

    const waiting = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    expect(waiting?.getAttribute('data-bq-mark')).toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent)
      .toBe('Running head\nBody one\nBody one again\n·\n7')
  })

  it('in-place safety: a rejected narrow unit keeps its overlapping neighbour original', async () => {
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'A\nB' }]
    const document = documentWithRuns([
      { str: 'A', x: 10, y: 150, width: 0.75, scale: 7.5 },
      { str: 'B', x: 10, y: 146.25, width: 45, scale: 7.5 },
    ], { viewportHeight: 300 })
    const source: InPlaceSource = {
      unitsOf: () => [{ id: 'u1', status: 'ready', text: '甲' }, { id: 'u2', status: 'ready', text: '乙' }],
      rangesOf: () => [{ id: 'u1', start: 0, end: 1 }, { id: 'u2', start: 2, end: 3 }],
    }
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={source} />)
    await waitFor(() => {
      expect(ui.container.querySelector('[data-bq-inplace-block]') !== null
        || ui.container.querySelectorAll('[data-bq-inplace-waiting]').length === 2).toBe(true)
    })
    expect(ui.container.querySelectorAll('[data-bq-inplace-block]')).toHaveLength(0)
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect([...ui.container.querySelectorAll('[data-bq-inplace-waiting]')].map(mark => mark.getAttribute('data-bq-mark')))
      .toEqual([interactionZh['translation.blockedMark'], interactionZh['translation.blockedMark']])
    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent).toBe('A\nB')
  })

  it('in-place projection: a truncated unit keeps the untranslated tail of its line', async () => {
    // A plan caps a paragraph at 8000 characters while the page sets it as a single line of 8050: the unit
    // ends 50 characters inside that line. Its block would cover the whole line, so drawing it would delete
    // those 50 characters from the projection without ever translating them.
    const text = 'word '.repeat(1610)
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text }]
    const document = documentWithRuns([{ str: text, y: 200, width: 8050 }])
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 8000 }])} />)

    const waiting = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    expect(waiting?.getAttribute('data-bq-mark')).toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    // The line the unit cannot cover whole keeps every character, its untranslated tail included.
    const plain = ui.container.querySelector('[data-bq-reading-body]')?.textContent ?? ''
    expect(plain).toHaveLength(8050)
    expect(plain.slice(8000)).toBe('word '.repeat(10))
  })

  it('keeps the original and marks a page whose body is one row of two cells', async () => {
    // The page's own body is one line set as two cells across a gutter — a one-row table. There is no single
    // column to pour down, so the card refuses the page as a whole: the complex mark stands at its corner, no
    // patch covers a cell, and both cells stay readable and quotable.
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: 'Left cellRight cell' }]
    const document = documentWithRuns([
      { str: 'Left cell', x: 10, y: 300, width: 60, hasEOL: false },
      { str: 'Right cell', x: 120, y: 300, width: 60 },
    ])
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 9 }])} />)

    const mark = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-waiting]')
      expect(found).not.toBeNull()
      return found
    })
    expect(mark?.getAttribute('data-bq-mark')).toBe(interactionZh['translation.complexMark'])
    expect(mark?.getAttribute('data-bq-inplace-waiting')).toBe('')
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Left cellRight cell')
  })

  it('items: a new page object with the same text re-reads moved runs', async () => {
    const runs: Run[] = [{ str: 'Same', x: 10, y: 200, width: 40 }]
    const document = documentWithRuns(runs)
    const page: PdfContentPage = { kind: 'text', pageNumber: 1, text: 'Same' }
    const first = await readPageItems(document, page)
    runs[0] = { str: 'Same', x: 100, y: 200, width: 40 }
    const second = await readPageItems(document, { ...page })
    expect(second).not.toBe(first)
    expect(second?.items[0]?.transform?.[4]).toBeCloseTo(100 * PDF_PAGE_SCALE)
  })

  it('items: a run keeps the font family its style reports', async () => {
    const document = documentWithRuns([{ str: 'Alpha beta', y: 200, width: 60 }], {
      styles: { fake: { fontFamily: 'Cormorant Garamond', ascent: 0.7, descent: -0.2, vertical: false } },
    })
    const page: PdfContentPage = { kind: 'text', pageNumber: 1, text: 'Alpha beta' }
    const read = await readPageItems(document, page)
    // The face is passed through as the producer names it: the layer sets a translation in its line's face.
    expect(read?.items.map(item => item.fontFamily)).toEqual(['Cormorant Garamond'])
  })

  it('items: a rotated run keeps the whole page original', async () => {
    const document: PdfDocument = {
      ...documentWithRuns([{ str: 'Alpha beta', y: 200, width: 60 }]),
      async pageTextLayer() {
        return {
          textContent: {
            items: [{ str: 'Alpha beta', dir: 'ltr', transform: [0, 1, -1, 0, 50, 50], width: 60, height: 10, fontName: 'fake', hasEOL: true }],
            styles: {},
            lang: null,
          },
          viewport: new Viewport({ width: 816, height: 1056, rotation: 0 }) as PageViewport,
        }
      },
    }
    const page = PAGES[0]
    if (page === undefined) throw new Error('fixture page missing')
    expect(await readPageItems(document, page)).toBeUndefined()
  })

  it('background: a paragraph standing on one color is drawn with that color', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    const document = documentOverRaster('solid', () => BROWN)
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)

    // The page's own pixels land first: the card reads the ground it is about to cover.
    await showRaster(ui.container)
    const patch = await waitFor(() => {
      const found = ui.container.querySelector<HTMLElement>('[data-bq-inplace-patch]')
      expect(found).not.toBeNull()
      return found as HTMLElement
    })
    // The line box stands on the figure's fill, so the patch repaints that fill rather than the card's paper.
    expect(patch.style.background).toBe('rgb(139, 69, 19)')
    expect(ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')?.textContent?.trim()).toBe('第一段')
  })

  it('background: a paragraph standing on painted white keeps the sampled white', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    const document = documentOverRaster('paper', () => PAPER)
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)

    await showRaster(ui.container)
    const patch = await waitFor(() => {
      const found = ui.container.querySelector<HTMLElement>('[data-bq-inplace-patch]')
      expect(found).not.toBeNull()
      return found as HTMLElement
    })
    expect(patch.style.background).toBe('rgb(255, 255, 255)')
  })

  it('background: a filled graphic inside the source words covers nothing', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    const body = documentWithRuns([{ str: 'Alpha beta', y: 200, width: 60 }], {
      styles: { fake: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
    })
    const page = PAGES[0]
    if (page === undefined) throw new Error('fixture page missing')
    const read = await readPageItems(body, page)
    if (read === undefined) throw new Error('fixture geometry missing')
    const line = pageBlocksResult({ ...read, units: [{ id: 'page-1-block-1', start: 0, end: 10 }] }).blocks.get('page-1-block-1')?.lines[0]
    const glyph = line?.glyphBoxes?.[0]
    if (glyph === undefined) throw new Error('fixture glyph missing')
    const left = Math.floor(glyph.x + glyph.width / 4)
    const top = Math.floor(glyph.y + glyph.height / 4)
    const right = Math.ceil(glyph.x + (glyph.width * 3) / 4)
    const bottom = Math.ceil(glyph.y + (glyph.height * 3) / 4)
    const url = 'data:image/png;base64,word-graphic'
    RASTERS.set(url, {
      paint: (x, y) => (x >= left && x < right && y >= top && y < bottom ? ground(220, 20, 20) : PAPER),
      wait: false,
    })
    const document = { ...body, async renderPage() { return { image: url, width: 816, height: 1056 } } }
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    await showRaster(ui.container)
    await waitFor(() => {
      expect(ui.container.querySelector('[data-bq-inplace-block]') !== null
        || ui.container.querySelector('[data-bq-inplace-waiting]') !== null).toBe(true)
    })
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('[data-bq-inplace-waiting]')?.getAttribute('data-bq-mark'))
      .toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta')
  })

  it('background: a chromatic slender vertical bar inside the source words covers nothing', async () => {
    const { document, glyph } = await documentWithWordRaster((x, y) => {
      const left = Math.floor(glyph.x + glyph.width / 2)
      const top = Math.floor(glyph.y + 2)
      return x >= left && x < left + 2 && y >= top && y < top + 26 ? ground(220, 20, 20) : PAPER
    })
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    await showRaster(ui.container)
    const waiting = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    expect(waiting?.getAttribute('data-bq-mark')).toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta')
  })

  it('background: a one-pixel chromatic vertical graphic inside the source words covers nothing', async () => {
    const { document, glyph } = await documentWithWordRaster((x, y) => {
      const left = Math.floor(glyph.x + glyph.width / 2)
      const top = Math.floor(glyph.y + 4)
      return x === left && y >= top && y < top + 13 ? ground(220, 20, 20) : PAPER
    })
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    await showRaster(ui.container)
    const waiting = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    expect(waiting?.getAttribute('data-bq-mark')).toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
  })

  it('background: a single Han source line does not exempt an added solid graphic', async () => {
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: '一' }]
    const body = documentWithRuns([{ str: '一', x: 10, y: 200, width: 20, height: 20, scale: 8 }], {
      styles: { fake: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
      viewportHeight: 1056 * PDF_PAGE_SCALE,
    })
    const read = await readPageItems(body, pages[0] as PdfContentPage)
    if (read === undefined) throw new Error('fixture geometry missing')
    const glyph = pageBlocksResult({ ...read, units: [{ id: 'page-1-block-1', start: 0, end: 1 }] })
      .blocks.get('page-1-block-1')?.lines[0]?.glyphBoxes?.[0]
    if (glyph === undefined) throw new Error('fixture glyph missing')
    const left = Math.floor(glyph.x + glyph.width / 2)
    const top = Math.floor(glyph.y + glyph.height / 2)
    const url = 'data:image/png;base64,han-added-graphic'
    RASTERS.set(url, {
      paint: (x, y) => (x >= left && x < left + 3 && y >= top && y < top + 3 ? ground(220, 20, 20) : PAPER),
      wait: false,
    })
    const document = { ...body, async renderPage() { return { image: url, width: 816, height: 1056 } } }
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 1 }])} />)
    await showRaster(ui.container)
    const waiting = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    expect(waiting?.getAttribute('data-bq-mark')).toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('一')
  })

  it('background: a single glyph source line does not exempt an added striped component', async () => {
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: '@' }]
    const body = documentWithRuns([{ str: '@', x: 10, y: 200, width: 60, height: 20, scale: 8 }], {
      styles: { fake: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
      viewportHeight: 1056 * PDF_PAGE_SCALE,
    })
    const read = await readPageItems(body, pages[0] as PdfContentPage)
    if (read === undefined) throw new Error('fixture geometry missing')
    const glyph = pageBlocksResult({ ...read, units: [{ id: 'page-1-block-1', start: 0, end: 1 }] })
      .blocks.get('page-1-block-1')?.lines[0]?.glyphBoxes?.[0]
    if (glyph === undefined) throw new Error('fixture glyph missing')
    const centerX = glyph.x + glyph.width / 2
    const centerY = glyph.y + glyph.height / 2
    const url = 'data:image/png;base64,single-glyph-added-stripes'
    RASTERS.set(url, {
      paint: (x, y) => {
        const distance = (x - centerX) ** 2 + (y - centerY) ** 2
        if (distance <= 144 && distance >= 49) return INK
        if (x >= centerX + 15 && x < centerX + 23 && y >= centerY - 4 && y < centerY + 4) {
          return ground((x - centerX - 15) % 2 === 0 ? 220 : 20, 20, (x - centerX - 15) % 2 === 0 ? 20 : 220)
        }
        return PAPER
      },
      wait: false,
    })
    const document = { ...body, async renderPage() { return { image: url, width: 816, height: 1056 } } }
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 1 }])} />)
    await showRaster(ui.container)
    const waiting = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    expect(waiting?.getAttribute('data-bq-mark')).toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('@')
  })

  it('background: a production text mask keeps an attached graphic visible', async () => {
    const pages: readonly PdfContentPage[] = [{ kind: 'text', pageNumber: 1, text: '@' }]
    const body = documentWithRuns([{ str: '@', x: 10, y: 200, width: 60, height: 20, scale: 8 }], {
      styles: { fake: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
      viewportHeight: 1056 * PDF_PAGE_SCALE,
    })
    const read = await readPageItems(body, pages[0] as PdfContentPage)
    if (read === undefined) throw new Error('fixture geometry missing')
    const glyph = pageBlocksResult({ ...read, units: [{ id: 'page-1-block-1', start: 0, end: 1 }] })
      .blocks.get('page-1-block-1')?.lines[0]?.glyphBoxes?.[0]
    if (glyph === undefined) throw new Error('fixture glyph missing')
    const centerX = glyph.x + glyph.width / 2
    const centerY = glyph.y + glyph.height / 2
    const ring = (x: number, y: number): boolean => {
      const distance = (x - centerX) ** 2 + (y - centerY) ** 2
      return distance <= 144 && distance >= 49
    }
    const imageUrl = 'data:image/png;base64,masked-attached-graphic'
    const maskUrl = 'data:image/png;base64,masked-attached-graphic-text'
    RASTERS.set(imageUrl, {
      paint: (x, y) => ring(x, y) || (x >= centerX + 20 && x < centerX + 23 && y >= centerY - 1 && y < centerY + 2) ? INK : PAPER,
      wait: false,
    })
    RASTERS.set(maskUrl, { paint: (x, y) => ring(x, y) ? INK : CLEAR, wait: false })
    const document = {
      ...body,
      async renderPage() { return { image: imageUrl, width: 816, height: 1056 } },
      async renderTextMask() { return maskUrl },
    }
    retainPdfDocument(pages, document, new AbortController().signal)
    const ui = render(<Harness pages={pages} document={document} inplace={sourceWith([{ id: 'page-1-block-1', start: 0, end: 1 }])} />)
    await showRaster(ui.container)
    const waiting = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    expect(waiting?.getAttribute('data-bq-mark')).toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('@')
  })

  it('background: a multicolor graphic inside the source words covers nothing', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    const body = documentWithRuns([{ str: 'Alpha beta', y: 200, width: 60, scale: 8 }], {
      styles: { fake: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
      viewportHeight: 1056 * PDF_PAGE_SCALE,
    })
    const page = PAGES[0]
    if (page === undefined) throw new Error('fixture page missing')
    const read = await readPageItems(body, page)
    if (read === undefined) throw new Error('fixture geometry missing')
    const glyph = pageBlocksResult({ ...read, units: [{ id: 'page-1-block-1', start: 0, end: 10 }] }).blocks.get('page-1-block-1')?.lines[0]?.glyphBoxes?.[0]
    if (glyph === undefined) throw new Error('fixture glyph missing')
    const left = Math.floor(glyph.x + glyph.width / 3)
    const top = Math.floor(glyph.y + glyph.height / 3)
    const url = 'data:image/png;base64,word-checkerboard'
    RASTERS.set(url, {
      paint: (x, y) => x >= left && x < left + 8 && y >= top && y < top + 6
        ? ((x + y) % 2 === 0 ? ground(220, 20, 20) : ground(20, 20, 220))
        : PAPER,
      wait: false,
    })
    const document = { ...body, async renderPage() { return { image: url, width: 816, height: 1056 } } }
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    await showRaster(ui.container)
    await waitFor(() => {
      expect(ui.container.querySelector('[data-bq-inplace-waiting]') !== null).toBe(true)
    })
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta')
  })

  it('background: source text color is sampled and applied', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    const body = documentWithRuns([{ str: 'Alpha beta', y: 200, width: 60, scale: 8 }], {
      styles: { fake: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
      viewportHeight: 1056 * PDF_PAGE_SCALE,
    })
    const page = PAGES[0]
    if (page === undefined) throw new Error('fixture page missing')
    const read = await readPageItems(body, page)
    if (read === undefined) throw new Error('fixture geometry missing')
    const glyph = pageBlocksResult({ ...read, units: [{ id: 'page-1-block-1', start: 0, end: 10 }] }).blocks.get('page-1-block-1')?.lines[0]?.glyphBoxes?.[0]
    if (glyph === undefined) throw new Error('fixture glyph missing')
    const centerX = Math.floor(glyph.x + glyph.width / 2)
    const centerY = Math.floor(glyph.y + glyph.height / 2)
    const url = 'data:image/png;base64,source-text-color'
    RASTERS.set(url, {
      paint: (x, y) => x === centerX && y === centerY ? PAPER : ground(20, 20, 20),
      wait: false,
    })
    const document = { ...body, async renderPage() { return { image: url, width: 816, height: 1056 } } }
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    await showRaster(ui.container)
    const line = await waitFor(() => {
      const found = ui.container.querySelector<HTMLElement>('.bq-inplace-line')
      expect(found).not.toBeNull()
      return found as HTMLElement
    })
    expect(ui.container.querySelector<HTMLElement>('[data-bq-inplace-patch]')?.style.background).toBe('rgb(20, 20, 20)')
    expect(line.style.color).toBe('rgb(255, 255, 255)')
  })

  it('background: a small solid graphic inside the source words covers nothing', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    const { glyph } = await documentWithWordRaster(() => PAPER)
    const left = Math.floor(glyph.x + 2)
    const top = Math.floor(glyph.y + 2)
    const { document } = await documentWithWordRaster((x, y) => (
      x >= left && x < left + 6 && y >= top && y < top + 6 ? ground(220, 20, 20) : PAPER
    ))
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    await showRaster(ui.container)
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace-waiting]') !== null).toBe(true) })
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta')
  })

  it('background: one-dimensional stripes inside the source words cover nothing', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    const { glyph } = await documentWithWordRaster(() => PAPER)
    const left = Math.floor(glyph.x + 2)
    const top = Math.floor(glyph.y + 2)
    const { document } = await documentWithWordRaster((x, y) => (
      x >= left && x < left + 8 && y >= top && y < top + 6
        ? ((x - left) % 2 === 0 ? ground(220, 20, 20) : ground(20, 20, 220))
        : PAPER
    ))
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    await showRaster(ui.container)
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace-waiting]') !== null).toBe(true) })
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
  })

  it('background: a near-ground graphic outside the words covers nothing', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    const { glyph } = await documentWithWordRaster(() => PAPER)
    const left = Math.floor(glyph.x + glyph.width + 2)
    const top = Math.floor(glyph.y + glyph.height / 2)
    const { document } = await documentWithWordRaster((x, y) => (
      x >= left && x < left + 12 && y >= top && y < top + 2 ? ground(245, 245, 245) : PAPER
    ))
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    await showRaster(ui.container)
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace-waiting]') !== null).toBe(true) })
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
  })

  it('background: near-ground source text color is sampled and applied', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    const { glyph } = await documentWithWordRaster(() => PAPER)
    const left = Math.floor(glyph.x + 2)
    const top = Math.floor(glyph.y + 2)
    const { document } = await documentWithWordRaster((x, y) => (
      x >= left && x < left + 12 && y >= top && y < top + 12
      && (x === left + 2 || x === left + 9) ? ground(245, 245, 245) : PAPER
    ))
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    await showRaster(ui.container)
    const line = await waitFor(() => {
      const found = ui.container.querySelector<HTMLElement>('.bq-inplace-line')
      expect(found).not.toBeNull()
      return found as HTMLElement
    })
    expect(line.style.color).toBe('rgb(245, 245, 245)')
  })

  it('background: a translucent raster ground covers nothing', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    const document = documentOverRaster('translucent', () => ground(255, 0, 0, 16))
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
    await showRaster(ui.container)
    const waiting = await waitFor(() => {
      const found = ui.container.querySelector<HTMLElement>('[data-bq-inplace-waiting="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found as HTMLElement
    })
    expect(waiting.getAttribute('data-bq-mark')).toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta')
  })

  for (const where of ['getContext', 'drawImage', 'getImageData'] as const) {
    it(`background: a throwing raster ${where} keeps the source without rejecting`, async () => {
      vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
      const context = rasterContext()
      if (where === 'getContext') {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
          throw new Error(`raster ${where} failed`)
        })
      } else {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context)
        if (where === 'drawImage') {
          context.drawImage = () => { throw new Error('raster drawImage failed') }
        } else {
          context.getImageData = () => { throw new Error('raster getImageData failed') }
        }
      }
      const document = documentOverRaster(`throwing-${where}`, () => PAPER)
      retainPdfDocument(PAGES, document, new AbortController().signal)
      const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)
      await showRaster(ui.container)
      await waitFor(() => {
        expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull()
        expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toContain('Alpha beta')
      })
      expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    })
  }

  it('background: a raster that cannot be decoded covers nothing', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    const body = documentWithRuns([{ str: 'Alpha beta', y: 200, width: 60 }], {
      styles: { fake: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
    })
    const document = {
      ...body,
      async renderPage() { return { image: 'data:image/png;base64,missing', width: 816, height: 1056 } },
    }
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)

    await showRaster(ui.container)
    const waiting = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found as HTMLElement
    })
    expect(waiting.getAttribute('data-bq-mark')).toBe('待译')
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toContain('Alpha beta')
  })

  it('background: a failed page raster keeps the original text and covers nothing', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    const body = documentWithRuns([{ str: 'Alpha beta', y: 200, width: 60 }])
    const document = { ...body, async renderPage() { throw new Error('raster failed') } }
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)

    act(() => { ManualIntersectionObserver.last?.show(ui.container.querySelector('[data-bq-pdf-page="1"]') as HTMLElement, true) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-pdf-page="1"]')?.getAttribute('data-bq-pdf-status')).toBe('failed') })
    expect(ui.container.querySelector('[data-bq-inplace]')).toBeNull()
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta')
    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent).not.toContain('第一段')
  })

  it('background: a paragraph on a ruled ground keeps its original words', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    // The page rules every other row: no corner nook is one ground, so the box the line stands in holds a
    // rule and nothing here may be painted over it.
    const document = documentOverRaster('ruled', (_x, y) => (y % 2 === 0 ? RULE : PAPER))
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)

    await showRaster(ui.container)
    const waiting = await waitFor(() => {
      const found = ui.container.querySelector('[data-bq-inplace-waiting="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    // Nothing covers the rule: the paragraph keeps its words, marked as unsafe to repaint.
    expect(waiting?.getAttribute('data-bq-mark')).toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]')).toHaveLength(0)
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta')
  })

  it('background: a card whose page image has not been read covers nothing', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    stubRasterCanvas()
    // The image lands, but its decode is still running: the ground under the paragraph is unknown.
    const document = documentOverRaster('held', () => BROWN, true)
    retainPdfDocument(PAGES, document, new AbortController().signal)
    const ui = render(<Harness pages={PAGES} document={document} inplace={SOURCE} />)

    await showRaster(ui.container)
    expect(ui.container.querySelector('[data-bq-inplace]')).toBeNull()
    expect(ui.container.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta')

    // The decode completes: the ground is the fill, and only now does the layer cover the line.
    await act(async () => { for (const decode of heldDecodes.splice(0)) decode() })
    const patch = await waitFor(() => {
      const found = ui.container.querySelector<HTMLElement>('[data-bq-inplace-patch]')
      expect(found).not.toBeNull()
      return found as HTMLElement
    })
    expect(patch.style.background).toBe('rgb(139, 69, 19)')
  })
})
