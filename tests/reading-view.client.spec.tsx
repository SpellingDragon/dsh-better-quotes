// @vitest-environment jsdom
/**
 * The reading view panel: a markdown document through `MarkdownText` and a text document verbatim, a
 * failed read reported in place, the path entry, the fragment popup its selection observer opens, and
 * the lineage panel it hosts as an internal right split.
 */
import { useSyncExternalStore, type ReactNode } from 'react'
import { existsSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { bridgeView, type LineageBridgeView } from '../src/client/lineage-bridge.ts'
import { DocumentReadError } from '../src/client/reading/load-document.ts'
import type { ReadingDiscussion } from '../src/client/reading/discussion.ts'
import type { PageViewport } from 'pdfjs-dist'
import type { PdfContentPage } from '../src/client/pdf/pdf-content.ts'
import { retainPdfDocument } from '../src/client/pdf/pdf-live-document.ts'
import type { PdfDocument } from '../src/client/pdf/pdf-runtime.ts'
import { createReadingStore, type ReadingState } from '../src/client/reading/reading-store.ts'
import { readingGeometryKey, restoresGeometry } from '../src/client/reading/ReadingView.tsx'
import { createReadingRequestSource } from '../src/client/reading/request.ts'
import {
  ReadingView,
  type LoadedReadingDocument,
  type QuoteForkRequest,
  type ReadingViewInjected,
  type ReadingViewProps,
} from '../src/client/reading/ReadingView.tsx'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { hookOfSource, lineageHook, translate } from './interaction-fixture.client.ts'
import type { LineageBridge } from '../src/lineage/types.ts'

/** Every markdown render the stub was asked for: its source text and the chrome labels it got. */
const rendered = vi.hoisted(() => ({ markdown: [] as { text: string; labels: MarkdownLabels }[] }))

interface MarkdownLabels {
  readonly code: { readonly copyLabel: string; readonly copiedLabel: string }
  readonly footnotes: string
}

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text, labels }: { text: string; labels: MarkdownLabels }) => {
      rendered.markdown.push({ text, labels })
      return createElement('div', { 'data-markdown': '' }, text)
    },
    Toast: ({ text, actions }: {
      text: string
      actions?: readonly { label: string; onClick: () => void }[]
    }) => createElement(
      'div',
      { 'data-toast': '' },
      createElement('span', null, text),
      ...(actions ?? []).map((action, index) => createElement(
        'button', { key: index, type: 'button', onClick: action.onClick }, action.label,
      )),
    ),
  }
})

beforeEach(() => {
  rendered.markdown.length = 0
  stubWhiteRaster()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.getSelection()?.removeAllRanges()
  cleanup()
})

const MARKDOWN = '# Release notes\n\nSome **bold** fact here.\n'
const PLAIN = '# Not a heading\n\n**not bold**\n'
const ROOT_PATH = '/docs/notes.md'
/** A PDF whose pages render as cards; its text layer anchors the reader's selections. */
const PDF_PATH = '/papers/reading.pdf'
const PDF_PAGES: readonly PdfContentPage[] = [
  { kind: 'text', pageNumber: 1, text: 'Alpha beta\n\nGamma delta' },
  { kind: 'text', pageNumber: 2, text: 'Epsilon zeta\n\nEta theta' },
]
/** The projection those pages produce: page texts joined by one newline. */
const PDF_TEXT = PDF_PAGES.map(page => (page.kind === 'text' ? page.text : '')).join('\n')
/** A plain document a fragment is selected in; `beta` and `gamma` are its two runs of text. */
const FRAGMENT_DOCUMENT = '/docs/plain.txt'
const FRAGMENT_SOURCE = 'Alpha beta gamma'

const SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }

/** Reads the lineage bridge the apply world would hold; answers nothing unless a case says otherwise. */
const NO_LINEAGE: LineageReads = {
  childrenOf: () => [],
  treeOf: () => undefined,
  parentOf: () => undefined,
  measure: () => ({ viewport: { top: 0, left: 0, bottom: 0, right: 0 }, anchors: [] }),
}

type LineageReads = Pick<ReadingViewInjected, 'childrenOf' | 'treeOf' | 'parentOf' | 'measure'>

/** One complete document as the registration hands it back after reading its pages. */
function loaded(path: string, text: string): LoadedReadingDocument {
  const format = path.toLowerCase().endsWith('.md') ? 'markdown' : 'text'
  return { sessionId: SessionId('session-1'), path, text, version: 'v1', contentHash: 'a'.repeat(64), format }
}

/** The same document as a PDF: pages plus the projection their texts join into. */
function loadedPdf(): LoadedReadingDocument {
  return {
    sessionId: SessionId('session-1'),
    path: PDF_PATH,
    text: PDF_TEXT,
    version: 'v1',
    contentHash: 'a'.repeat(64),
    format: 'pdf',
    pages: PDF_PAGES,
  }
}

/** Rasterized image pages: no page ever reports a page size. */
const IMAGE_PAGES: readonly PdfContentPage[] = [
  { kind: 'image', pageNumber: 1, image: 'data:image/png;base64,one' },
  { kind: 'image', pageNumber: 2, image: 'data:image/png;base64,two' },
]

/** The same document as rasterized image pages. */
function loadedImagePdf(): LoadedReadingDocument {
  return {
    sessionId: SessionId('session-1'),
    path: PDF_PATH,
    text: '',
    version: 'v1',
    contentHash: 'a'.repeat(64),
    format: 'pdf',
    pages: IMAGE_PAGES,
  }
}

/** A viewport double carrying the numbers the page cards read. */
class SpecViewport {
  constructor(parameters: object) { Object.assign(this, parameters) }
}

/** A live PDF double: pages as pages, and each page's runs reproducing its extracted text. */
function livePdfDocument(pages: readonly PdfContentPage[] = PDF_PAGES): PdfDocument {
  return {
    numPages: pages.length,
    async getPage() {
      return { getTextContent: async () => ({ items: [] }), cleanup: () => undefined }
    },
    async renderPage() { return { image: 'data:image/png;base64,paper', width: 816, height: 1056 } },
    async pageTextLayer(pageNumber: number) {
      const page = pages[pageNumber - 1]
      const lines = page === undefined || page.kind !== 'text' ? [] : page.text.split('\n')
      const items = lines.map((str, index) => ({
        str, dir: 'ltr', transform: [1, 0, 0, 1, 40, 700 - index * 20],
        width: str.length * 6, height: 10, fontName: 'fake', hasEOL: true,
      }))
      return {
        textContent: { items, styles: { fake: { fontFamily: 'serif', ascent: 0.8, descent: -0.2, vertical: false } }, lang: null },
        viewport: new SpecViewport({ width: 816, height: 1056 }) as PageViewport,
      }
    },
    async destroy() { return undefined },
  }
}

/** A live PDF double whose runs are all monospace: a code listing the layer must not pour into. */
function monospacePdfDocument(): PdfDocument {
  return {
    numPages: PDF_PAGES.length,
    async getPage() { return { getTextContent: async () => ({ items: [] }), cleanup: () => undefined } },
    async renderPage() { throw new Error('this spec never rasterizes a page') },
    async pageTextLayer(pageNumber: number) {
      const page = PDF_PAGES[pageNumber - 1]
      const lines = page === undefined || page.kind !== 'text' ? [] : page.text.split('\n')
      const items = lines.map((str, index) => ({
        str, dir: 'ltr', transform: [1, 0, 0, 1, 40, 700 - index * 20],
        width: str.length * 6, height: 10, fontName: 'mono', hasEOL: true,
      }))
      return {
        textContent: { items, styles: { mono: { fontFamily: 'monospace', ascent: 0.7, descent: -0.2, vertical: false } }, lang: null },
        viewport: new SpecViewport({ width: 816, height: 1056 }) as PageViewport,
      }
    },
    async destroy() { return undefined },
  }
}

/** A live PDF double whose raster succeeds, with a page taller than the assumed one, as a real document's is. */
function rasterizingPdfDocument(): PdfDocument {
  return {
    ...livePdfDocument(),
    async renderPage() { return { image: 'data:image/png;base64,tall', width: 816, height: 1160 } },
  }
}

/** An IntersectionObserver double a case fires by hand, for page cards that must rasterize. */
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
  /** Report one card as inside or outside the active margin. */
  show(target: Element, isIntersecting: boolean): void {
    const rect = rectOf(0, 0)
    this.callback([{
      boundingClientRect: rect,
      intersectionRatio: isIntersecting ? 1 : 0,
      intersectionRect: rect,
      isIntersecting,
      rootBounds: rect,
      target,
      time: 0,
    }])
  }
}

/** An IntersectionObserver double: jsdom has none, and the PDF reader needs one to enter live mode. */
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

/** A decoded white page image; the tall fixture models a document whose real page size arrives later. */
class WhiteRasterImage {
  onload: (() => void) | undefined
  onerror: (() => void) | undefined
  naturalWidth = 816
  naturalHeight = 1056
  set src(value: string) {
    if (value.endsWith(',tall')) this.naturalHeight = 1160
    this.onload?.()
  }
}

/** Let the page cards classify a readable white raster and measure their translated copy. */
function stubWhiteRaster(): void {
  vi.stubGlobal('Image', WhiteRasterImage)
  vi.stubGlobal('CanvasRenderingContext2D', class {})
  const context = Object.assign(new CanvasRenderingContext2D(), {
    font: '',
    measureText(this: { font: string }, text: string) {
      const size = Number(/^([\d.]+)px /.exec(this.font)?.[1] ?? '0')
      return {
        width: text.length * size * 0.5,
        fontBoundingBoxAscent: size * 0.8,
        fontBoundingBoxDescent: size * 0.2,
        actualBoundingBoxAscent: size * 0.5,
        actualBoundingBoxDescent: size * 0.2,
      }
    },
    drawImage(): void {},
    getImageData(_x: number, _y: number, width: number, height: number) {
      return { data: new Uint8ClampedArray(width * height * 4).fill(255) }
    },
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context)
}

/**
 * State the layout jsdom does not: a reading body whose viewport is 500 pixels tall, one 500-pixel
 * stretch per PDF page and per page of the translated flow, and one 100-pixel block per paragraph.
 * Boxes are reported relative to the body's own scroll, so a case can assert which paragraph sits at
 * the top of the reader's viewport.
 */
function stubPageLayout(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.matches('[data-bq-reading-body]')) return rectOf(0, 500)
    const scrollTop = document.querySelector<HTMLElement>('[data-bq-reading-body]')?.scrollTop ?? 0
    return rectOf(contentTop(this) - scrollTop, 500)
  })
}

/** A rectangle carrying the box model's fields, at one depth and height. */
function rectOf(top: number, height: number): DOMRect {
  return { top, bottom: top + height, left: 0, right: 0, width: 0, height, x: 0, y: top, toJSON: () => ({}) } as DOMRect
}

/** Where one paragraph or page card sits in the stubbed document, before the body's scroll. */
function contentTop(element: Element): number {
  const page = Number(element.getAttribute('data-bq-pdf-page') ?? '1')
  return (Number.isFinite(page) ? page - 1 : 0) * 500
}

/**
 * The layout jsdom does not, for page cards whose height is the card's own: one card per PDF page, as tall
 * as its inline style says, laid out from the top of the body's content. A card that changes height moves
 * every card below it, as it does in a browser.
 */
function stubCardLayout(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.matches('[data-bq-reading-body]')) return rectOf(0, 500)
    const body = document.querySelector<HTMLElement>('[data-bq-reading-body]')
    const first = body?.querySelector<HTMLElement>('[data-bq-pdf-page="1"]')
    const height = first === null || first === undefined ? 500 : Number.parseFloat(first.style.height) || 500
    const page = Number(this.getAttribute('data-bq-pdf-page') ?? '1')
    return rectOf((page - 1) * height - (body?.scrollTop ?? 0), height)
  })
}

interface MountOptions {
  /** What `loadDocument` resolves per path; an absent path fails as an unreadable file. */
  readonly documents?: Readonly<Record<string, LoadedReadingDocument>>
  readonly highlightSupported?: boolean
  readonly lineage?: LineageReads
  /** The store of an earlier mount, for a panel that unmounts and mounts again while its state lives on. */
  readonly store?: ReturnType<ReturnType<typeof createReadingStore>['create']>
}

/**
 * Mount the reading panel with a real store instance and a stub inject face.
 * @param options - the documents the reader can open, the highlight capability, and the lineage reads.
 * @returns the rendered panel, its store actions, and the inject stubs to assert on.
 */
function mount(options: MountOptions = {}) {
  const instance = options.store ?? createReadingStore().create()
  // The requests the registration publishes into; the panel reads them through the bound `useRequest` seat.
  const requests = createReadingRequestSource()
  const documents = options.documents ?? {}
  const loadDocument = vi.fn(async (path: string): Promise<LoadedReadingDocument> => {
    const document = documents[path]
    if (document === undefined) throw new DocumentReadError('read-failed', `cannot read ${path}: gateway/lookup-not-found`)
    return document
  })
  const openDocument = vi.fn()
  const closeDocument = vi.fn()
  const pickDocument = vi.fn()
  const confirmQuoteFork = vi.fn(async (_request: QuoteForkRequest): Promise<{ childSessionId: string }> => ({ childSessionId: 'child-1' }))
  const openChild = vi.fn()
  const openMindmap = vi.fn()
  const paintHighlight = vi.fn()
  const jumpToChild = vi.fn()
  const backToParent = vi.fn()
  const discussChild = vi.fn()
  const focusFragment = vi.fn()

  const base = {
    useStore: <S,>(selector: (state: ReadingState) => S): S => useSyncExternalStore(
      (notify: () => void) => instance.subscribe(notify),
      () => selector(instance.getSnapshot()),
    ),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(SESSIONS),
    // The renderer binds the registrant's `hooks` compartment into `use<Name>` seats; no discussion is
    // open in these cases, which is the state before a fragment is focused.
    useDiscussion: <S,>(selector: (value: ReadingDiscussion | undefined) => S): S => selector(undefined),
    useRequest: hookOfSource(requests),
    useLineage: lineageHook(),
    openDocument,
    loadDocument,
    closeDocument,
    pickDocument,
    confirmQuoteFork,
    openChild,
    openMindmap,
    highlightSupported: options.highlightSupported ?? true,
    paintHighlight,
    jumpToChild,
    backToParent,
    discussChild,
    focusFragment,
    // The pin reads the same bridge the rows do; no case here has a quote-fork edge to pin.
    sourcePin: () => undefined,
    locateSource: vi.fn(),
    openSession: vi.fn(),
    SessionProvider: ({ children }: { children?: ReactNode }) => children,
    renderSlot: () => null,
    ...(options.lineage ?? NO_LINEAGE),
    t: translate,
  }

  const props = base as unknown as ReadingViewProps
  const ui = render(<ReadingView {...props} />)
  /**
   * Ask the panel to open one document, the way the registration's inject face does: the request is
   * published into the observable the panel's `useRequest` seat reads.
   * @param path - address to open.
   * @param seed - whether the open also seeds the address input.
   */
  const open = (path: string, seed = false): void => { requests.request(path, seed) }
  /** Re-render with a fresh translate identity, as a locale change does. */
  const rerenderWithT = (nextT: ReadingViewProps['t']): void => { ui.rerender(<ReadingView {...{ ...props, t: nextT }} />) }
  return {
    ...ui,
    loadDocument,
    openDocument,
    closeDocument,
    pickDocument,
    confirmQuoteFork,
    openChild,
    openMindmap,
    paintHighlight,
    jumpToChild,
    backToParent,
    discussChild,
    actions: instance.actions,
    /** The whole published snapshot, as a case asserting on stored facts reads it. */
    state: () => instance.getSnapshot(),
    store: instance,
    open,
    rerenderWithT,
  }
}

/** Select characters `[start, end)` of one element's text, as a reader dragging over it does. */
function selectFragment(of: Element, start: number, end: number): void {
  const text = of.firstChild
  if (text === null) throw new Error('selected element has no text')
  const range = document.createRange()
  range.setStart(text, start)
  range.setEnd(text, end)
  const selection = window.getSelection()
  if (selection === null) throw new Error('document has no selection')
  selection.removeAllRanges()
  selection.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
}

/** The body the reader scrolls and selects in. */
function readingBody(container: HTMLElement): HTMLElement {
  const body = container.querySelector<HTMLElement>('[data-bq-reading-body]')
  if (body === null) throw new Error('reading view has no body')
  return body
}

/** An attempt held open until the case settles it, the way a fork waiting on the Host does. */
function deferred(): {
  readonly promise: Promise<{ childSessionId: string }>
  resolve(): void
  reject(cause: unknown): void
} {
  let resolve!: (value: { childSessionId: string }) => void
  let reject!: (cause: unknown) => void
  const promise = new Promise<{ childSessionId: string }>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve: () => { resolve({ childSessionId: 'child-1' }) }, reject }
}

/** Open one plain document and select the fragment `[start, end)` of it, as a reader dragging does. */
async function openAndSelect(
  ui: ReturnType<typeof mount>,
  start: number,
  end: number,
): Promise<Element> {
  ui.open(FRAGMENT_DOCUMENT)
  await waitFor(() => {
    expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(FRAGMENT_SOURCE)
  })
  const pre = ui.container.querySelector('.bq-reading-text')
  if (pre === null) throw new Error('reading body rendered no document')
  await selectIn(ui, pre, start, end)
  return pre
}

/** Select a fragment of an already open document, as a reader dragging over it again does. */
async function selectIn(
  ui: ReturnType<typeof mount>,
  pre: Element,
  start: number,
  end: number,
): Promise<void> {
  selectFragment(pre, start, end)
  await waitFor(() => {
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent)
      .toBe(FRAGMENT_SOURCE.slice(start, end))
  })
}

describe('ReadingView', () => {
  it('renders a markdown document through MarkdownText and a text document verbatim', async () => {
    const ui = mount({ documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN), '/docs/plain.txt': loaded('/docs/plain.txt', PLAIN) } })

    ui.open(ROOT_PATH)

    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    // The markdown document reaches the renderer as its source, untouched, and is never pre-rendered.
    expect(rendered.markdown.some(entry => entry.text === MARKDOWN)).toBe(true)
    expect(rendered.markdown[0]?.text).toBe(MARKDOWN)
    expect(ui.container.querySelector('.bq-reading-text')).toBeNull()

    ui.open('/docs/plain.txt')

    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(PLAIN) })
    expect(ui.container.querySelector('[data-markdown]')).toBeNull()
    // Neither document's source reached the markdown renderer for the text one.
    expect(rendered.markdown.some(entry => entry.text === PLAIN)).toBe(false)
    expect(rendered.markdown.at(-1)?.text).toBe(MARKDOWN)
  })

  it('reports a document read failure without rendering an empty document', async () => {
    const ui = mount()

    ui.open(ROOT_PATH)

    await waitFor(() => { expect(ui.getByRole('alert')).toBeTruthy() })
    expect(ui.getByRole('alert').textContent).toBe(interactionZh['reading.readFailed']
      .replace('{reason}', `cannot read ${ROOT_PATH}: gateway/lookup-not-found`))
    // The failure is reported instead of an empty document passing as a success.
    expect(ui.container.querySelector('.bq-reading-text')).toBeNull()
    expect(ui.container.querySelector('[data-markdown]')).toBeNull()
    expect(rendered.markdown).toEqual([])
  })

  it('resizes the internal split from the separator keyboard and resets it on double click', () => {
    const ui = mount()
    const separator = ui.getByRole('separator', { name: interactionZh['reading.resizeDetail'] })

    expect(separator.getAttribute('aria-valuenow')).toBe('47')
    fireEvent.keyDown(separator, { key: 'ArrowLeft' })
    expect(separator.getAttribute('aria-valuenow')).toBe('51')
    fireEvent.keyDown(separator, { key: 'ArrowRight' })
    fireEvent.keyDown(separator, { key: 'ArrowRight' })
    expect(separator.getAttribute('aria-valuenow')).toBe('43')
    fireEvent.doubleClick(separator)
    expect(separator.getAttribute('aria-valuenow')).toBe('47')
  })

  it('restore anchor: every layout step after the mount puts the recorded page back', () => {
    // The mount always puts the page back.
    const initial = readingGeometryKey({ fitWidth: 160, pageSize: undefined })
    expect(restoresGeometry(undefined, initial, true)).toBe(true)
    // The same layout again does not move the reader.
    expect(restoresGeometry(initial, initial, false)).toBe(false)
    // The reading column's width landing changes the key even before any raster: the page is put back.
    const fitted = readingGeometryKey({ fitWidth: 500, pageSize: undefined })
    expect(fitted).not.toBe(initial)
    expect(restoresGeometry(initial, fitted, false)).toBe(true)
    // The document's own page size landing is another step: put back once, then stable.
    const sized = readingGeometryKey({ fitWidth: 500, pageSize: { width: 481, height: 680 } })
    expect(restoresGeometry(fitted, sized, false)).toBe(true)
    expect(restoresGeometry(sized, sized, false)).toBe(false)
  })

  it('puts the reader back on the recorded page when the same document loads again', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    stubPageLayout()
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    let loads = 0
    // A second read opens the file again and hands over its own document, as every load does.
    const documents = {
      get [PDF_PATH](): LoadedReadingDocument {
        loads += 1
        if (loads === 1) return loadedPdf()
        const pages = PDF_PAGES.map(page => ({ ...page }))
        retainPdfDocument(pages, livePdfDocument(), new AbortController().signal)
        return { ...loadedPdf(), pages }
      },
    }
    const ui = mount({ documents })
    const cardTop = (pageNumber: number): number =>
      (ui.container.querySelector(`[data-bq-pdf-page="${String(pageNumber)}"]`) as HTMLElement).getBoundingClientRect().top

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '2' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    expect(cardTop(2)).toBe(12)

    // The reader opens the same document again. A browser clamps the scroll offset to the top while the
    // body holds nothing but the loading notice; the recorded page is put back once the cards return.
    const body = ui.container.querySelector('[data-bq-reading-body]') as HTMLElement
    act(() => { ui.open(PDF_PATH) })
    expect(ui.container.querySelector('[data-bq-pdf-page]')).toBeNull()
    body.scrollTop = 0
    await waitFor(() => { expect(cardTop(2)).toBe(12) })
    expect(ui.state().location).toMatchObject({ page: 2 })
  })

  it('puts the reader back on the recorded page when the reading view opens again', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    stubPageLayout()
    const first = mount({ documents: { [PDF_PATH]: loadedPdf() } })
    first.open(PDF_PATH)
    await waitFor(() => { expect(first.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    fireEvent.change(first.getByLabelText(interactionZh['reading.pageInput']), { target: { value: '2' } })
    fireEvent.submit(first.getByLabelText(interactionZh['reading.pageInput']).closest('form') as HTMLFormElement)
    expect(first.state().location).toMatchObject({ page: 2 })

    // Leaving for the conversation unmounts the panel; its store lives on with the document and its page.
    first.unmount()
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const second = mount({ documents: { [PDF_PATH]: loadedPdf() }, store: first.store })
    await waitFor(() => {
      expect((second.container.querySelector('[data-bq-pdf-page="2"]') as HTMLElement).getBoundingClientRect().top).toBe(12)
    })
    expect((second.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
  })

  it('records a toolbar page move made while the recorded page is still being put back', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    retainPdfDocument(PDF_PAGES, rasterizingPdfDocument(), new AbortController().signal)
    stubCardLayout()
    const first = mount({ documents: { [PDF_PATH]: loadedPdf() } })
    const card = (ui: ReturnType<typeof mount>, pageNumber: number): HTMLElement =>
      ui.container.querySelector(`[data-bq-pdf-page="${String(pageNumber)}"]`) as HTMLElement
    const cardTop = (ui: ReturnType<typeof mount>, pageNumber: number): number => card(ui, pageNumber).getBoundingClientRect().top

    first.open(PDF_PATH)
    await waitFor(() => { expect(first.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const firstPager = first.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(firstPager, { target: { value: '2' } })
    fireEvent.submit(firstPager.closest('form') as HTMLFormElement)
    expect(first.state().location).toMatchObject({ page: 2 })

    // Leaving for the conversation unmounts the panel; its store lives on with the document and its page.
    // The second mount's cards come back before any page rasterized, so page 2 still waits for its layout.
    first.unmount()
    retainPdfDocument(PDF_PAGES, rasterizingPdfDocument(), new AbortController().signal)
    const second = mount({ documents: { [PDF_PATH]: loadedPdf() }, store: first.store })
    await waitFor(() => { expect(second.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })

    // The reader moves to page 1 through the toolbar while that put-back is pending: the move is theirs,
    // so it is recorded and the put-back no longer drags them back when the page size lands.
    const pager = second.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '1' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    expect(second.state().location).toMatchObject({ page: 1 })
    const assumed = card(second, 1).getBoundingClientRect().height
    act(() => { ManualIntersectionObserver.last?.show(card(second, 1), true) })
    await waitFor(() => { expect(card(second, 1).getBoundingClientRect().height).toBeGreaterThan(assumed) })
    expect(cardTop(second, 1)).toBeCloseTo(12, 6)
    expect(second.state().location).toMatchObject({ page: 1 })
  })

  it('activates the pages scrolled into view even when the observer stays quiet', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.matches('[data-bq-reading-body]') ? 100 : 0
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('[data-bq-reading-body]')) return rectOf(0, 100)
      const body = document.querySelector<HTMLElement>('[data-bq-reading-body]')
      const page = Number(this.getAttribute('data-bq-pdf-page') ?? '1')
      return rectOf((page - 1) * 500 - (body?.scrollTop ?? 0), 500)
    })
    retainPdfDocument(PDF_PAGES, rasterizingPdfDocument(), new AbortController().signal)
    const ui = mount({ documents: { [PDF_PATH]: loadedPdf() } })
    const status = (pageNumber: number): string | null =>
      ui.container.querySelector(`[data-bq-pdf-page="${String(pageNumber)}"]`)?.getAttribute('data-bq-pdf-status') ?? null

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-pdf-pages]')?.getAttribute('data-bq-pdf-mode')).toBe('live') })
    // A root laid out after the observer was created reports nothing on its own; the reader scrolls the
    // second page into the viewport and the boxes, not the observer, must activate it.
    expect(status(2)).toBe('idle')
    const body = ui.container.querySelector('[data-bq-reading-body]') as HTMLElement
    body.scrollTop = 500
    fireEvent.scroll(body)
    await waitFor(() => { expect(status(2)).not.toBe('idle') })
  })

  it('keeps recording the reader page when the document never reports its page size', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.matches('[data-bq-reading-body]') ? 100 : 0
    })
    retainPdfDocument(IMAGE_PAGES, livePdfDocument(IMAGE_PAGES), new AbortController().signal)
    stubCardLayout()
    const first = mount({ documents: { [PDF_PATH]: loadedImagePdf() } })
    first.open(PDF_PATH)
    await waitFor(() => { expect(first.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    await waitFor(() => { expect(first.container.querySelector('[data-bq-pdf-pages]')?.getAttribute('data-bq-pdf-mode')).toBe('live') })
    const firstPager = first.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(firstPager, { target: { value: '2' } })
    fireEvent.submit(firstPager.closest('form') as HTMLFormElement)
    expect(first.state().location).toMatchObject({ page: 2 })

    // Image pages never report a size, so a put-back that waits for one would hold the view in the
    // restoring state forever. The reopen must still record the reader's own move afterwards.
    first.unmount()
    retainPdfDocument(IMAGE_PAGES, livePdfDocument(IMAGE_PAGES), new AbortController().signal)
    const second = mount({ documents: { [PDF_PATH]: loadedImagePdf() }, store: first.store })
    await waitFor(() => { expect(second.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const body = second.container.querySelector('[data-bq-reading-body]') as HTMLElement
    body.scrollTop = 0
    fireEvent.scroll(body)
    await waitFor(() => { expect(second.state().location).toMatchObject({ page: 1 }) })
  })

  it('cancels a selected fragment on Escape without creating a session', async () => {
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    ui.open(FRAGMENT_DOCUMENT)
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(FRAGMENT_SOURCE) })
    const pre = ui.container.querySelector('.bq-reading-text')
    if (pre === null) throw new Error('reading body rendered no document')
    await selectIn(ui, pre, 0, 5)
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe(FRAGMENT_SOURCE.slice(0, 5))

    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => { expect(ui.queryByLabelText(interactionZh['selection.quote'])).toBeNull() })
    expect(ui.confirmQuoteFork).not.toHaveBeenCalled()
  })

  it('labels every markdown chrome string from the locale dictionary', async () => {
    const ui = mount({ documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) } })

    ui.open(ROOT_PATH)

    await waitFor(() => { expect(rendered.markdown).toHaveLength(1) })
    const first = rendered.markdown[0]
    expect(first?.labels).toEqual({
      code: {
        copyLabel: interactionZh['reading.markdown.copy'],
        copiedLabel: interactionZh['reading.markdown.copied'],
      },
      footnotes: interactionZh['reading.markdown.footnotes'],
    })

    // A re-render for an unrelated reason keeps the same labels identity, so the markdown render cache
    // survives the reader scrolling. The catalog effect's state commit is one such re-render; scrolling
    // still proves the cache survives beyond it.
    fireEvent.scroll(readingBody(ui.container))
    await waitFor(() => { expect(rendered.markdown.length).toBeGreaterThan(1) })
    expect(rendered.markdown.every(entry => entry.labels === first?.labels)).toBe(true)
    expect(rendered.markdown.at(-1)?.labels).toBe(first?.labels)
  })

  it('opens a document from the path input and returns to the conversation', async () => {
    const ui = mount({ documents: { '/docs/plain.txt': loaded('/docs/plain.txt', 'Alpha beta gamma') } })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.more'] }))
    fireEvent.change(ui.getByLabelText(interactionZh['reading.pathLabel']), { target: { value: '/docs/plain.txt' } })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.open'] }))
    expect(ui.openDocument).toHaveBeenCalledWith('/docs/plain.txt')

    ui.open('/docs/plain.txt')
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe('Alpha beta gamma') })

    // The panel observes its own surface: a fragment selected there becomes the popup's quote.
    const body = readingBody(ui.container)
    const pre = body.querySelector('.bq-reading-text')
    if (pre === null) throw new Error('reading body rendered no document')
    selectFragment(pre, 6, 10)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('beta') })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.back'] }))

    expect(ui.closeDocument).toHaveBeenCalledOnce()
  })

  it('opens an arbitrary absolute path typed in the reading path input', async () => {
    const absolute = '/Users/reader/Documents/notes.md'
    const ui = mount({ documents: { [absolute]: loaded(absolute, MARKDOWN) } })

    // A path outside the workspace is typed as it is read; surrounding space is not part of it.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.more'] }))
    fireEvent.change(ui.getByLabelText(interactionZh['reading.pathLabel']), { target: { value: `  ${absolute}  ` } })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.open'] }))

    expect(ui.openDocument).toHaveBeenCalledWith(absolute)

    ui.open(absolute)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')?.textContent).toBe(MARKDOWN) })
    // The full address is the title's tooltip; the visible title is the file's name.
    expect(ui.getByTitle(absolute)).toBeTruthy()
  })

  it('opens the picker for a blank path submitted in the menu', () => {
    const ui = mount()

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.more'] }))
    fireEvent.change(ui.getByLabelText(interactionZh['reading.pathLabel']), { target: { value: '   ' } })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.open'] }))

    expect(ui.openDocument).not.toHaveBeenCalled()
    expect(ui.pickDocument).toHaveBeenCalledOnce()
  })

  it('shows a locale owned notice when highlight is unsupported', () => {
    const ui = mount({ highlightSupported: false })

    expect(ui.getByText(interactionZh['reading.highlightUnsupported'])).toBeTruthy()
    ui.unmount()

    const supported = mount()

    expect(supported.queryByText(interactionZh['reading.highlightUnsupported'])).toBeNull()
  })

  it('renders the lineage panel as an internal right split and never opens the global right sidebar', async () => {
    const bridge: LineageBridge = {
      version: 1,
      generatedAt: '2026-04-01T00:00:00.000Z',
      forest: [{
        root: { kind: 'document', path: ROOT_PATH, contentHash: 'hash-1' },
        nodes: [{ id: ROOT_PATH, kind: 'document' }, { id: 'child-1', kind: 'session', title: 'First child' }],
        edges: [{
          from: ROOT_PATH,
          to: 'child-1',
          quote: 'bold fact',
          anchor: { exact: 'bold fact', prefix: '', suffix: '', offsetHint: 12 },
        }],
      }],
    }
    const view: LineageBridgeView = bridgeView(bridge)
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      lineage: {
        childrenOf: view.childrenOf,
        treeOf: view.treeOf,
        parentOf: view.parentOf,
        measure: (anchors) => ({
          viewport: { top: 0, left: 0, bottom: 400, right: 200 },
          anchors: anchors.map(anchor => ({
            childSessionId: anchor.childSessionId,
            rect: { top: 10, left: 0, bottom: 30, right: 200 },
          })),
        }),
      },
    })
    const bodyChildren = document.body.children.length

    ui.open(ROOT_PATH)

    await waitFor(() => { expect(ui.getByText('First child')).toBeTruthy() })
    const panel = ui.container.querySelector('.bq-reading')
    if (panel === null) throw new Error('reading view rendered no panel')
    // Both columns and their separator belong to the panel itself: the main column, the resizer, and
    // the lineage split beside it.
    expect(panel.children).toHaveLength(3)
    expect(panel.querySelector('.bq-reading-main')).not.toBeNull()
    expect(panel.querySelector('[data-bq-reading-resizer]')).not.toBeNull()
    const detail = panel.querySelector('.bq-reading-detail')
    expect(detail?.querySelector('.bq-lineage')).not.toBeNull()

    fireEvent.click(ui.getByText('First child'))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.back'] }))

    // Every gesture went through the inject face the registration answers; no outside surface appeared.
    expect(ui.jumpToChild).toHaveBeenCalledWith('child-1')
    expect(ui.closeDocument).toHaveBeenCalledOnce()
    expect(document.body.children).toHaveLength(bodyChildren)
  })

  it('keeps a newly selected draft when an earlier fork succeeds', async () => {
    const earlier = deferred()
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    const pre = await openAndSelect(ui, 6, 10)
    fireEvent.change(ui.getByLabelText(interactionZh['selection.questionLabel']), {
      target: { value: 'why beta?' },
    })
    ui.confirmQuoteFork.mockImplementationOnce(() => earlier.promise)

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))
    await waitFor(() => { expect(ui.confirmQuoteFork).toHaveBeenCalledTimes(1) })

    // The reader moves to another fragment while the first fork is still being created.
    await selectIn(ui, pre, 11, 16)

    await act(async () => { earlier.resolve() })

    // The fork that settled consumed the fragment it was made on, and no other draft with it.
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('gamma')
    expect((ui.getByLabelText(interactionZh['selection.questionLabel']) as HTMLInputElement).value)
      .toBe('why beta?')
    // The settled attempt releases the popup: the new fragment can be forked in its own right.
    ui.confirmQuoteFork.mockImplementationOnce(async () => ({ childSessionId: 'child-1' }))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))
    await waitFor(() => { expect(ui.confirmQuoteFork).toHaveBeenCalledTimes(2) })
    expect(ui.confirmQuoteFork.mock.calls[1]?.[0]).toMatchObject({ start: 11, end: 16, question: 'why beta?' })
  })

  it('does not report an earlier failure on a newly selected draft', async () => {
    const earlier = deferred()
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    const pre = await openAndSelect(ui, 6, 10)
    ui.confirmQuoteFork.mockImplementationOnce(() => earlier.promise)

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))
    await waitFor(() => { expect(ui.confirmQuoteFork).toHaveBeenCalledTimes(1) })

    await selectIn(ui, pre, 11, 16)

    await act(async () => { earlier.reject(new Error('gateway/refused')) })

    // The failure belonged to the fragment it happened on; the fragment on screen never attempted one.
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('gamma')
    expect(ui.queryByRole('alert')).toBeNull()
    expect(ui.getByRole('button', { name: interactionZh['selection.confirm'] })).toBeTruthy()
  })

  it('a locale change does not abort an in-flight load', async () => {
    const gate = deferred()
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    ui.loadDocument.mockImplementationOnce(() => gate.promise.then(() => loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE)))
    ui.open(FRAGMENT_DOCUMENT)
    await waitFor(() => { expect(ui.loadDocument).toHaveBeenCalledTimes(1) })

    // A new translate identity (a locale switch) must not cancel the load still in flight.
    ui.rerenderWithT(((key, params) => translate(key, params)) as ReadingViewProps['t'])
    await act(async () => { gate.resolve() })

    await waitFor(() => { expect(readingBody(ui.container).textContent).toBe(FRAGMENT_SOURCE) })
  })

  it('does not offer a fragment fork on a load-failure notice', async () => {
    const ui = mount({ documents: {} })
    ui.open('/docs/missing.txt')
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-failure')).not.toBeNull() })
    const notice = ui.container.querySelector('.bq-reading-failure')
    if (notice === null) throw new Error('no failure notice rendered')

    // The notice is chrome outside the measured body, so selecting it cannot draft a fragment quote.
    expect(readingBody(ui.container).contains(notice)).toBe(false)
    selectFragment(notice, 0, 5)
    await act(async () => {})
    expect(ui.queryByRole('dialog', { name: interactionZh['selection.title'] })).toBeNull()
  })

  it('keys a relative-path document by its resolved absolute path', async () => {
    const ui = mount({
      documents: { 'notes.txt': { ...loaded('notes.txt', FRAGMENT_SOURCE), absolutePath: '/workspace/notes.txt' } },
    })
    ui.open('notes.txt')
    await waitFor(() => { expect(readingBody(ui.container).textContent).toBe(FRAGMENT_SOURCE) })
    const pre = ui.container.querySelector('.bq-reading-text')
    if (pre === null) throw new Error('reading body rendered no document')
    await selectIn(ui, pre, 6, 10)

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))
    await waitFor(() => { expect(ui.confirmQuoteFork).toHaveBeenCalledTimes(1) })

    // The fork identity is the Host-resolved absolute path, not the relative spelling the reader typed.
    expect(ui.confirmQuoteFork.mock.calls[0]?.[0]).toMatchObject({ documentPath: '/workspace/notes.txt' })
  })

  it('drops a settled failure when the reader selects another fragment', async () => {
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    const pre = await openAndSelect(ui, 6, 10)
    ui.confirmQuoteFork.mockImplementationOnce(async () => { throw new Error('gateway/refused') })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))
    await waitFor(() => { expect(ui.getByRole('alert')).toBeTruthy() })

    // A new fragment never attempted the failed fork; its popup must not carry the old failure.
    await selectIn(ui, pre, 11, 16)
    await waitFor(() => { expect(ui.queryByRole('alert')).toBeNull() })
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('gamma')
  })

  it('opens the native picker from Browse and from an empty Open, and a typed path from Open', () => {
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    const more = interactionZh['reading.more']

    fireEvent.click(ui.getByRole('button', { name: more }))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.browse'] }))
    expect(ui.pickDocument).toHaveBeenCalledTimes(1)
    expect(ui.openDocument).not.toHaveBeenCalled()

    // An empty Open submit opens the picker instead of doing nothing.
    fireEvent.click(ui.getByRole('button', { name: more }))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.open'] }))
    expect(ui.pickDocument).toHaveBeenCalledTimes(2)
    expect(ui.openDocument).not.toHaveBeenCalled()

    // A typed path still opens directly.
    fireEvent.click(ui.getByRole('button', { name: more }))
    fireEvent.change(ui.getByLabelText(interactionZh['reading.pathLabel']), { target: { value: FRAGMENT_DOCUMENT } })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.open'] }))
    expect(ui.openDocument).toHaveBeenCalledWith(FRAGMENT_DOCUMENT)
  })

  it('shows a created-child toast with a view action after a document fork', async () => {
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    await openAndSelect(ui, 6, 10)

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))

    const created = interactionZh['reading.forkCreated'].replace('{quote}', 'beta')
    await waitFor(() => { expect(ui.getByText(created)).toBeTruthy() })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.viewChild'] }))

    expect(ui.openChild).toHaveBeenCalledWith('child-1')
  })

  it('does not show a success toast when the fork fails', async () => {
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    await openAndSelect(ui, 6, 10)
    ui.confirmQuoteFork.mockRejectedValueOnce(new Error('gateway/refused'))

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))

    const failed = interactionZh['selection.failed'].replace('{reason}', 'gateway/refused')
    await waitFor(() => { expect(ui.getByText(failed)).toBeTruthy() })
    expect(ui.queryByText(interactionZh['reading.forkCreated'].replace('{quote}', 'beta'))).toBeNull()
    expect(ui.openChild).not.toHaveBeenCalled()
  })

  it('returns to idle when a seed request arrives while a document is loading', async () => {
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    let release!: (document: LoadedReadingDocument) => void
    const gate = new Promise<LoadedReadingDocument>((resolve) => { release = resolve })
    ui.loadDocument.mockImplementationOnce(() => gate)

    ui.open(FRAGMENT_DOCUMENT)
    await waitFor(() => { expect(ui.container.textContent).toContain(interactionZh['reading.loading']) })

    // A directory seed asks for an address, not a document; the interrupted load must not hold the view.
    ui.open('/workspace/docs', true)
    await waitFor(() => { expect(ui.container.textContent).toContain(interactionZh['reading.idle']) })
    expect((ui.getByLabelText(interactionZh['reading.pathLabel']) as HTMLInputElement).value).toBe('/workspace/docs')
    expect(ui.queryByText(interactionZh['reading.loading'])).toBeNull()

    release(loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE))
    await act(async () => { await gate })
    // The aborted read settles into nothing; the reader's new address entry stays.
    expect(ui.container.textContent).toContain(interactionZh['reading.idle'])
    expect(ui.container.querySelector('.bq-reading-text')).toBeNull()
  })

  it('keeps a ready document when a seed or an address-less open replaces the request', async () => {
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    ui.open(FRAGMENT_DOCUMENT)
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(FRAGMENT_SOURCE) })

    // A directory seed opens the address entry beside the document the reader already has.
    ui.open('/workspace/docs', true)
    await waitFor(() => { expect((ui.getByLabelText(interactionZh['reading.pathLabel']) as HTMLInputElement).value).toBe('/workspace/docs') })
    expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(FRAGMENT_SOURCE)
    expect(ui.container.textContent).not.toContain(interactionZh['reading.idle'])

    // The launcher shortcut's address-less open only selects the panel; it does not page an empty path.
    ui.open('', false)
    await act(async () => {})
    expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(FRAGMENT_SOURCE)
  })

  it('keeps the address input out of the initial reading chrome', async () => {
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    ui.open(FRAGMENT_DOCUMENT)

    await waitFor(() => {
      expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(FRAGMENT_SOURCE)
    })

    // The path/URL entry moved into the overflow menu; the first paint is one toolbar row.
    expect(ui.queryByLabelText(interactionZh['reading.pathLabel'])).toBeNull()
    expect(ui.getByRole('button', { name: interactionZh['reading.more'] })).toBeTruthy()
  })
})