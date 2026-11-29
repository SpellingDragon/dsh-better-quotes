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
import type { TranslationBatchSendRequest, TranslationModelGroup, TranslationOpenRequest } from '../src/client/reading/translation.ts'
import { translationIdOf, translationTextHash, type TranslationCatalog, type TranslationIndex, type TranslationUnitMeta } from '../src/lineage/translation.ts'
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
  type TranslationQuoteForkRequest,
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
/** A PDF a translation can be started from; its page text is the plan's source. */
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
    const paragraph = this.hasAttribute('data-bq-unit') || this.hasAttribute('data-bq-pending-units')
    return rectOf(contentTop(this) - scrollTop, paragraph ? 100 : 500)
  })
}

/** A rectangle carrying the box model's fields, at one depth and height. */
function rectOf(top: number, height: number): DOMRect {
  return { top, bottom: top + height, left: 0, right: 0, width: 0, height, x: 0, y: top, toJSON: () => ({}) } as DOMRect
}

/** Where one paragraph or page card sits in the stubbed document, before the body's scroll. */
function contentTop(element: Element): number {
  const page = Number(element.getAttribute('data-bq-page') ?? element.getAttribute('data-bq-pdf-page') ?? '1')
  const unit = element.getAttribute('data-bq-unit') ?? element.getAttribute('data-bq-pending-units') ?? ''
  const block = /-block-(\d+)$/.exec(unit)?.[1]
  const pageTop = (Number.isFinite(page) ? page - 1 : 0) * 500
  return block === undefined ? pageTop : pageTop + (Number(block) - 1) * 100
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

/** A translation node over MARKDOWN whose projection the panel renders when the variant opens. */
function blockIndex(): TranslationIndex {
  return {
    version: 2, translationId: 'tr-x', documentPath: ROOT_PATH, rootDocumentId: ROOT_PATH,
    contentHash: 'a'.repeat(64), language: 'zh', languageLabel: '中文',
    provider: 'zai', model: 'glm-5.3', modelName: 'GLM-5.3',
    engineSessionId: 'engine-1', state: 'translating',
    units: [
      {
        id: 'block-1', sourceHash: translationTextHash('# Release notes'), kind: 'block',
        sourceOffset: 0, sourceLength: '# Release notes'.length, status: 'ready', textHash: 't1',
      },
      {
        id: 'block-2', sourceHash: translationTextHash('Some **bold** fact here.\n'), kind: 'block',
        sourceOffset: '# Release notes\n\n'.length,
        sourceLength: 'Some **bold** fact here.\n'.length,
        status: 'missing',
      },
    ],
    updatedAt: 'now',
  }
}

/** A block plan over MARKDOWN: `count` short units, the first `ready` of them already translated. */
function queuedIndex(count: number, ready = 0): TranslationIndex {
  const units: TranslationUnitMeta[] = Array.from({ length: count }, (_, index) => ({
    id: `block-${index + 1}`,
    sourceHash: `source-${index + 1}`,
    kind: 'block',
    sourceOffset: index * 2,
    sourceLength: 2,
    ...(index < ready ? { status: 'ready' as const, textHash: `translated-${index + 1}` } : { status: 'missing' as const }),
  }))
  return { ...blockIndex(), units }
}

/** A two-page PDF translation: each page's first paragraph has its body. */
function pdfTranslation(): { readonly index: TranslationIndex; readonly bodies: ReadonlyMap<string, string> } {
  return {
    index: {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'ready', textHash: 't1', engineMessageId: 'assistant-1', engineSeq: 1 },
        { id: 'page-2-block-1', sourceHash: 'a3', kind: 'block', page: 2, sourceOffset: 26, sourceLength: 12, status: 'ready', textHash: 't2', engineMessageId: 'assistant-2', engineSeq: 2 },
      ],
    },
    bodies: new Map([['page-1-block-1', '一'], ['page-2-block-1', '二']]),
  }
}

/** The same translation with the page's second paragraph still waiting. */
function projectionTranslation(): { readonly index: TranslationIndex; readonly bodies: ReadonlyMap<string, string> } {
  const base = pdfTranslation()
  return {
    index: {
      ...base.index,
      units: [
        ...base.index.units,
        { id: 'page-1-block-2', sourceHash: 'a2', kind: 'block', page: 1, sourceOffset: 12, sourceLength: 11, status: 'missing' },
      ],
    },
    bodies: base.bodies,
  }
}

/** A live PDF whose document cannot report the page's text content. */
function textlessPdfDocument(): PdfDocument {
  const document = livePdfDocument()
  return {
    numPages: document.numPages,
    async getPage() { return { getTextContent: async () => ({ items: [] }), cleanup: () => undefined } },
    async renderPage() { throw new Error('this spec never rasterizes a page') },
    async destroy() { return undefined },
  }
}

/** The document's own translation layer as the catalog reports it before one is opened. */
function catalogOf(translationId: string, ready: number, total: number): TranslationCatalog {
  return {
    version: 2,
    rootDocumentId: PDF_PATH,
    translations: [{
      translationId,
      language: 'zh',
      languageLabel: '中文',
      provider: 'zai',
      model: 'glm-5.3',
      modelName: 'GLM-5.3',
      engineSessionId: 'engine-1',
      state: 'translating',
      ready,
      total,
      updatedAt: 'now',
    }],
    updatedAt: 'now',
  }
}

interface MountOptions {
  /** What `loadDocument` resolves per path; an absent path fails as an unreadable file. */
  readonly documents?: Readonly<Record<string, LoadedReadingDocument>>
  readonly highlightSupported?: boolean
  readonly lineage?: LineageReads
  /** The translation projection the inject stubs answer with; absent rejects the index read. */
  readonly translation?: {
    readonly index: TranslationIndex
    readonly bodies: ReadonlyMap<string, string>
    readonly indexError?: Error | undefined
  }
  /** Multiple translation nodes keyed by id, for direct node-switch cases. */
  readonly translations?: ReadonlyMap<string, {
    readonly index: TranslationIndex
    readonly bodies: ReadonlyMap<string, string>
  }>
  /** Models the header offers in node-local state cases. */
  readonly models?: readonly TranslationModelGroup[]
  /** Translations the document already has, as the catalog reports them before one is opened. */
  readonly catalog?: TranslationCatalog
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
  const confirmTranslationQuoteFork = vi.fn(async (_request: TranslationQuoteForkRequest): Promise<{ childSessionId: string }> => ({ childSessionId: 'child-1' }))
  const openChild = vi.fn()
  const openMindmap = vi.fn()
  const paintHighlight = vi.fn()
  const jumpToChild = vi.fn()
  const backToParent = vi.fn()
  const discussChild = vi.fn()
  const focusFragment = vi.fn()
  const translationModels = vi.fn(async () => options.models ?? [{ id: 'fixture', name: 'Fixture', models: [{ id: 'model', name: 'Model' }] }])
  const translationCatalog = vi.fn(async (_rootDocumentId: string): Promise<TranslationCatalog | undefined> => options.catalog)
  const translationIndex = vi.fn(async (translationId: string): Promise<TranslationIndex | undefined> => {
    if (options.translations !== undefined) return options.translations.get(translationId)?.index
    if (options.translation?.indexError !== undefined) throw options.translation.indexError
    if (options.translation === undefined) throw new Error('no translation fixture')
    return options.translation.index
  })
  const watchTranslation = vi.fn((_translationId: string, onChange: () => void) => {
    translationWatchers.push(onChange)
    return () => {}
  })
  const translationUnitBody = vi.fn(async (translationId: string, unitId: string) => {
    const text = options.translations?.get(translationId)?.bodies.get(unitId) ?? options.translation?.bodies.get(unitId)
    return text === undefined ? undefined : { text, textHash: `hash-${unitId}`, updatedAt: '2026-11-22T00:00:00Z' }
  })
  const openTranslation = vi.fn(async (_request: TranslationOpenRequest) => ({ childSessionId: 'translation-1' }))
  const translateBatch = vi.fn(async (_request: TranslationBatchSendRequest) => {})
  const selectTranslationModel = vi.fn(async (_request: {
    readonly sessionId: string
    readonly provider: string
    readonly model: string
  }) => {})
  /** Callbacks the panel registered with `watchTranslation`, so a case can report an index rewrite. */
  const translationWatchers: (() => void)[] = []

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
    confirmTranslationQuoteFork,
    openChild,
    openMindmap,
    highlightSupported: options.highlightSupported ?? true,
    paintHighlight,
    jumpToChild,
    backToParent,
    discussChild,
    focusFragment,
    translationModels,
    openTranslation,
    translateBatch,
    selectTranslationModel,
    translationCatalog,
    translationIndex,
    translationUnitBody,
    watchTranslation,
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
    confirmTranslationQuoteFork,
    openChild,
    openMindmap,
    paintHighlight,
    jumpToChild,
    backToParent,
    discussChild,
    translationModels,
    translationCatalog,
    translationIndex,
    openTranslation,
    translateBatch,
    translationUnitBody,
    selectTranslationModel,
    translationWatchers,
    actions: instance.actions,
    variant: () => instance.getSnapshot().variant,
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

  it('switches the variant without loading the document again', async () => {
    const ready: TranslationUnitMeta = {
      id: 'page-52-block-1', sourceHash: 'a1', kind: 'block', page: 52,
      sourceOffset: 40, sourceLength: 900, status: 'ready', textHash: 'b1',
    }
    const missing: TranslationUnitMeta = {
      id: 'page-53-block-1', sourceHash: 'a2', kind: 'block', page: 53,
      sourceOffset: 940, sourceLength: 800, status: 'missing',
    }
    const index: TranslationIndex = {
      version: 2, translationId: 'tr-x', documentPath: ROOT_PATH, rootDocumentId: ROOT_PATH,
      contentHash: 'a'.repeat(64), language: 'zh', languageLabel: '中文',
      provider: 'zai', model: 'glm-5.3', modelName: 'GLM-5.3',
      engineSessionId: 'engine-1', state: 'translating', units: [ready, missing], updatedAt: 'now',
    }
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index, bodies: new Map([['page-52-block-1', '第 52 页译文。']]) },
    })

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    expect(ui.loadDocument).toHaveBeenCalledTimes(1)
    // A fragment drafted on the original projection belongs to it; returning to the original must not
    // carry that draft back with it.
    const markdown = ui.container.querySelector('[data-markdown]')
    if (markdown === null) throw new Error('reading body rendered no document')
    selectFragment(markdown, 2, 9)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['selection.quote'])).toBeTruthy() })

    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-unit="page-52-block-1"]')).not.toBeNull() })
    expect(ui.container.querySelector('[data-bq-unit="page-52-block-1"]')?.textContent).toBe('第 52 页译文。')
    expect(ui.container.querySelector('[data-bq-pending-units="page-53-block-1"]')?.getAttribute('data-bq-status')).toBe('pending')
    // The missing unit enters the queue as one single-unit batch over the committed document's text.
    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(1) })
    expect(ui.translateBatch).toHaveBeenCalledWith({
      sessionId: 'engine-1',
      translationId: 'tr-x',
      languageLabel: '中文',
      units: [{ ...missing, sourceText: MARKDOWN.slice(940, 940 + 800) }],
    })
    // The variant is a view over the committed document: no second load, and the header names the layer
    // on screen instead of offering a way back to the other one.
    expect(ui.loadDocument).toHaveBeenCalledTimes(1)
    expect(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }).getAttribute('aria-pressed'))
      .toBe('true')
    // Opening the variant dropped the original projection's draft.
    expect(ui.queryByLabelText(interactionZh['selection.quote'])).toBeNull()

    // The translated flow takes selections of its own: a fragment inside one unit drafts a quote.
    const unit = ui.container.querySelector('[data-bq-unit="page-52-block-1"]')
    if (unit === null) throw new Error('the translation rendered no unit')
    selectFragment(unit, 2, 4)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('52') })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.cancel'] }))
    await waitFor(() => { expect(ui.queryByLabelText(interactionZh['selection.quote'])).toBeNull() })

    act(() => { ui.actions.openOriginal() })
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    expect(ui.container.querySelector('[data-bq-translation-flow]')).toBeNull()
    expect(ui.loadDocument).toHaveBeenCalledTimes(1)
    expect(ui.queryByLabelText(interactionZh['selection.quote'])).toBeNull()
  })

  it('rejects a translation index from another content hash', async () => {
    const index: TranslationIndex = {
      version: 2, translationId: 'tr-x', documentPath: ROOT_PATH, rootDocumentId: ROOT_PATH,
      contentHash: 'b'.repeat(64), language: 'zh', languageLabel: '中文',
      provider: 'zai', model: 'glm-5.3', modelName: 'GLM-5.3',
      engineSessionId: 'engine-1', state: 'translating',
      units: [{ id: 'page-1', sourceHash: 'a', kind: 'page', page: 1, sourceOffset: 0, sourceLength: 10, status: 'missing' }],
      updatedAt: 'now',
    }
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index, bodies: new Map() },
    })

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })

    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    await waitFor(() => { expect(ui.getByRole('status').textContent).toBe(interactionZh['translation.hashMismatch']) })
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    expect(ui.container.querySelector('[data-bq-translation-flow]')).toBeNull()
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

  it('navigates into a started translation on the main panel without opening a discussion', async () => {
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: blockIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
    })

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })

    // The layer switch is the only way into a translation: a document without one asks for it.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    await waitFor(() => { expect(ui.getByRole('option', { name: 'Model' })).toBeTruthy() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.start'] }))

    await waitFor(() => { expect(ui.openTranslation).toHaveBeenCalledOnce() })
    // The request carries the translation's identity and its full block plan, with the first block first.
    const translationId = String(translationIdOf(ROOT_PATH, 'a'.repeat(64), 'zh'))
    expect(ui.openTranslation).toHaveBeenCalledWith(expect.objectContaining({
      documentPath: ROOT_PATH,
      rootDocumentId: ROOT_PATH,
      contentHash: 'a'.repeat(64),
      translationId,
      language: 'zh',
      languageLabel: interactionZh['translation.language.zh'],
      provider: 'fixture',
      model: 'model',
      modelName: 'Model',
      firstUnitId: 'block-1',
    }))
    const request = ui.openTranslation.mock.calls[0]?.[0] as TranslationOpenRequest
    expect(request.units).toEqual([
      {
        id: 'block-1',
        sourceHash: translationTextHash('# Release notes'),
        kind: 'block',
        sourceOffset: 0,
        sourceLength: '# Release notes'.length,
        sourceText: '# Release notes',
      },
      {
        id: 'block-2',
        sourceHash: translationTextHash('Some **bold** fact here.\n'),
        kind: 'block',
        sourceOffset: '# Release notes\n\n'.length,
        sourceLength: 'Some **bold** fact here.\n'.length,
        sourceText: 'Some **bold** fact here.\n',
      },
    ])

    // Creation switches the main panel's variant; the engine session never becomes a discussion.
    await waitFor(() => { expect(ui.variant()).toEqual({ translationId }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-unit="block-1"]')?.textContent).toBe('第一段译文。') })
    expect(ui.discussChild).not.toHaveBeenCalled()
  })

  it('plans a PDF translation per paragraph and starts at the visible page', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const ui = mount({ documents: { [PDF_PATH]: loadedPdf() } })

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '2' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    // The reader is now on the last page, which is what the first prompt must cover.
    await waitFor(() => {
      expect((ui.getByRole('button', { name: interactionZh['reading.pdfNextPage'] }) as HTMLButtonElement).disabled).toBe(true)
    })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    await waitFor(() => { expect(ui.getByRole('option', { name: 'Model' })).toBeTruthy() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.start'] }))

    await waitFor(() => { expect(ui.openTranslation).toHaveBeenCalledOnce() })
    const request = ui.openTranslation.mock.calls[0]?.[0] as TranslationOpenRequest
    // The plan is paragraph units inside each page, in document order, each keeping its page.
    expect(request.units.map(unit => unit.id)).toEqual([
      'page-1-block-1', 'page-1-block-2', 'page-2-block-1', 'page-2-block-2',
    ])
    expect(request.units.map(unit => unit.kind)).toEqual(['block', 'block', 'block', 'block'])
    expect(request.units.map(unit => unit.page)).toEqual([1, 1, 2, 2])
    expect(request.firstUnitId).toBe('page-2-block-1')
    // An offset addresses the joined projection, so a prompt's slice is exactly the paragraph's text.
    const epsilon = request.units[2]
    if (epsilon === undefined) throw new Error('the plan carried no unit on page 2')
    expect(PDF_TEXT.slice(epsilon.sourceOffset, epsilon.sourceOffset + epsilon.sourceLength)).toBe('Epsilon zeta')
  })

  it('reports the translation standing on the original layer and opens that layer from the switch (S1)', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const index: TranslationIndex = {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'ready', textHash: 't1' },
        { id: 'page-2-block-1', sourceHash: 'a3', kind: 'block', page: 2, sourceOffset: 26, sourceLength: 12, status: 'missing' },
      ],
    }
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      translation: { index, bodies: new Map([['page-1-block-1', '一']]) },
      catalog: catalogOf('tr-pdf', 1, 2),
    })

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '2' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    await waitFor(() => {
      expect((ui.getByRole('button', { name: interactionZh['reading.pdfNextPage'] }) as HTMLButtonElement).disabled).toBe(true)
    })

    // S1: one header, one overflow, the switch on 原文, and how far the translation got — all in the
    // chrome of the page the reader is already on.
    expect(ui.container.querySelectorAll('[data-bq-reading-header]').length).toBe(1)
    expect(ui.container.querySelectorAll('[data-bq-reading-overflow]').length).toBe(1)
    expect(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }).getAttribute('aria-pressed'))
      .toBe('true')
    expect(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }).getAttribute('aria-pressed'))
      .toBe('false')
    const chip = await waitFor(() => {
      const element = ui.container.querySelector('[data-bq-translation-progress]')
      expect(element).not.toBeNull()
      return element
    })
    // The original layer names the layer the standing belongs to: beside it the document is untranslated,
    // and the chip is both the report and the way into that layer.
    expect(chip?.textContent).toBe(
      interactionZh['translation.standing'].replace('{ready}', '1').replace('{total}', '2'),
    )
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
    expect(ui.container.querySelector('[data-bq-translation-flow]')).toBeNull()

    // The switch opens the translation the document already has, at the page the reader is on. Nothing is
    // asked of the Host, because the translation exists.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    expect(ui.variant()).toEqual({ translationId: 'tr-pdf' })
    expect(ui.openTranslation).not.toHaveBeenCalled()
    expect(ui.state().location).toMatchObject({ page: 2 })
    expect(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }).getAttribute('aria-pressed'))
      .toBe('true')
  })

  it('does not render or redispatch the previous translation while the next index loads', async () => {
    let finishBatch!: () => void
    const batch = new Promise<void>(resolve => { finishBatch = resolve })
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: blockIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
    })
    ui.translateBatch.mockImplementation(() => batch)
    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-translation-flow]')?.textContent).toContain('第一段译文。') })
    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(1) })

    let resolveIndex!: (index: TranslationIndex | undefined) => void
    const pending = new Promise<TranslationIndex | undefined>(resolve => { resolveIndex = resolve })
    ui.translationIndex.mockImplementation(() => pending)
    act(() => { ui.actions.openTranslation({ translationId: 'tr-other' }) })
    expect(ui.variant()).toEqual({ translationId: 'tr-other' })
    expect(ui.container.querySelector('[data-bq-translation-flow]')?.textContent ?? '').not.toContain('第一段译文。')
    await act(async () => { await Promise.resolve() })
    expect(ui.translateBatch).toHaveBeenCalledTimes(1)
    finishBatch()
    await act(async () => { await Promise.resolve() })
    expect(ui.translateBatch).toHaveBeenCalledTimes(1)
    resolveIndex(undefined)
  })

  it('node switch: A to B resets model override and pause state', async () => {
    const a = blockIndex()
    const b: TranslationIndex = {
      ...a,
      translationId: 'tr-y',
      provider: 'fixture',
      model: 'other',
      modelName: 'Other',
      engineSessionId: 'engine-2',
      units: a.units.map(unit => unit.id === 'block-1' ? { ...unit, textHash: 't2' } : unit),
    }
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translations: new Map([
        ['tr-x', { index: a, bodies: new Map([['block-1', '甲']]) }],
        ['tr-y', { index: b, bodies: new Map([['block-1', '乙']]) }],
      ]),
      models: [{ id: 'fixture', name: 'Fixture', models: [{ id: 'model', name: 'Model' }, { id: 'override', name: 'Override' }] }],
    })
    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-translation-flow]')?.textContent).toContain('甲') })
    const model = ui.container.querySelector<HTMLSelectElement>('select.bq-header-model')
    expect(model).not.toBeNull()
    fireEvent.change(model as HTMLSelectElement, { target: { value: JSON.stringify(['fixture', 'override']) } })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-translation-model-note]')).not.toBeNull() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.pause'] }))
    await waitFor(() => { expect(ui.getByRole('button', { name: interactionZh['translation.resume'] })).not.toBeNull() })

    act(() => { ui.actions.openTranslation({ translationId: 'tr-y' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-translation-flow]')?.textContent).toContain('乙') })
    const bModel = ui.container.querySelector<HTMLSelectElement>('select.bq-header-model')
    expect(bModel?.value).toBe(JSON.stringify(['fixture', 'other']))
    expect(ui.container.querySelector('[data-bq-translation-model-note]')).toBeNull()
    expect(ui.getByRole('button', { name: interactionZh['translation.pause'] })).toBeTruthy()
    await waitFor(() => {
      expect(ui.translateBatch.mock.calls.filter(([request]) => request.translationId === 'tr-y')).toHaveLength(1)
    })
  })

  /**
   * A translation whose second paragraph the queue gave up on and whose last batch hit the model quota: the
   * standing both language layers must report, and the reason they must report it with.
   */
  function failedIndex(): TranslationIndex {
    const base = blockIndex()
    return {
      ...base,
      units: base.units.map(unit => (unit.id === 'block-2' ? { ...unit, status: 'failed' as const } : unit)),
      lastError: { message: 'usage limit reached for this key', code: 'QUOTA', updatedAt: '2026-11-22T00:00:00.000Z' },
    }
  }

  it('reports a failed translation on the original layer and opens that layer from the chip (S5)', async () => {
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: failedIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
      catalog: catalogOf('tr-x', 1, 2),
    })

    ui.open(ROOT_PATH)
    // S5: the reader still on the original page learns that a paragraph failed, on which layer, and why.
    const chip = await waitFor(() => {
      const element = ui.container.querySelector<HTMLElement>('[data-bq-translation-progress]')
      expect(element?.textContent).toBe(
        interactionZh['translation.standingFailed']
          .replace('{ready}', '1').replace('{total}', '2').replace('{failed}', '1'),
      )
      return element
    })
    if (chip === null) throw new Error('the original layer rendered no standing')
    expect(chip.tagName).toBe('BUTTON')
    expect(chip.getAttribute('title')).toBe(interactionZh['translation.failureQuota'])
    // The page the reader was on is still the page behind it.
    expect(ui.container.querySelector('[data-bq-translation-flow]')).toBeNull()

    // The chip is also the way into the layer it reports; the translation already exists, so nothing is
    // asked of the Host.
    fireEvent.click(chip)
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-translation-flow]')).not.toBeNull() })
    expect(ui.variant()).toEqual({ translationId: 'tr-x' })
    expect(ui.openTranslation).not.toHaveBeenCalled()
  })

  it('names one failure reason on both language layers of the same translation (S5)', async () => {
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: failedIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
      catalog: catalogOf('tr-x', 1, 2),
    })

    ui.open(ROOT_PATH)
    const originalReason = await waitFor(() => {
      const element = ui.container.querySelector<HTMLElement>('[data-bq-translation-progress]')
      expect(element?.getAttribute('title')).toBe(interactionZh['translation.failureQuota'])
      return element?.getAttribute('title')
    })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    // The translation layer's own notice reads the same index: one reason, one failed count, both layers.
    const notice = await waitFor(() => {
      const element = ui.container.querySelector('[data-bq-translation-failure]')
      expect(element).not.toBeNull()
      return element
    })
    expect(notice?.textContent).toBe(
      interactionZh['translation.failedWithReason']
        .replace('{count}', '1').replace('{reason}', interactionZh['translation.failureQuota']),
    )
    expect(originalReason).toBe(interactionZh['translation.failureQuota'])
    // Coming back to the original layer keeps the same standing and the same reason. The quota failure
    // auto-paused the queue, which that layer reports too: a pause is not lost by switching the layer.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }))
    const paused = `${interactionZh['translation.standingFailed']
      .replace('{ready}', '1').replace('{total}', '2').replace('{failed}', '1')}·${interactionZh['translation.activityPaused']}`
    const back = await waitFor(() => {
      const element = ui.container.querySelector<HTMLElement>('[data-bq-translation-progress]')
      expect(element?.textContent).toBe(paused)
      return element
    })
    expect(back?.getAttribute('title')).toBe(interactionZh['translation.failureQuota'])
  })

  it('asks for a translation from the layer switch and stays on the same page when cancelled (S2)', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const ui = mount({ documents: { [PDF_PATH]: loadedPdf() } })

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '2' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    await waitFor(() => {
      expect((ui.getByRole('button', { name: interactionZh['reading.pdfNextPage'] }) as HTMLButtonElement).disabled).toBe(true)
    })

    // A document with no translation asks for one from the same gesture: the switch names what it will do.
    expect(ui.queryByRole('dialog')).toBeNull()
    expect(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }).getAttribute('title'))
      .toBe(interactionZh['translation.action'])
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))

    await waitFor(() => { expect(ui.getByRole('option', { name: 'Model' })).toBeTruthy() })
    // One dialog over the page the reader was reading; the page stays where it was behind it.
    expect(ui.getAllByRole('dialog').length).toBe(1)
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')

    // The dialog's own Cancel; its close cross carries the same name.
    fireEvent.click(ui.getAllByRole('button', { name: interactionZh['translation.cancel'] }).at(-1) as HTMLElement)
    await waitFor(() => { expect(ui.queryByRole('dialog')).toBeNull() })
    expect(ui.variant()).toBeUndefined()
    expect(ui.state().location).toMatchObject({ page: 2 })
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
    expect(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }).getAttribute('aria-pressed'))
      .toBe('true')
  })

  it('closes the document from the header on both layers and returns to the original from the switch', async () => {
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: blockIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
    })

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-translation-flow]')).not.toBeNull() })

    // The back control leaves the document on the translation layer as it does on the original one; the
    // layer switch is the only control that changes which projection the body shows.
    const back = ui.getByRole('button', { name: interactionZh['reading.back'] })
    expect(back.getAttribute('title')).toBe(interactionZh['reading.back'])
    fireEvent.click(back)
    expect(ui.closeDocument).toHaveBeenCalledOnce()
    expect(ui.variant()).toEqual({ translationId: 'tr-x' })

    // The original half of the switch restores the original projection with the variant gone.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }))
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    expect(ui.variant()).toBeUndefined()
    expect(ui.container.querySelector('[data-bq-translation-flow]')).toBeNull()
    expect(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }).getAttribute('aria-pressed')).toBe('true')
  })

  it('shows the source passage of a waiting paragraph and keeps it out of the quotable units', async () => {
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: blockIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
    })

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    // D12: the second block has no body yet, so the panel slices its source from the committed document
    // instead of leaving the reader with a blank line.
    const pending = await waitFor(() => {
      const paragraph = ui.container.querySelector<HTMLElement>('[data-bq-pending-units="block-2"]')
      expect(paragraph?.textContent).toBe('Some **bold** fact here.\n')
      return paragraph
    })
    if (pending === null) throw new Error('the variant rendered no waiting paragraph')
    expect(pending.hasAttribute('data-bq-unit')).toBe(false)
    expect(pending.getAttribute('data-bq-pending-mark')).toBe(interactionZh['translation.pendingMark'])

    // A selection inside that source text names no translation unit: the layer kept those words, so the
    // quote is the document's and is named as the original layer.
    selectFragment(pending, 0, 4)
    await act(async () => {})
    expect(ui.container.querySelector('[data-bq-selection-layer]')?.textContent)
      .toBe(interactionZh['selection.layerOriginal'])
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('Some')
  })

  it('keeps the PDF controls and the translation tools in one tool row with a single overflow', async () => {
    const index: TranslationIndex = {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'ready', textHash: 't1' },
        { id: 'page-1-block-2', sourceHash: 'a2', kind: 'block', page: 1, sourceOffset: 12, sourceLength: 12, status: 'missing' },
      ],
    }
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      translation: { index, bodies: new Map([['page-1-block-1', '第一段译文。']]) },
    })

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-pdf-toolbar]')).not.toBeNull() })
    // The layer switch is the only way into the translation, so no second translate entry exists.
    expect(ui.queryByRole('button', { name: interactionZh['translation.action'] })).toBeNull()

    act(() => { ui.actions.openTranslation({ translationId: 'tr-pdf' }) })

    await waitFor(() => {
      const chip = ui.container.querySelector('[data-bq-translation-progress]')
      expect(chip?.textContent).toBe(
        interactionZh['translation.progressCompact'].replace('{ready}', '1').replace('{total}', '2'),
      )
      expect(chip?.getAttribute('aria-label')).toBe(
        interactionZh['translation.progress'].replace('{ready}', '1').replace('{total}', '2'),
      )
    })
    expect(ui.container.querySelector('.bq-reading-variant-sub')?.textContent).toBe('中文')
    // The document's own controls stay on the translation layer: one tool row serves both layers, and the
    // translation adds its own tools to it instead of opening a second header.
    const tools = ui.container.querySelector('[data-bq-reading-tools]')
    expect(tools?.querySelector('[data-bq-pdf-toolbar]')).not.toBeNull()
    expect(tools?.querySelector('[data-bq-translation-progress]')).not.toBeNull()
    expect(tools?.querySelector('.bq-reading-variant-controls')).not.toBeNull()
    expect(ui.container.querySelectorAll('[data-bq-reading-header]').length).toBe(1)
    expect(ui.container.querySelectorAll('[data-bq-reading-overflow]').length).toBe(1)
    expect(ui.container.querySelectorAll('[data-bq-reading-tools]').length).toBe(1)
    expect(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }).getAttribute('aria-pressed'))
      .toBe('true')

    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.pause'] }))
    expect(ui.getByRole('button', { name: interactionZh['translation.resume'] })).toBeTruthy()

    act(() => { ui.actions.openOriginal() })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-pdf-toolbar]')).not.toBeNull() })
    // Returning to the original layer keeps the one header and reduces the row to the document's tools.
    expect(ui.container.querySelectorAll('[data-bq-reading-overflow]').length).toBe(1)
    expect(ui.container.querySelector('[data-bq-reading-tools] .bq-reading-variant-controls')).toBeNull()
  })

  it('shows in-flight batches and the last response in the status line', async () => {
    const gates: (() => void)[] = []
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000)
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: queuedIndex(12), bodies: new Map() },
    })
    ui.translateBatch.mockImplementation(() => new Promise<void>((resolve) => { gates.push(() => { resolve() }) }))

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })
    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(2) })

    const activity = (): string =>
      [...ui.container.querySelectorAll('[data-bq-translation-activity],[data-bq-translation-failed]')]
        .map(element => element.textContent).join(' · ')
    // Two batches are out at once, so the line says two; a still unit counter could not.
    expect(activity()).toBe(interactionZh['translation.activity'].replace('{count}', '2'))

    // The first batch answers 1.5s after it was sent: the one still out stays named, with the wait added.
    clock.mockReturnValue(2_500)
    await act(async () => { gates[0]?.() })
    expect(activity()).toBe([
      interactionZh['translation.activity'].replace('{count}', '1'),
      interactionZh['translation.activityRecent'].replace('{seconds}', '1.5'),
    ].join(' · '))

    // The last batch answers with nothing left out: the wait since it is the whole report.
    clock.mockReturnValue(3_000)
    await act(async () => { gates[1]?.() })
    expect(activity()).toBe(interactionZh['translation.activityRecent'].replace('{seconds}', '2'))
  })

  it('counts failed paragraphs and retries them from the status line', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const failed: TranslationUnitMeta = {
      id: 'block-1', sourceHash: 'source-1', kind: 'block', sourceOffset: 0, sourceLength: 2, status: 'failed',
    }
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: { ...blockIndex(), units: [failed] }, bodies: new Map() },
    })
    ui.translateBatch.mockRejectedValue(new Error('gateway/refused'))

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    // Three attempts, then the queue leaves the paragraph to the reader: the line names it and offers
    // the retry entry instead of retrying silently.
    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(3) })
    const activity = (): string =>
      [...ui.container.querySelectorAll('[data-bq-translation-activity],[data-bq-translation-failed]')]
        .map(element => element.textContent).join(' · ')
    await waitFor(() => {
      expect(activity()).toContain(interactionZh['translation.failedCount'].replace('{count}', '1'))
    })

    // A paused queue still reports the failure, and the retry entry stays usable: retrying is the
    // gesture a paused reader made.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.pause'] }))
    expect(activity()).toContain(interactionZh['translation.activityPaused'])
    // The next attempt hangs, so the retried pass stays visible instead of racing three more failures.
    ui.translateBatch.mockImplementation(() => new Promise<void>(() => {}))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.retry'] }))
    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(4) })

    // Clearing the spent attempts is what puts the paragraph back in the next pass, and the click
    // resumed the queue: the pause control is offered again, beside the batch now out.
    expect(ui.getByRole('button', { name: interactionZh['translation.pause'] })).toBeTruthy()
    expect(ui.queryByRole('button', { name: interactionZh['translation.resume'] })).toBeNull()
    expect(activity()).toContain(interactionZh['translation.activity'].replace('{count}', '1'))
  })

  it('names a paragraph whose transport attempts are spent while the index still says missing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const waiting: TranslationUnitMeta = {
      id: 'block-1',
      sourceHash: translationTextHash('# Release notes'),
      kind: 'block',
      sourceOffset: 0,
      sourceLength: '# Release notes'.length,
      status: 'missing',
      textHash: undefined,
    }
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: { ...blockIndex(), units: [waiting] }, bodies: new Map() },
    })
    ui.translateBatch.mockRejectedValue(new Error('gateway/refused'))

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(3) })
    await waitFor(() => {
      expect(ui.container.querySelector('[data-bq-translation-failed]')?.textContent)
        .toBe(interactionZh['translation.failedCount'].replace('{count}', '1'))
    })
  })

  it('names the engine reason a failed batch recorded', async () => {
    const failed: TranslationUnitMeta = {
      id: 'block-1',
      sourceHash: translationTextHash('# Release notes'),
      kind: 'block',
      sourceOffset: 0,
      sourceLength: '# Release notes'.length,
      status: 'failed',
    }
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: {
        index: {
          ...blockIndex(),
          units: [failed],
          lastError: { message: '429: Usage limit reached for 5 hour.', code: 'QUOTA', updatedAt: 'now' },
        },
        bodies: new Map(),
      },
    })

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    await waitFor(() => {
      expect(ui.container.querySelector('[data-bq-translation-failure]')?.textContent).toBe(
        interactionZh['translation.failedWithReason']
          .replace('{count}', '1')
          .replace('{reason}', interactionZh['translation.failureQuota']),
      )
    })
    expect(ui.container.querySelector('[data-bq-translation-failed]')?.getAttribute('title'))
      .toContain('Usage limit')
  })

  it('pauses the queue on a quota failure instead of burning further batches', async () => {
    const failed: TranslationUnitMeta = {
      id: 'block-1',
      sourceHash: translationTextHash('# Release notes'),
      kind: 'block',
      sourceOffset: 0,
      sourceLength: '# Release notes'.length,
      status: 'failed',
    }
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: {
        index: {
          ...blockIndex(),
          units: [failed],
          lastError: { message: '429: Usage limit reached.', code: 'QUOTA', updatedAt: 'now' },
        },
        bodies: new Map(),
      },
    })

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    await waitFor(() => {
      expect(ui.getByRole('button', { name: interactionZh['translation.resume'] })).toBeTruthy()
    })
    expect(ui.translateBatch).not.toHaveBeenCalled()
  })

  it('keeps the model select to model names only', async () => {
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: blockIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
    })
    ui.translationModels.mockResolvedValue([
      { id: 'zai', name: 'Z.ai', models: [{ id: 'glm-5.3', name: 'GLM-5.3' }] },
    ])

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    const select = await ui.findByLabelText(interactionZh['translation.model']) as HTMLSelectElement
    // D14: the option names the model and nothing else — no speed tier, no note about when the switch
    // takes effect; the wait is the status line's business.
    expect([...select.options].map(option => option.textContent)).toEqual(['GLM-5.3'])
  })

  it('sends two batches at once and refills a slot as the index settles one', async () => {
    const gates: (() => void)[] = []
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: queuedIndex(18), bodies: new Map() },
    })
    ui.translateBatch.mockImplementation(() => new Promise<void>((resolve) => { gates.push(() => { resolve() }) }))

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    // Both slots fill from one packing pass: the second call is sent while the first is still pending.
    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(2) })
    expect(ui.translateBatch.mock.calls.map(call => call[0].units.map(unit => unit.id))).toEqual([
      ['block-1', 'block-2', 'block-3', 'block-4', 'block-5', 'block-6'],
      ['block-7', 'block-8', 'block-9', 'block-10', 'block-11', 'block-12'],
    ])
    // Nothing has settled, and no third batch goes out: two is the ceiling.
    await act(async () => {})
    expect(ui.translateBatch).toHaveBeenCalledTimes(2)

    // The first batch lands, so its slot takes the next units the index still calls missing.
    await act(async () => { gates[0]?.() })
    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(3) })
    expect(ui.translateBatch.mock.calls[2]?.[0].units.map(unit => unit.id))
      .toEqual(['block-13', 'block-14', 'block-15', 'block-16', 'block-17', 'block-18'])
  })

  it('keeps a batch inside the character budget', async () => {
    const gates: (() => void)[] = []
    const units: TranslationUnitMeta[] = ['big-1', 'big-2', 'big-3'].map((id, index) => ({
      id, sourceHash: `source-${index}`, kind: 'block', sourceOffset: index * 2, sourceLength: 2500, status: 'missing',
    }))
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: { ...blockIndex(), units }, bodies: new Map() },
    })
    ui.translateBatch.mockImplementation(() => new Promise<void>((resolve) => { gates.push(() => { resolve() }) }))

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    // Two 2500-character units would be over the 4000 budget, so each batch carries one of them.
    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(2) })
    expect(ui.translateBatch.mock.calls.map(call => call[0].units.map(unit => unit.id)))
      .toEqual([['big-1'], ['big-2']])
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

  it('in-place: keeps the same page card across the language layer', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    stubPageLayout()
    const index: TranslationIndex = {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'ready', textHash: 't1' },
        { id: 'page-2-block-1', sourceHash: 'a3', kind: 'block', page: 2, sourceOffset: 26, sourceLength: 12, status: 'ready', textHash: 't2' },
      ],
    }
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      translation: { index, bodies: new Map([['page-1-block-1', '一'], ['page-2-block-1', '二']]) },
    })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const cards = [...ui.container.querySelectorAll<HTMLElement>('[data-bq-pdf-page]')]
    const card = ui.container.querySelector('[data-bq-pdf-page="1"]')
    expect(cards.length).toBe(PDF_PAGES.length)

    act(() => { ui.actions.openTranslation({ translationId: 'tr-pdf' }) })
    await waitFor(() => { expect(card?.querySelector('[data-bq-inplace]')).not.toBeNull() })

    // No page is rebuilt: every card element is the very same node, in the same order — element identity,
    // not an equal copy of the markup.
    const kept = [...ui.container.querySelectorAll<HTMLElement>('[data-bq-pdf-page]')]
    expect(kept.length).toBe(cards.length)
    kept.forEach((element, index) => { expect(element).toBe(cards[index]) })
    // The translation is drawn inside that card's in-place layer, at the block's own rectangle, not in a
    // flow of its own.
    const layer = card?.querySelector('[data-bq-inplace]')
    expect(layer).not.toBeNull()
    const block = layer?.querySelector('[data-bq-inplace-block="page-1-block-1"]')
    expect(block?.getAttribute('data-bq-rect')).toMatch(/^[\d.]+,[\d.]+,[\d.]+,[\d.]+$/)
    expect((block?.textContent ?? '').trim()).toBe('一')
    expect(ui.container.querySelector('[data-bq-translation-flow]')).toBeNull()
  })

  it('switch identity: the language layers keep every page card node', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      catalog: catalogOf('tr-pdf', 2, 2),
      translation: pdfTranslation(),
    })
    const cards = (): HTMLElement[] => [...ui.container.querySelectorAll<HTMLElement>('[data-bq-pdf-page]')]
    const expectKept = (before: readonly HTMLElement[]): void => {
      const now = cards()
      expect(now.length).toBe(before.length)
      now.forEach((element, index) => { expect(element).toBe(before[index]) })
    }

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const original = cards()
    expect(original.length).toBe(PDF_PAGES.length)

    // The header switch is the consumer entry; every direction reuses the same card elements.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    expectKept(original)
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }))
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).toBeNull() })
    expectKept(original)
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    expectKept(original)
  })

  it('switch geometry: page size, text column, zoom and scroll position survive the switch', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    stubPageLayout()
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      catalog: catalogOf('tr-pdf', 2, 2),
      translation: pdfTranslation(),
    })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const body = ui.container.querySelector<HTMLElement>('[data-bq-reading-body]') as HTMLElement
    const card = ui.container.querySelector<HTMLElement>('[data-bq-pdf-page="1"]') as HTMLElement
    const surface = card.querySelector<HTMLElement>('.bq-pdf-surface') as HTMLElement
    // The reader stands mid-page, not at its top.
    body.scrollTop = 300
    const before = { width: card.style.width, height: card.style.height, zoom: surface.style.transform, scrollTop: body.scrollTop }
    expect(before.width).not.toBe('')
    expect(before.height).not.toBe('')
    expect(before.zoom).toMatch(/scale\(/)

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    await waitFor(() => { expect(card.querySelector('[data-bq-inplace]')).not.toBeNull() })
    expect(card.style.width).toBe(before.width)
    expect(card.style.height).toBe(before.height)
    expect(surface.style.transform).toBe(before.zoom)
    expect(body.scrollTop).toBe(before.scrollTop)

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }))
    await waitFor(() => { expect(card.querySelector('[data-bq-inplace]')).toBeNull() })
    expect(card.style.width).toBe(before.width)
    expect(card.style.height).toBe(before.height)
    expect(surface.style.transform).toBe(before.zoom)
    expect(body.scrollTop).toBe(before.scrollTop)
  })

  it('switch retired: the translation flow, page table and per-page badge are gone, and the text layer hides', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      catalog: catalogOf('tr-pdf', 2, 2),
      translation: pdfTranslation(),
    })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    // The original layer keeps its selectable text layer, and no layer draws a badge of its own.
    expect(ui.getByRole('button', { name: interactionZh['reading.textLayer'] })).toBeTruthy()
    expect(ui.container.querySelector('[data-bq-pdf-badge]')).toBeNull()

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    // The translation is the same cards with covered words: no flow of its own, no page table, no second
    // folio.
    expect(ui.container.querySelector('[data-bq-translation-flow]')).toBeNull()
    expect(ui.container.querySelector('.bq-translation-page')).toBeNull()
    expect(ui.container.querySelector('[data-bq-pdf-badge]')).toBeNull()
    // The selectable text layer is the original's words, so the translation layer hides its switch and
    // leaves the page's own text unselected underneath.
    expect(ui.queryByRole('button', { name: interactionZh['reading.textLayer'] })).toBeNull()
    expect([...ui.container.querySelectorAll('[data-bq-pdf-text]')].map(element => element.getAttribute('data-bq-pdf-text')))
      .toEqual(['plain', 'plain'])
  })

  it('switch other elements: the raster and the uncovered page text stay under the covered words', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    retainPdfDocument(PDF_PAGES, rasterizingPdfDocument(), new AbortController().signal)
    stubCardLayout()
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      catalog: catalogOf('tr-pdf', 2, 2),
      translation: pdfTranslation(),
    })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const card = ui.container.querySelector<HTMLElement>('[data-bq-pdf-page="1"]') as HTMLElement

    // The page raster lands: its images, tables and ruled lines are the page's own pixels.
    act(() => { ManualIntersectionObserver.last?.show(card, true) })
    const image = await waitFor(() => {
      const found = card.querySelector<HTMLImageElement>('img.bq-pdf-image')
      expect(found).not.toBeNull()
      return found
    })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    await waitFor(() => { expect(card.querySelector('[data-bq-inplace]')).not.toBeNull() })
    // The same raster stays — the page's images, tables and lines are its own pixels — and the text the
    // layer did not replace stays where it was; the covered passage has left the projection.
    expect(card.querySelector('img.bq-pdf-image')).toBe(image)
    expect(card.querySelector('.bq-pdf-text')?.textContent).toBe('一\n\nGamma delta')
    expect(card.querySelector('[data-bq-inplace]')?.querySelector('img')).toBeNull()
    // The book's printed folio is part of the page; the view adds no badge of its own.
    expect(ui.container.querySelectorAll('[data-bq-pdf-badge]').length).toBe(0)
    // The translation covers its own paragraph's lines, not the whole page.
    expect(card.querySelectorAll('[data-bq-inplace-patch]').length).toBe(1)
  })

  it('in-place quote: a selection inside a translated paragraph is a quote of the translation', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      catalog: catalogOf('tr-pdf', 2, 2),
      translation: pdfTranslation(),
    })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    const paragraph = await waitFor(() => {
      const found = ui.container.querySelector<HTMLElement>('[data-bq-inplace] [data-bq-unit="page-1-block-1"]')
      expect(found).not.toBeNull()
      return found
    })
    if (paragraph === null) throw new Error('the drawn paragraph is missing')

    selectFragment(paragraph, 0, 1)
    await act(async () => {})
    // The overlay names the layer the words came from, and the quote is the translation's own text.
    expect(ui.container.querySelector('[data-bq-selection-layer]')?.textContent)
      .toBe(interactionZh['selection.layerTranslation'])
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('一')

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))
    await waitFor(() => { expect(ui.confirmTranslationQuoteFork).toHaveBeenCalledOnce() })
    expect(ui.confirmTranslationQuoteFork.mock.calls[0]?.[0]).toMatchObject({
      translationId: 'tr-pdf', unitId: 'page-1-block-1', quote: '一', start: 0, end: 1,
    })
    expect(ui.confirmQuoteFork).not.toHaveBeenCalled()
  })

  it('in-place source quote: a selection of kept source text quotes the document', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      catalog: catalogOf('tr-pdf', 2, 2),
      translation: pdfTranslation(),
    })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    const kept = await waitFor(() => {
      const found = ui.container.querySelector<HTMLElement>('[data-bq-pdf-page="1"] .bq-pdf-text-plain')
      expect(found?.textContent).toBe('\n\nGamma delta')
      return found
    })
    if (kept === null) throw new Error('the kept page text is missing')

    // The untranslated passage is the document's own words: its quote is the original layer's.
    selectFragment(kept, 2, 7)
    await act(async () => {})
    expect(ui.container.querySelector('[data-bq-selection-layer]')?.textContent)
      .toBe(interactionZh['selection.layerOriginal'])
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('Gamma')

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))
    await waitFor(() => { expect(ui.confirmQuoteFork).toHaveBeenCalledOnce() })
    const request = ui.confirmQuoteFork.mock.calls[0]?.[0]
    expect(request).toMatchObject({ documentPath: PDF_PATH })
    // The fork measures the projection the reader selected in: the covered words are not in it.
    expect(request?.renderedText).toContain('Gamma delta')
    expect(request?.renderedText).not.toContain('Alpha beta')
    expect(ui.confirmTranslationQuoteFork).not.toHaveBeenCalled()
  })

  it('in-place projection: covered words leave the text, and no patch or mark becomes text', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      catalog: catalogOf('tr-pdf', 2, 2),
      translation: projectionTranslation(),
    })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')).not.toBeNull() })

    const body = readingBody(ui.container)
    const pageOne = ui.container.querySelector<HTMLElement>('[data-bq-pdf-page="1"]') as HTMLElement
    // The covered passage has left the projection; the translation stands in its place.
    expect(body.textContent).not.toContain('Alpha beta')
    expect(body.textContent).toContain('一')
    // A paragraph the layer kept stays: its words are still the document's, marked as waiting.
    expect([...pageOne.querySelectorAll('.bq-pdf-text-plain')].map(element => element.textContent).join('')).toBe('\n\nGamma delta')
    expect(pageOne.querySelector('[data-bq-inplace-waiting="page-1-block-2"]')?.getAttribute('data-bq-mark'))
      .toBe(interactionZh['translation.pendingMark'])
    expect(body.textContent).not.toContain(interactionZh['translation.pendingMark'])
    // Coverage is shape, not text: every patch is an empty, hidden rectangle.
    const patches = [...body.querySelectorAll('[data-bq-inplace-patch]')]
    expect(patches.length).toBeGreaterThan(0)
    for (const patch of patches) expect(patch.textContent).toBe('')
  })

  it('complex page: a page the layer cannot pour keeps its original and marks it', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, monospacePdfDocument(), new AbortController().signal)
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      catalog: catalogOf('tr-pdf', 2, 2),
      translation: pdfTranslation(),
    })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))

    const pageOne = ui.container.querySelector<HTMLElement>('[data-bq-pdf-page="1"]') as HTMLElement
    await waitFor(() => { expect(pageOne.querySelector('[data-bq-inplace]')).not.toBeNull() })
    // A code listing is not poured: its pixels stay the page's own, and the mark says why.
    expect(pageOne.querySelector('.bq-inplace-line')).toBeNull()
    expect(pageOne.querySelector('[data-bq-inplace-patch]')).toBeNull()
    expect(pageOne.querySelector('[data-bq-inplace-waiting]')?.getAttribute('data-bq-mark'))
      .toBe(interactionZh['translation.complexMark'])
    expect(pageOne.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta\n\nGamma delta')
  })

  it('complex page: a zero-unit complex page still carries the page\'s own mark', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, monospacePdfDocument(), new AbortController().signal)
    const base = pdfTranslation()
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      catalog: catalogOf('tr-pdf', 2, 2),
      // The page's layout was refused, so the plan made no unit for it: only the other page is planned.
      translation: {
        index: { ...base.index, units: base.index.units.filter(unit => unit.page !== 1) },
        bodies: base.bodies,
      },
    })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))

    const pageOne = ui.container.querySelector<HTMLElement>('[data-bq-pdf-page="1"]') as HTMLElement
    await waitFor(() => { expect(pageOne.querySelector('[data-bq-inplace]')).not.toBeNull() })
    // The mark is the page's, not a unit's: a page with no unit still says why it keeps its original.
    const marks = [...pageOne.querySelectorAll<HTMLElement>('[data-bq-inplace-waiting]')]
    expect(marks.length).toBe(1)
    expect(marks[0]?.getAttribute('data-bq-mark')).toBe(interactionZh['translation.complexMark'])
    expect(pageOne.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(pageOne.querySelector('[data-bq-inplace-patch]')).toBeNull()
    expect(pageOne.querySelector('.bq-inplace-line')).toBeNull()
    expect(pageOne.querySelector('.bq-pdf-text-plain')?.textContent).toBe('Alpha beta\n\nGamma delta')
  })

  it('in-place degradation: a page without text content keeps its original text and marks every unit', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, textlessPdfDocument(), new AbortController().signal)
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      catalog: catalogOf('tr-pdf', 2, 2),
      translation: pdfTranslation(),
    })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))

    const pageOne = ui.container.querySelector<HTMLElement>('[data-bq-pdf-page="1"]') as HTMLElement
    await waitFor(() => { expect(pageOne.querySelector('[data-bq-inplace]')).not.toBeNull() })
    // No geometry means no coverage: the original text stays whole and every unit carries its mark.
    expect(pageOne.textContent).toBe('Alpha beta\n\nGamma delta')
    expect(pageOne.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(pageOne.querySelector('[data-bq-inplace-patch]')).toBeNull()
    expect([...pageOne.querySelectorAll('[data-bq-inplace-waiting]')].map(element => element.getAttribute('data-bq-mark')))
      .toEqual([interactionZh['translation.pendingMark']])
  })

  it('carries the reading location across the language layers (S9)', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const index: TranslationIndex = {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'ready', textHash: 't1' },
        { id: 'page-2-block-1', sourceHash: 'a3', kind: 'block', page: 2, sourceOffset: 26, sourceLength: 12, status: 'ready', textHash: 't2' },
      ],
    }
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      translation: { index, bodies: new Map([['page-1-block-1', '一'], ['page-2-block-1', '二']]) },
    })

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '2' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    await waitFor(() => {
      expect((ui.getByRole('button', { name: interactionZh['reading.pdfNextPage'] }) as HTMLButtonElement).disabled).toBe(true)
    })

    // Opening the translation records where the reader is; returning restores the same page.
    act(() => { ui.actions.openTranslation({ translationId: 'tr-pdf' }) })
    expect(ui.state().location).toMatchObject({ page: 2 })
    act(() => { ui.actions.openOriginal() })
    expect(ui.state().location).toMatchObject({ page: 2 })
    await waitFor(() => {
      expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
    })
  })

  it('puts the recorded page back again once the page cards take the document\'s page size', async () => {
    vi.stubGlobal('IntersectionObserver', ManualIntersectionObserver)
    retainPdfDocument(PDF_PAGES, rasterizingPdfDocument(), new AbortController().signal)
    stubCardLayout()
    const index: TranslationIndex = {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'ready', textHash: 't1' },
        { id: 'page-2-block-1', sourceHash: 'a3', kind: 'block', page: 2, sourceOffset: 26, sourceLength: 12, status: 'ready', textHash: 't2' },
      ],
    }
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      translation: { index, bodies: new Map([['page-1-block-1', '一'], ['page-2-block-1', '二']]) },
    })
    const card = (pageNumber: number): HTMLElement =>
      ui.container.querySelector(`[data-bq-pdf-page="${String(pageNumber)}"]`) as HTMLElement
    // The reader puts a page 12 pixels below the top of the body.
    const cardTop = (pageNumber: number): number => card(pageNumber).getBoundingClientRect().top

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '2' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    expect(cardTop(2)).toBeCloseTo(12, 6)

    // The cards come back before any page rasterized: they stand at the assumed page size, and the page is
    // put back against it.
    act(() => { ui.actions.openTranslation({ translationId: 'tr-pdf' }) })
    act(() => { ui.actions.openOriginal() })
    expect(cardTop(2)).toBeCloseTo(12, 6)

    // The first raster hands the cards a page taller than the assumed one. Every card below the first
    // moves down, and the recorded page is put back under the reader instead of drifting away.
    const assumed = card(1).getBoundingClientRect().height
    act(() => { ManualIntersectionObserver.last?.show(card(1), true) })
    await waitFor(() => { expect(card(1).getBoundingClientRect().height).toBeGreaterThan(assumed) })
    expect(cardTop(2)).toBeCloseTo(12, 6)

    // A later return finds the cards at the document's page size from their first paint, so the page is
    // where the reader left it as soon as the cards are back.
    act(() => { ui.actions.openTranslation({ translationId: 'tr-pdf' }) })
    act(() => { ui.actions.openOriginal() })
    expect(card(1).getBoundingClientRect().height).toBeGreaterThan(assumed)
    expect(cardTop(2)).toBeCloseTo(12, 6)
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

  it('moves the translated flow from the shared page control and records the page it lands on', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    stubPageLayout()
    const index: TranslationIndex = {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'ready', textHash: 't1' },
        { id: 'page-2-block-1', sourceHash: 'a3', kind: 'block', page: 2, sourceOffset: 26, sourceLength: 12, status: 'ready', textHash: 't2' },
      ],
    }
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      translation: { index, bodies: new Map([['page-1-block-1', '一'], ['page-2-block-1', '二']]) },
    })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-pdf' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    const body = ui.container.querySelector('[data-bq-reading-body]') as HTMLElement
    expect(body.scrollTop).toBe(0)

    // One page at the width the stubbed layout gives it: page two begins 500 pixels down the flow.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.pdfNextPage'] }))
    expect(body.scrollTop).toBe(488)
    expect(ui.state().location).toMatchObject({ page: 2 })
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')

    const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '1' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('1')
    expect(ui.state().location).toMatchObject({ page: 1 })
  })

  it('opens the translation from its tree row at the page the reader is on (tree)', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    stubPageLayout()
    const index: TranslationIndex = {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'ready', textHash: 't1' },
        { id: 'page-2-block-1', sourceHash: 'a3', kind: 'block', page: 2, sourceOffset: 26, sourceLength: 12, status: 'ready', textHash: 't2' },
      ],
    }
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      translation: { index, bodies: new Map([['page-1-block-1', '一'], ['page-2-block-1', '二']]) },
      catalog: {
        version: 2,
        rootDocumentId: PDF_PATH,
        translations: [{
          translationId: 'tr-pdf', language: 'zh', languageLabel: '中文', provider: 'zai', model: 'glm-5.3',
          modelName: 'GLM-5.3', engineSessionId: 'engine-1', state: 'complete', ready: 2, total: 2, updatedAt: 'now',
        }],
        updatedAt: 'now',
      },
    })

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '2' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    await waitFor(() => { expect(ui.getByRole('button', { name: '译文 · 中文' })).toBeTruthy() })

    // The tree row is the reader's own language layer over the page they are on.
    fireEvent.click(ui.getByRole('button', { name: '译文 · 中文' }))
    expect(ui.state().variant).toEqual({ translationId: 'tr-pdf' })
    expect(ui.state().location).toMatchObject({ page: 2 })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    expect((ui.container.querySelector('[data-bq-reading-body]') as HTMLElement).scrollTop).toBe(488)
  })

  it('opens the translation at the recorded paragraph and comes back to the same page', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    stubPageLayout()
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const index: TranslationIndex = {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'ready', textHash: 't1' },
        { id: 'page-2-block-1', sourceHash: 'a3', kind: 'block', page: 2, sourceOffset: 24, sourceLength: 12, status: 'ready', textHash: 't2' },
        { id: 'page-2-block-2', sourceHash: 'a4', kind: 'block', page: 2, sourceOffset: 38, sourceLength: 9, status: 'ready', textHash: 't3' },
      ],
    }
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      translation: {
        index,
        bodies: new Map([['page-1-block-1', '一'], ['page-2-block-1', '二'], ['page-2-block-2', '三']]),
      },
    })
    const body = (): HTMLElement => {
      const element = ui.container.querySelector<HTMLElement>('[data-bq-reading-body]')
      if (element === null) throw new Error('the reading body is not mounted')
      return element
    }

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '2' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    await waitFor(() => {
      expect((ui.getByRole('button', { name: interactionZh['reading.pdfNextPage'] }) as HTMLButtonElement).disabled).toBe(true)
    })

    // The page card the reader is on: the layer draws over exactly that card.
    const card = ui.container.querySelector<HTMLElement>('[data-bq-pdf-page="2"]')
    const cardWidth = card?.style.width

    act(() => { ui.actions.openTranslation({ translationId: 'tr-pdf' }) })
    await new Promise(resolve => setTimeout(resolve, 1200))
    // eslint-disable-next-line no-console
    await waitFor(() => { expect(body().querySelector('[data-bq-inplace-block="page-2-block-1"]')).not.toBeNull() })

    // The layer is drawn on that card: the same page, the same width, no sheet, no rebuild.
    expect(cardWidth).not.toBe('')
    expect(ui.container.querySelector<HTMLElement>('[data-bq-pdf-page="2"]')).toBe(card)
    expect(ui.container.querySelector('[data-bq-translation-page]')).toBeNull()
    // The place recorded with the layer is its page, and the paragraph is drawn where it sits.
    expect(ui.state().location).toMatchObject({ page: 2 })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }))

    await waitFor(() => { expect(ui.container.querySelector('[data-bq-pdf-toolbar]')).not.toBeNull() })
    expect(ui.state().location).toMatchObject({ page: 2 })
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
    // The original layer opens on that page rather than at the offset the layer left the body on.
    const cardTop = ui.container.querySelector('[data-bq-pdf-page="2"]')?.getBoundingClientRect().top ?? Number.NaN
    expect(Math.abs(cardTop)).toBeLessThan(100)
  })

  it('returns to the first page after reading into the translation from there', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    stubPageLayout()
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const index: TranslationIndex = {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'ready', textHash: 't1' },
        { id: 'page-1-block-2', sourceHash: 'a2', kind: 'block', page: 1, sourceOffset: 12, sourceLength: 12, status: 'ready', textHash: 't2' },
        { id: 'page-1-block-3', sourceHash: 'a3', kind: 'block', page: 1, sourceOffset: 26, sourceLength: 8, status: 'ready', textHash: 't3' },
      ],
    }
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      translation: {
        index,
        bodies: new Map([['page-1-block-1', '一'], ['page-1-block-2', '二'], ['page-1-block-3', '三']]),
      },
    })
    const body = (): HTMLElement => {
      const element = ui.container.querySelector<HTMLElement>('[data-bq-reading-body]')
      if (element === null) throw new Error('the reading body is not mounted')
      return element
    }

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-pdf' }) })
    await waitFor(() => { expect(body().querySelector('[data-bq-inplace-block="page-1-block-1"]')).not.toBeNull() })

    // The translation is the same page one, with its paragraphs replaced where they sit.
    expect(ui.state().location).toMatchObject({ page: 1 })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }))

    await waitFor(() => { expect(ui.container.querySelector('[data-bq-pdf-toolbar]')).not.toBeNull() })
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('1')
    // Page one is a page like any other: the offset the flow left behind is not where the reader left off.
    const cardTop = ui.container.querySelector('[data-bq-pdf-page="1"]')?.getBoundingClientRect().top ?? Number.NaN
    expect(Math.abs(cardTop)).toBeLessThan(100)
  })

  it('leaves the original page where it is when the recorded location names no page of it', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const index: TranslationIndex = {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'ready', textHash: 't1' },
        { id: 'page-2-block-1', sourceHash: 'a3', kind: 'block', page: 2, sourceOffset: 26, sourceLength: 12, status: 'ready', textHash: 't2' },
      ],
    }
    const ui = mount({
      documents: { [PDF_PATH]: loadedPdf() },
      translation: { index, bodies: new Map([['page-1-block-1', '一'], ['page-2-block-1', '二']]) },
    })

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '2' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    await waitFor(() => {
      expect((ui.getByRole('button', { name: interactionZh['reading.pdfNextPage'] }) as HTMLButtonElement).disabled).toBe(true)
    })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-pdf' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })

    // A page this document does not have — a position left over from another one — moves nothing: the
    // reader stays on the page the cards can still reach, and the location settles on what is shown.
    act(() => { ui.actions.setLocation({ page: 99 }) })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }))

    await waitFor(() => { expect(ui.container.querySelector('[data-bq-pdf-toolbar]')).not.toBeNull() })
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
    await waitFor(() => { expect(ui.state().location).toMatchObject({ page: 2 }) })
  })

  it('keeps a text document on its own place when the location names no page', async () => {
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: blockIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
    })

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-translation-flow]')).not.toBeNull() })

    // A document has no pages to jump between, so returning offers no page control and moves nothing:
    // the same location is what keeps the reader's paragraph for the next visit to the translation.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }))

    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    expect(ui.state().location?.page).toBeUndefined()
    expect(ui.queryByLabelText(interactionZh['reading.pageInput'])).toBeNull()
  })

  it('asks for the visible page before the pages above it', async () => {
    vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
    retainPdfDocument(PDF_PAGES, livePdfDocument(), new AbortController().signal)
    const index: TranslationIndex = {
      ...blockIndex(),
      translationId: 'tr-pdf', documentPath: PDF_PATH, rootDocumentId: PDF_PATH,
      units: [
        { id: 'page-1-block-1', sourceHash: 'a1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 10, status: 'missing' },
        { id: 'page-1-block-2', sourceHash: 'a2', kind: 'block', page: 1, sourceOffset: 12, sourceLength: 12, status: 'missing' },
        { id: 'page-2-block-1', sourceHash: 'a3', kind: 'block', page: 2, sourceOffset: 26, sourceLength: 12, status: 'missing' },
        { id: 'page-2-block-2', sourceHash: 'a4', kind: 'block', page: 2, sourceOffset: 40, sourceLength: 8, status: 'missing' },
      ],
    }
    const ui = mount({ documents: { [PDF_PATH]: loadedPdf() }, translation: { index, bodies: new Map() } })

    ui.open(PDF_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
    fireEvent.change(pager, { target: { value: '2' } })
    fireEvent.submit(pager.closest('form') as HTMLFormElement)
    await waitFor(() => {
      expect((ui.getByRole('button', { name: interactionZh['reading.pdfNextPage'] }) as HTMLButtonElement).disabled).toBe(true)
    })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    await waitFor(() => { expect(ui.getByRole('option', { name: 'Model' })).toBeTruthy() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.start'] }))

    // The reader is on page 2, so its units lead and the pages above it wait for a later round.
    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(2) })
    expect(ui.translateBatch.mock.calls.map(call => call[0].units.map(unit => unit.id))).toEqual([
      ['page-2-block-1', 'page-2-block-2'],
      ['page-1-block-1', 'page-1-block-2'],
    ])
  })

  it('sends no new batch while paused and lets the one in flight settle', async () => {
    const gates: (() => void)[] = []
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: queuedIndex(18), bodies: new Map() },
    })
    ui.translateBatch.mockImplementation(() => new Promise<void>((resolve) => { gates.push(() => { resolve() }) }))

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })
    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(2) })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.pause'] }))
    // The batch already sent finishes on its own; the slot it frees is not refilled while paused.
    await act(async () => { gates[0]?.() })
    await act(async () => {})
    expect(ui.translateBatch).toHaveBeenCalledTimes(2)

    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.resume'] }))
    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(3) })
  })

  it('releases a failed batch, retries it, and stops after three attempts', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: queuedIndex(1), bodies: new Map() },
    })
    ui.translateBatch.mockRejectedValue(new Error('gateway/refused'))

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    await waitFor(() => { expect(ui.translateBatch).toHaveBeenCalledTimes(3) })
    await act(async () => {})
    // Three attempts, then the unit stays with the reader as a pending paragraph instead of vanishing.
    expect(ui.translateBatch).toHaveBeenCalledTimes(3)
    expect(ui.translateBatch.mock.calls.map(call => call[0].units.map(unit => unit.id)))
      .toEqual([['block-1'], ['block-1'], ['block-1']])
    expect(ui.container.querySelector('[data-bq-pending-units]')?.getAttribute('data-bq-status')).toBe('pending')
  })

  it('offers the catalog in the variant header and switches the engine route', async () => {
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: blockIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
    })
    ui.translationModels.mockResolvedValue([
      { id: 'zai', name: 'Z.ai', models: [{ id: 'glm-5.3', name: 'GLM-5.3' }, { id: 'glm-4.6', name: 'GLM-4.6' }] },
      { id: 'fixture', name: 'Fixture', models: [{ id: 'model', name: 'Model' }] },
    ])

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    const select = await ui.findByLabelText(interactionZh['translation.model']) as HTMLSelectElement
    expect([...select.options].map(option => option.textContent))
      .toEqual(['GLM-5.3', 'GLM-4.6', 'Model'])
    expect(select.value).toBe(JSON.stringify(['zai', 'glm-5.3']))
    expect(ui.queryByText(interactionZh['translation.modelNextBatch'])).toBeNull()

    fireEvent.change(select, { target: { value: JSON.stringify(['zai', 'glm-4.6']) } })

    await waitFor(() => {
      expect(ui.selectTranslationModel).toHaveBeenCalledWith({ sessionId: 'engine-1', provider: 'zai', model: 'glm-4.6' })
    })
    // The header shows the choice before the Host writes the new route into the index.
    expect(select.value).toBe(JSON.stringify(['zai', 'glm-4.6']))
    // A batch already sent keeps its model: the reader is told the choice applies to the next one, in the
    // same tool row as the select.
    const note = ui.getByText(interactionZh['translation.modelNextBatch'])
    expect(ui.container.querySelector('[data-bq-reading-tools]')?.contains(note)).toBe(true)
    // The model is the session's, so a batch never carries one: the queue's units stay as they were.
    for (const call of ui.translateBatch.mock.calls) {
      expect(Object.keys(call[0]).sort()).toEqual(['languageLabel', 'sessionId', 'translationId', 'units'])
    }
  })

  it('follows the route the Host writes into the index after a switch', async () => {
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: blockIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
    })
    ui.translationModels.mockResolvedValue([
      { id: 'zai', name: 'Z.ai', models: [{ id: 'glm-5.3', name: 'GLM-5.3' }, { id: 'glm-4.6', name: 'GLM-4.6' }] },
    ])

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    const select = await ui.findByLabelText(interactionZh['translation.model']) as HTMLSelectElement
    fireEvent.change(select, { target: { value: JSON.stringify(['zai', 'glm-4.6']) } })
    await waitFor(() => {
      expect(ui.selectTranslationModel).toHaveBeenCalledWith({ sessionId: 'engine-1', provider: 'zai', model: 'glm-4.6' })
    })
    expect(ui.getByText(interactionZh['translation.modelNextBatch'])).toBeTruthy()

    // The Host records the switch as a session event and rewrites the index; the watch reports it.
    ui.translationIndex.mockResolvedValue({
      ...blockIndex(), provider: 'zai', model: 'glm-4.6', modelName: 'glm-4.6',
    })
    await act(async () => { ui.translationWatchers.at(-1)?.() })

    await waitFor(() => { expect(select.value).toBe(JSON.stringify(['zai', 'glm-4.6'])) })
    // The catalog still names the route, so the header shows the model's name, not the recorded id.
    expect(select.selectedOptions[0]?.textContent).toBe('GLM-4.6')
    // The route is the engine session's now; nothing is left to announce.
    expect(ui.queryByText(interactionZh['translation.modelNextBatch'])).toBeNull()
  })

  it('reports a refused model switch and keeps the route the index records', async () => {
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: blockIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
    })
    ui.translationModels.mockResolvedValue([
      { id: 'zai', name: 'Z.ai', models: [{ id: 'glm-5.3', name: 'GLM-5.3' }, { id: 'glm-4.6', name: 'GLM-4.6' }] },
    ])
    ui.selectTranslationModel.mockRejectedValue(new Error('model/unknown: no such model'))

    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })

    const select = await ui.findByLabelText(interactionZh['translation.model']) as HTMLSelectElement
    fireEvent.change(select, { target: { value: JSON.stringify(['zai', 'glm-4.6']) } })

    await waitFor(() => { expect(ui.getByRole('status').textContent).toBe('model/unknown: no such model') })
    expect(select.value).toBe(JSON.stringify(['zai', 'glm-5.3']))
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

  it('hangs a translation quote under its translation row and marks it stale when the body moved', async () => {
    const bridge: LineageBridge = {
      version: 1,
      generatedAt: '2026-04-01T00:00:00.000Z',
      forest: [{
        root: { kind: 'document', path: ROOT_PATH, contentHash: 'hash-1' },
        nodes: [{ id: ROOT_PATH, kind: 'document' }, { id: 'quote-child', kind: 'session', title: 'Quoted' }],
        edges: [{
          from: ROOT_PATH,
          to: 'quote-child',
          quote: 'bold fact',
          anchor: { exact: 'bold fact', prefix: '', suffix: '', offsetHint: 12 },
          translation: { translationId: 'tr-x', unitId: 'block-1', unitTextHash: 'old-body-hash' },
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
        measure: () => ({ viewport: { top: 0, left: 0, bottom: 400, right: 200 }, anchors: [] }),
      },
    })
    // The catalog lists the translation and the body it holds now: the quote was taken from another one.
    ui.translationCatalog.mockResolvedValue({
      version: 2,
      rootDocumentId: ROOT_PATH,
      translations: [{
        translationId: 'tr-x',
        language: 'zh',
        languageLabel: '中文',
        provider: 'zai',
        model: 'glm-5.3',
        modelName: 'GLM-5.3',
        engineSessionId: 'engine-1',
        state: 'complete',
        ready: 1,
        total: 1,
        unitHashes: { 'block-1': 'new-body-hash' },
        updatedAt: '2026-11-22T00:00:00.000Z',
      }],
      updatedAt: '2026-11-22T00:00:00.000Z',
    })

    ui.open(ROOT_PATH)

    // The translation row carries the quotes of its units, so it discloses them like any other branch.
    // The row names the layer, never the model that happened to translate it.
    const translationTitle = interactionZh['translation.layerRow'].replace('{language}', '中文')
    await waitFor(() => {
      expect(ui.getByRole('button', { name: `${interactionZh['lineage.expand']} ${translationTitle}` })).toBeTruthy()
    })
    fireEvent.click(ui.getByRole('button', { name: `${interactionZh['lineage.expand']} ${translationTitle}` }))

    await waitFor(() => { expect(ui.getByText('Quoted')).toBeTruthy() })
    const row = ui.container.querySelector('[data-bq-lineage-node="quote-child"]')
    // The quote is a child of the translation, not of the document: the marker decides where it hangs.
    expect(row?.getAttribute('data-bq-lineage-depth')).toBe('2')
    // Its unit's body hash moved, so the row keeps its quote and says its position is unknown.
    expect(row?.textContent).toContain(interactionZh['lineage.stale'])
    fireEvent.click(ui.getByText('Quoted'))
    expect(ui.jumpToChild).toHaveBeenCalledWith('quote-child')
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

/**
 * The frozen acceptance checklist as journeys over one clean fixture: a three-page book whose translation
 * is answered by a model that echoes each paragraph. A journey asserts what the checklist names — the
 * page, the visible text, the layer, how many headers and menus there are — never a boolean state.
 */
const BOOK_PATH = '/acceptance/guide.pdf'
const BOOK_PAGES: readonly PdfContentPage[] = [
  { kind: 'text', pageNumber: 1, text: 'First page opening' },
  { kind: 'text', pageNumber: 2, text: 'Second page first\n\nSecond page second' },
  { kind: 'text', pageNumber: 3, text: 'Third page closing' },
]
const BOOK_UNITS: readonly TranslationUnitMeta[] = [
  { id: 'page-1-block-1', sourceHash: 'b1', kind: 'block', page: 1, sourceOffset: 0, sourceLength: 18, status: 'missing' },
  { id: 'page-2-block-1', sourceHash: 'b2', kind: 'block', page: 2, sourceOffset: 19, sourceLength: 17, status: 'missing' },
  { id: 'page-2-block-2', sourceHash: 'b3', kind: 'block', page: 2, sourceOffset: 38, sourceLength: 18, status: 'missing' },
  { id: 'page-3-block-1', sourceHash: 'b4', kind: 'block', page: 3, sourceOffset: 57, sourceLength: 18, status: 'missing' },
]
const BOOK_TEXT = BOOK_PAGES.map(page => (page.kind === 'text' ? page.text : '')).join('\n')

/** The book's translation as a fixture holds it; the index is replaced as batches land. */
interface BookStand {
  index: TranslationIndex
  readonly bodies: Map<string, string>
}

/** One book: its pages, the units its plan names, and the projection the pages join into. */
interface BookFixture {
  readonly pages: readonly PdfContentPage[]
  readonly units: readonly TranslationUnitMeta[]
  readonly text: string
}
const BOOK: BookFixture = { pages: BOOK_PAGES, units: BOOK_UNITS, text: BOOK_TEXT }

/** The source text of one planned unit, as the reading view slices it from the committed projection. */
function sourceOf(fixture: BookFixture, unit: TranslationUnitMeta): string {
  return fixture.text.slice(unit.sourceOffset, unit.sourceOffset + unit.sourceLength)
}

/**
 * A book of four paragraphs too long to share a batch: the queue sends them as four batches, two in
 * flight at once, so a pause can be seen holding the slot a landed batch frees.
 */
function longBook(): BookFixture {
  const paragraph = (letter: string): string => letter.repeat(2100)
  const pageTexts = [[paragraph('L')], [paragraph('M'), paragraph('N')], [paragraph('O')]]
    .map(letters => letters.join('\n\n'))
  const pages: readonly PdfContentPage[] = pageTexts.map((text, index) => ({ kind: 'text', pageNumber: index + 1, text }))
  const units: TranslationUnitMeta[] = []
  let offset = 0
  pageTexts.forEach((text, pageIndex) => {
    const blocks = text.split('\n\n')
    blocks.forEach((block, blockIndex) => {
      units.push({
        id: `page-${String(pageIndex + 1)}-block-${String(blockIndex + 1)}`, sourceHash: `long-${String(pageIndex + 1)}-${String(blockIndex + 1)}`,
        kind: 'block', page: pageIndex + 1, sourceOffset: offset, sourceLength: block.length, status: 'missing',
      })
      offset += block.length + (blockIndex < blocks.length - 1 ? 2 : 0)
    })
    offset += 1
  })
  return { pages, units, text: pageTexts.join('\n') }
}

/** The book with the named units ready and the named units failed; every other unit is waiting. */
function book(ready: readonly string[] = [], failed: readonly string[] = [], fixture: BookFixture = BOOK): BookStand {
  const units = fixture.units.map((unit) => {
    if (ready.includes(unit.id)) return { ...unit, status: 'ready' as const, textHash: `hash-${unit.id}` }
    if (failed.includes(unit.id)) return { ...unit, status: 'failed' as const }
    return unit
  })
  return {
    index: { ...blockIndex(), translationId: 'tr-book', documentPath: BOOK_PATH, rootDocumentId: BOOK_PATH, units },
    bodies: new Map<string, string>(ready.map((id): [string, string] => {
      const unit = fixture.units.find(candidate => candidate.id === id)
      return [id, unit === undefined ? '' : sourceOf(fixture, unit)]
    })),
  }
}

/** The catalog the original layer reads the translation's standing from. */
function bookCatalog(ready: number, total: number): TranslationCatalog {
  return {
    version: 2,
    rootDocumentId: BOOK_PATH,
    translations: [{
      translationId: 'tr-book', language: 'zh', languageLabel: '中文', provider: 'zai', model: 'glm-5.3',
      modelName: 'GLM-5.3', engineSessionId: 'engine-1', state: ready === total ? 'complete' : 'translating',
      ready, total, updatedAt: 'now',
    }],
    updatedAt: 'now',
  }
}

/**
 * Open the book on its original layer at the given stand.
 * @param stand - the translation's units and bodies.
 * @param catalog - whether the document already has a translation the switch can open.
 * @param fixture - the book to open; the three-page guide unless a journey names another.
 * @returns the mounted panel.
 */
function openBook(stand: BookStand = book(), catalog = true, fixture: BookFixture = BOOK): ReturnType<typeof mount> {
  vi.stubGlobal('IntersectionObserver', InertIntersectionObserver)
  retainPdfDocument(fixture.pages, livePdfDocument(fixture.pages), new AbortController().signal)
  stubPageLayout()
  const ready = stand.index.units.filter(unit => unit.status === 'ready').length
  return mount({
    documents: { [BOOK_PATH]: { ...loadedPdf(), path: BOOK_PATH, text: fixture.text, pages: fixture.pages } },
    ...(catalog ? { translation: { index: stand.index, bodies: stand.bodies }, catalog: bookCatalog(ready, fixture.units.length) } : {}),
  })
}

/** Land one answered batch as an echo: its units become ready with their source text as the body. */
function landEcho(ui: ReturnType<typeof mount>, stand: BookStand, request: TranslationBatchSendRequest): void {
  const landed = request.units.map(unit => unit.id)
  stand.index = {
    ...stand.index,
    units: stand.index.units.map(unit => landed.includes(unit.id) ? { ...unit, status: 'ready' as const, textHash: `hash-${unit.id}` } : unit),
  }
  for (const unit of request.units) stand.bodies.set(unit.id, unit.sourceText)
  ui.translationIndex.mockResolvedValue(stand.index)
  ui.translationUnitBody.mockImplementation(async (_translationId: string, unitId: string) => {
    const text = stand.bodies.get(unitId)
    return text === undefined ? undefined : { text, textHash: `hash-${unitId}`, updatedAt: '2026-11-22T00:00:00Z' }
  })
  for (const notify of ui.translationWatchers) notify()
}

/**
 * Answer the queue like a model that echoes, one batch at a time: every batch waits until `answer` is
 * called for it, so a journey decides when the reader's batches land.
 */
function echoQueue(ui: ReturnType<typeof mount>, stand: BookStand): { answer(): void } {
  const waiting: (() => void)[] = []
  ui.translateBatch.mockImplementation((request: TranslationBatchSendRequest) => new Promise<void>((resolve) => {
    waiting.push(() => { landEcho(ui, stand, request); resolve() })
  }))
  return { answer: () => { waiting.shift()?.() } }
}

/** Move to a page with the pager, as a reader types it. */
function goTo(ui: ReturnType<typeof mount>, page: number): void {
  const pager = ui.getByLabelText(interactionZh['reading.pageInput'])
  fireEvent.change(pager, { target: { value: String(page) } })
  fireEvent.submit(pager.closest('form') as HTMLFormElement)
}

/** Titles of the lineage rows, in tree order. */
const treeTitles = (ui: ReturnType<typeof mount>): string[] =>
  [...ui.container.querySelectorAll('.bq-lineage-row-title')].map(title => title.textContent ?? '')

/** Leave and re-enter the translation layer once. */
async function roundTrip(ui: ReturnType<typeof mount>): Promise<void> {
  act(() => { ui.actions.openTranslation({ translationId: 'tr-book' }) })
  await waitFor(() => { expect(ui.container.querySelector('[data-bq-translation-flow]')).not.toBeNull() })
  act(() => { ui.actions.openOriginal() })
  await waitFor(() => { expect(ui.container.querySelector('[data-bq-pdf-page]')).not.toBeNull() })
}

describe('acceptance path', () => {
  it('clean: the fixture holds one translation layer and no failure, beside the frozen checklist and storyboard', async () => {
    const ui = openBook(book(BOOK_UNITS.map(unit => unit.id)))
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })

    expect(ui.container.querySelectorAll('[data-bq-reading-header]').length).toBe(1)
    expect(ui.container.querySelectorAll('[data-bq-reading-overflow]').length).toBe(1)
    expect(ui.container.querySelector('[data-bq-translation-failure]')).toBeNull()
    expect(ui.queryByText(/失败/)).toBeNull()
    // The tree is the document and its one language layer; no quotation, no engine session.
    expect(treeTitles(ui)).toEqual(['guide.pdf', '译文 · 中文'])

    // The checklist and the storyboard the acceptance is frozen against travel with the change.
    const change = 'openspec/changes/translation-language-layer/'
    expect(existsSync(`${change}acceptance/interaction-checklist.md`)).toBe(true)
    expect(existsSync(`${change}design/interaction-storyboard.png`)).toBe(true)
    expect(existsSync(`${change}design/interaction-storyboard.html`)).toBe(true)
  })

  it('steps: S1 the original layer names the page, the layers, the standing and one menu', async () => {
    const ui = openBook(book(['page-1-block-1']))
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    goTo(ui, 2)

    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
    expect(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }).getAttribute('aria-pressed')).toBe('true')
    expect(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }).getAttribute('aria-pressed')).toBe('false')
    expect(ui.container.querySelectorAll('[data-bq-reading-header]').length).toBe(1)
    expect(ui.container.querySelectorAll('[data-bq-reading-overflow]').length).toBe(1)
    // The page's own text is what the reader sees, and the standing is the catalog's.
    expect((ui.container.querySelector('[data-bq-pdf-page="2"]')?.textContent ?? '')).toContain('Second page first')
    expect(ui.container.querySelector('[data-bq-translation-progress]')?.getAttribute('aria-label')).toContain('1/4')
    expect(treeTitles(ui)).toEqual(['guide.pdf', '译文 · 中文'])
  })

  it('steps: S2 asking for a translation that does not exist opens one dialog over the page, and cancelling keeps it', async () => {
    const ui = openBook(book(), false)
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    goTo(ui, 2)

    for (let round = 0; round < 3; round += 1) {
      fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
      const dialog = await ui.findByRole('dialog', { name: interactionZh['translation.title'] })
      expect(ui.getAllByRole('dialog').length).toBe(1)
      expect(dialog.querySelector('select')).not.toBeNull()
      // The page the reader is on stays behind the dialog.
      expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
      expect(ui.container.querySelector('[data-bq-pdf-page="2"]')).not.toBeNull()
      fireEvent.click(ui.getByText(interactionZh['translation.cancel']))
      expect(ui.queryByRole('dialog')).toBeNull()
      expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
    }
    // Nothing was started: one layer is still all the document would have.
    expect(ui.state().variant).toBeUndefined()
    expect(ui.translateBatch).not.toHaveBeenCalled()
  })

  it('steps: S3 the translation opens on the same page, translated in place, waiting paragraphs still in the source', async () => {
    const ui = openBook(book(['page-2-block-1']))
    // The queue's batches stay out, so the waiting paragraph is seen waiting.
    ui.translateBatch.mockImplementation(() => new Promise<void>(() => {}))
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    goTo(ui, 2)

    act(() => { ui.actions.openTranslation({ translationId: 'tr-book' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace-block="page-2-block-1"]')).not.toBeNull() })

    expect(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }).getAttribute('aria-pressed')).toBe('true')
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
    // A translated paragraph carries its body; a waiting one keeps its source text and says it waits.
    const translated = ui.container.querySelector('[data-bq-unit="page-2-block-1"]')
    expect(translated?.textContent).toBe(sourceOf(BOOK, BOOK_UNITS[1] as TranslationUnitMeta))
    const waiting = ui.container.querySelector('[data-bq-inplace-waiting="page-2-block-2"]')
    expect(waiting?.getAttribute('data-bq-mark')).toBe(interactionZh['translation.pendingMark'])
    // The model, the progress and the pause entry sit in the same tool row as the page controls.
    const tools = ui.container.querySelector('[data-bq-reading-tools]') as HTMLElement
    expect(tools.contains(ui.getByLabelText(interactionZh['translation.model']))).toBe(true)
    expect(tools.contains(ui.getByRole('button', { name: interactionZh['translation.pause'] }))).toBe(true)
    expect(tools.contains(ui.container.querySelector('[data-bq-translation-progress]'))).toBe(true)
    expect(tools.contains(ui.getByLabelText(interactionZh['reading.pageInput']))).toBe(true)
    expect(ui.container.querySelectorAll('[data-bq-reading-header]').length).toBe(1)
    // The tree names the layer current, and still lists it once.
    expect(ui.container.querySelector('li[data-bq-lineage-kind="translation"]')?.getAttribute('aria-current')).toBe('true')
    expect(treeTitles(ui)).toEqual(['guide.pdf', '译文 · 中文'])
  })

  it('steps: S5 a failed batch is counted with its reason, pauses the queue, and its retry sits in the tool row', async () => {
    const failed = book([], ['page-2-block-2'])
    failed.index = { ...failed.index, lastError: { message: '429: Usage limit reached for 5 hour.', code: 'QUOTA', updatedAt: 'now' } }
    const ui = openBook(failed)
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    goTo(ui, 2)
    act(() => { ui.actions.openTranslation({ translationId: 'tr-book' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })

    expect(ui.container.querySelector('[data-bq-translation-failed]')?.textContent)
      .toBe(interactionZh['translation.failedCount'].replace('{count}', '1'))
    // The reason is said in the reader's language and names what went wrong, in the banner the storyboard draws.
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-translation-failure]')?.textContent).toMatch(/^1 段失败：.+配额/) })
    expect(ui.container.querySelector('[data-bq-translation-failure]')?.classList.contains('bq-reading-alert')).toBe(true)
    // The queue paused itself, and the retry entry is beside the count.
    const tools = ui.container.querySelector('[data-bq-reading-tools]') as HTMLElement
    await waitFor(() => { expect(tools.contains(ui.getByRole('button', { name: interactionZh['translation.resume'] }))).toBe(true) })
    expect(tools.contains(ui.getByRole('button', { name: interactionZh['translation.retry'] }))).toBe(true)
  })

  it('steps: S10 a finished translation leaves the document, its layer and nothing else in the tree', async () => {
    const ui = openBook(book(BOOK_UNITS.map(unit => unit.id)))
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    goTo(ui, 2)
    act(() => { ui.actions.openTranslation({ translationId: 'tr-book' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })

    expect(ui.container.querySelectorAll('[data-bq-inplace-waiting]').length).toBe(0)
    expect(ui.container.querySelectorAll('[data-bq-unit]').length).toBe(BOOK_UNITS.length)
    expect(ui.container.querySelector('[data-bq-translation-failed]')).toBeNull()
    expect(treeTitles(ui)).toEqual(['guide.pdf', '译文 · 中文'])
    expect(treeTitles(ui).some(title => /model|glm|引擎|engine/i.test(title))).toBe(false)
    // Both layers can still be switched.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerOriginal'] }))
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-pdf-page]')).not.toBeNull() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.layerTranslation'] }))
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
  })
  it('steps: S3 the first screen waits for an index the engine has not written yet and fills it in when it lands', async () => {
    const stand = book(['page-1-block-1'])
    const ui = openBook(stand)
    // The engine has not answered yet: the file does not exist, and that is not a failure to report.
    ui.translationIndex.mockResolvedValue(undefined)
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-book' }) })
    await waitFor(() => { expect(ui.container.textContent).toContain(interactionZh['translation.loadingIndex']) })
    expect(ui.container.querySelector('[data-bq-inplace]')).toBeNull()
    // One notice names the wait; a read that finds nothing is not a failure and adds none.
    expect(ui.container.querySelectorAll('.bq-reading-notice').length).toBe(1)
    expect(ui.container.querySelectorAll('[role="status"]').length).toBe(1)

    // The watch reports the index the engine wrote; the waiting column gives way to the translation.
    ui.translationIndex.mockResolvedValue(stand.index)
    await act(async () => { ui.translationWatchers.at(-1)?.() })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')).not.toBeNull() })
    expect(ui.container.textContent).not.toContain(interactionZh['translation.loadingIndex'])
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('1')
  })

  it('steps: S4 pausing holds the queue and resuming lets the rest land without moving the page', async () => {
    const fixture = longBook()
    const stand = book([], [], fixture)
    const ui = openBook(stand, true, fixture)
    const queue = echoQueue(ui, stand)
    const pager = (): string => (ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value
    /** Units the index reports translated, read off the progress chip. */
    const ready = (): number => {
      const label = ui.container.querySelector('[data-bq-translation-progress]')?.getAttribute('aria-label') ?? ''
      return Number(/(\d+)\/\d+/.exec(label)?.[1] ?? 0)
    }
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    goTo(ui, 2)
    act(() => { ui.actions.openTranslation({ translationId: 'tr-book' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    // Two batches are out at once.
    await waitFor(() => { expect(ui.translateBatch.mock.calls.length).toBe(2) })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.pause'] }))
    expect(ui.getByRole('button', { name: interactionZh['translation.resume'] })).toBeTruthy()
    // The batch that was already out lands; the slot it frees stays empty while paused.
    await act(async () => { queue.answer() })
    await act(async () => { await Promise.resolve() })
    expect(ui.translateBatch.mock.calls.length).toBe(2)
    expect(ui.container.querySelector('[data-bq-translation-activity]')?.textContent).toContain('暂停中')

    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.resume'] }))
    await waitFor(() => { expect(ui.translateBatch.mock.calls.length).toBeGreaterThan(2) })
    for (let round = 0; round < 8; round += 1) {
      await act(async () => { queue.answer() })
      await act(async () => { await Promise.resolve() })
    }
    await waitFor(() => { expect(ready()).toBe(fixture.units.length) })
    // Nothing is left to wait for: the wait report leaves with the last batch.
    expect(ui.container.querySelector('[data-bq-translation-activity]')).toBeNull()
    // The reader never left the page.
    expect(pager()).toBe('2')
  })

  it('steps: S6 switching the model names the next batch and leaves the layer and the tree alone', async () => {
    const ui = openBook(book(['page-2-block-1']))
    ui.translationModels.mockResolvedValue([
      { id: 'zai', name: 'Z.ai', models: [{ id: 'glm-5.3', name: 'GLM-5.3' }, { id: 'glm-4.6', name: 'GLM-4.6' }] },
    ])
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    goTo(ui, 2)
    act(() => { ui.actions.openTranslation({ translationId: 'tr-book' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })

    const select = await ui.findByLabelText(interactionZh['translation.model']) as HTMLSelectElement
    expect(select.value).toBe(JSON.stringify(['zai', 'glm-5.3']))
    const tree = treeTitles(ui)

    fireEvent.change(select, { target: { value: JSON.stringify(['zai', 'glm-4.6']) } })
    await waitFor(() => {
      expect(ui.selectTranslationModel).toHaveBeenCalledWith({ sessionId: 'engine-1', provider: 'zai', model: 'glm-4.6' })
    })
    // The choice is in the tool row, said to apply to the next batch; the layer and the tree are as they were.
    expect(ui.container.querySelector('[data-bq-reading-tools]')?.contains(ui.getByText(interactionZh['translation.modelNextBatch']))).toBe(true)
    expect(ui.state().variant).toEqual({ translationId: 'tr-book' })
    expect(treeTitles(ui)).toEqual(tree)
    expect(tree.some(title => /glm/i.test(title))).toBe(false)
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
  })

  it('steps: S7 quoting from the original layer names the layer, and Escape leaves nothing behind', async () => {
    const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
    await openAndSelect(ui, 6, 10)

    const dialog = await ui.findByRole('dialog', { name: interactionZh['selection.title'] })
    expect(dialog.querySelector('[data-bq-selection-layer]')?.textContent).toBe(interactionZh['selection.layerOriginal'])
    expect(ui.getByRole('button', { name: interactionZh['selection.confirm'] }).textContent).toBe(interactionZh['selection.confirm'])
    expect(dialog.querySelector('input, textarea')).not.toBeNull()

    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.keyUp(document, { key: 'Escape' })
    await waitFor(() => { expect(ui.queryByRole('dialog')).toBeNull() })
    expect(window.getSelection()?.isCollapsed).toBe(true)
    expect(ui.confirmQuoteFork).not.toHaveBeenCalled()
  })

  it('steps: S8 quoting from the translation layer names the translation, and closing it leaves the page', async () => {
    const ui = mount({
      documents: { [ROOT_PATH]: loaded(ROOT_PATH, MARKDOWN) },
      translation: { index: blockIndex(), bodies: new Map([['block-1', '第一段译文。']]) },
    })
    ui.open(ROOT_PATH)
    await waitFor(() => { expect(ui.container.querySelector('[data-markdown]')).not.toBeNull() })
    act(() => { ui.actions.openTranslation({ translationId: 'tr-x' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-unit="block-1"]')).not.toBeNull() })
    selectFragment(ui.container.querySelector('[data-bq-unit="block-1"]') as HTMLElement, 0, 3)

    const dialog = await ui.findByRole('dialog', { name: interactionZh['selection.title'] })
    expect(dialog.querySelector('[data-bq-selection-layer]')?.textContent).toBe(interactionZh['selection.layerTranslation'])
    expect(ui.getByRole('button', { name: interactionZh['selection.confirm'] }).textContent).toBe(interactionZh['selection.confirm'])

    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.keyUp(document, { key: 'Escape' })
    await waitFor(() => { expect(ui.queryByRole('dialog')).toBeNull() })
    expect(ui.confirmTranslationQuoteFork).not.toHaveBeenCalled()
    expect(ui.container.querySelector('[data-bq-translation-flow]')).not.toBeNull()
  })

  it('loops: L1 three round trips keep the page and the first visible paragraph', async () => {
    const ui = openBook(book(BOOK_UNITS.map(unit => unit.id)))
    const pager = (): string => (ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    goTo(ui, 2)
    const body = ui.container.querySelector('[data-bq-reading-body]') as HTMLElement

    for (let round = 0; round < 3; round += 1) {
      act(() => { ui.actions.openTranslation({ translationId: 'tr-book' }) })
      await waitFor(() => { expect(ui.container.querySelector('[data-bq-unit="page-2-block-1"]')).not.toBeNull() })
      const firstVisible = [...body.querySelectorAll('[data-bq-pdf-page]')].find(element => element.getBoundingClientRect().top >= 0)
      expect(firstVisible?.getAttribute('data-bq-pdf-page')).toBe('2')
      expect(ui.container.querySelector('[data-bq-inplace-block="page-2-block-1"]')).not.toBeNull()
      expect(pager()).toBe('2')

      act(() => { ui.actions.openOriginal() })
      await waitFor(() => { expect(ui.container.querySelector('[data-bq-pdf-page]')).not.toBeNull() })
      expect(pager()).toBe('2')
      // The page card sits where the reader left it: twelve pixels under the top of the body.
      expect(body.scrollTop).toBe(488)
      expect(ui.state().location).toMatchObject({ page: 2 })
    }
    // Everything was translated already: the round trips sent nothing and changed no node.
    expect(ui.translateBatch).not.toHaveBeenCalled()
    expect(treeTitles(ui)).toEqual(['guide.pdf', '译文 · 中文'])
  })

  it('loops: L2 pausing and resuming twice never moves the page and never lowers the count', async () => {
    const fixture = longBook()
    const stand = book([], [], fixture)
    const ui = openBook(stand, true, fixture)
    const queue = echoQueue(ui, stand)
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    goTo(ui, 2)
    act(() => { ui.actions.openTranslation({ translationId: 'tr-book' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    await waitFor(() => { expect(ui.translateBatch.mock.calls.length).toBe(2) })
    const body = ui.container.querySelector('[data-bq-reading-body]') as HTMLElement
    /** Units the index reports translated, read off the progress chip. */
    const ready = (): number => {
      const label = ui.container.querySelector('[data-bq-translation-progress]')?.getAttribute('aria-label') ?? ''
      return Number(/(\d+)\/\d+/.exec(label)?.[1] ?? 0)
    }
    let count = ready()

    // Pause one: both batches out land, and nothing takes their place.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.pause'] }))
    await act(async () => { queue.answer() })
    await act(async () => { await Promise.resolve() })
    expect(ready()).toBeGreaterThanOrEqual(count)
    count = ready()
    const held = ui.translateBatch.mock.calls.length
    await act(async () => { queue.answer() })
    await act(async () => { await Promise.resolve() })
    expect(ui.translateBatch.mock.calls.length).toBe(held)
    expect(ready()).toBeGreaterThanOrEqual(count)
    count = ready()
    expect(body.scrollTop).toBe(488)

    // Resume: the two paragraphs still missing go out.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.resume'] }))
    await waitFor(() => { expect(ui.translateBatch.mock.calls.length).toBeGreaterThan(held) })
    expect(body.scrollTop).toBe(488)

    // Pause two: one batch lands and the queue stays where the reader put it.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.pause'] }))
    await act(async () => { queue.answer() })
    await act(async () => { await Promise.resolve() })
    await act(async () => { await Promise.resolve() })
    expect(ready()).toBeGreaterThanOrEqual(count)
    count = ready()
    const heldAgain = ui.translateBatch.mock.calls.length
    await act(async () => { await Promise.resolve() })
    expect(ui.translateBatch.mock.calls.length).toBe(heldAgain)
    expect(body.scrollTop).toBe(488)

    // Resume two: the batch already out lands; nothing new is needed, and the count only ever grew.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.resume'] }))
    await act(async () => { queue.answer() })
    await act(async () => { await Promise.resolve() })
    await waitFor(() => { expect(ready()).toBe(fixture.units.length) })
    expect(ui.translateBatch.mock.calls.length).toBe(heldAgain)
    expect(ready()).toBeGreaterThanOrEqual(count)
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
  })

  it('loops: L3 the model goes from one route to another and back while the layer keeps its identity', async () => {
    const stand = book(['page-2-block-1'])
    const ui = openBook(stand)
    ui.translationModels.mockResolvedValue([
      { id: 'zai', name: 'Z.ai', models: [{ id: 'glm-5.3', name: 'GLM-5.3' }, { id: 'glm-4.6', name: 'GLM-4.6' }] },
    ])
    const first = JSON.stringify(['zai', 'glm-5.3'])
    const second = JSON.stringify(['zai', 'glm-4.6'])
    ui.open(BOOK_PATH)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['reading.pageInput'])).toBeTruthy() })
    goTo(ui, 2)
    act(() => { ui.actions.openTranslation({ translationId: 'tr-book' }) })
    await waitFor(() => { expect(ui.container.querySelector('[data-bq-inplace]')).not.toBeNull() })
    const select = await ui.findByLabelText(interactionZh['translation.model']) as HTMLSelectElement
    const tree = treeTitles(ui)

    fireEvent.change(select, { target: { value: second } })
    await waitFor(() => { expect(ui.selectTranslationModel).toHaveBeenLastCalledWith({ sessionId: 'engine-1', provider: 'zai', model: 'glm-4.6' }) })
    // The index takes the route over, and the announcement of the switch ends.
    ui.translationIndex.mockResolvedValue({ ...stand.index, provider: 'zai', model: 'glm-4.6', modelName: 'glm-4.6' })
    await act(async () => { ui.translationWatchers.at(-1)?.() })
    await waitFor(() => { expect(ui.queryByText(interactionZh['translation.modelNextBatch'])).toBeNull() })
    expect(select.value).toBe(second)

    fireEvent.change(select, { target: { value: first } })
    await waitFor(() => { expect(ui.selectTranslationModel).toHaveBeenLastCalledWith({ sessionId: 'engine-1', provider: 'zai', model: 'glm-5.3' }) })
    expect(select.value).toBe(first)
    expect(ui.getByText(interactionZh['translation.modelNextBatch'])).toBeTruthy()
    // All the while: one layer, the same tree, the same page.
    expect(ui.state().variant).toEqual({ translationId: 'tr-book' })
    expect(treeTitles(ui)).toEqual(tree)
    expect((ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement).value).toBe('2')
  })

  it('loops: L4 quoting cancelled three times leaves no session and an empty selection', async () => {
    const dismissals = ['Escape', 'Escape', 'cancel'] as const
    for (const dismissal of dismissals) {
      const ui = mount({ documents: { [FRAGMENT_DOCUMENT]: loaded(FRAGMENT_DOCUMENT, FRAGMENT_SOURCE) } })
      await openAndSelect(ui, 6, 10)
      const dialog = await ui.findByRole('dialog', { name: interactionZh['selection.title'] })
      expect(dialog.querySelector('[data-bq-selection-layer]')?.textContent).toBe(interactionZh['selection.layerOriginal'])
      // The popup opens under the tool row, never over it.
      const popup = dialog.getBoundingClientRect()
      const tools = ui.container.querySelector('[data-bq-reading-tools]')?.getBoundingClientRect()
      if (tools !== undefined) expect(popup.top).toBeGreaterThanOrEqual(tools.bottom)

      if (dismissal === 'Escape') {
        fireEvent.keyDown(document, { key: 'Escape' })
        fireEvent.keyUp(document, { key: 'Escape' })
      } else {
        fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.cancel'] }))
      }
      await waitFor(() => { expect(ui.queryByRole('dialog')).toBeNull() })
      expect(window.getSelection()?.isCollapsed).toBe(true)
      expect(ui.confirmQuoteFork).not.toHaveBeenCalled()
      ui.unmount()
    }
  })
})
