// @vitest-environment jsdom
/**
 * The reading view over a PDF: extracted text stays selectable, pages without a text layer show their
 * image, the projection a fragment anchor is captured over is the extracted text joined by page, and a
 * binary file that is not a PDF is reported as a format the view cannot open.
 *
 * Only two things are doubles here. The PDF library (a Worker and a canvas do not exist in this
 * environment) and the Remote's transport. The component, its store, the content route, the byte
 * windowing, the PDF page model, and fragment anchoring are the production code paths.
 */
import { useSyncExternalStore, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceFileBytes } from '@deepseek-ai/dsh-api-workspace-files/types'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { captureDocumentAnchor, contentHash, resolveDocumentSource } from '../src/lineage/anchor.ts'
import { formatQuoteForkMessage, buildParentChain, parseLineageMetadata } from '../src/lineage/metadata.ts'
import type { LineageMetadata } from '../src/lineage/types.ts'
import { PDF_HEADER_BYTES } from '../src/client/pdf/file-kind.ts'
import type { PdfContentPage } from '../src/client/pdf/pdf-content.ts'
import type { PdfDocument, PdfRuntime } from '../src/client/pdf/pdf-runtime.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { loadReadingContent, type DocumentByteRead } from '../src/client/reading/load-content.ts'
import { DocumentReadError, type DocumentPageRead } from '../src/client/reading/load-document.ts'
import { createReadingStore, type ReadingState } from '../src/client/reading/reading-store.ts'
import { createReadingRequestSource } from '../src/client/reading/request.ts'
import {
  ReadingView,
  type LoadedReadingDocument,
  type QuoteForkRequest,
  type ReadingViewInjected,
  type ReadingViewProps,
} from '../src/client/reading/ReadingView.tsx'
import { hookOfSource, lineageHook, translate } from './interaction-fixture.client.ts'

// The primitives package pulls a large icon set; a markdown document never reaches this spec, so the
// renderer is replaced by a plain block.
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { readonly text: string }) => createElement('div', { 'data-markdown': '' }, text),
    Toast: () => null,
  }
})

const SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }
const PDF_PATH = '/papers/.24937'
const PDF_BYTES = new TextEncoder().encode('%PDF-1.7\n%âãÏÓ\n1 0 obj\n')

const NO_LINEAGE: Pick<ReadingViewInjected, 'childrenOf' | 'treeOf' | 'parentOf' | 'measure'> = {
  childrenOf: () => [],
  treeOf: () => undefined,
  parentOf: () => undefined,
  measure: () => ({ viewport: { top: 0, left: 0, bottom: 0, right: 0 }, anchors: [] }),
}

/** Text pages and one image page: a document the reading view shows as both. */
const MIXED_PAGES: readonly PdfContentPage[] = [
  { kind: 'text', pageNumber: 1, text: 'Invoice Total 42\nShip to Berlin' },
  { kind: 'image', pageNumber: 2, image: 'data:image/png;base64,page-two' },
  { kind: 'text', pageNumber: 3, text: 'Terms apply' },
]

/** The projection those pages produce: page texts joined by one newline, images contributing nothing. */
const MIXED_TEXT = 'Invoice Total 42\nShip to Berlin\n\nTerms apply'

/** One PDF document as the registration hands it back after loading. */
function pdfDocument(pages: readonly PdfContentPage[], text: string): LoadedReadingDocument {
  return {
    sessionId: SessionId('session-1'),
    path: PDF_PATH,
    text,
    version: 'v1',
    contentHash: 'b'.repeat(64),
    format: 'pdf',
    pages,
  }
}

/** A runtime whose document reports one text page per input and never draws. */
function textRuntime(items: readonly { readonly str: string; readonly hasEOL: boolean }[][]): PdfRuntime {
  const document: PdfDocument = {
    numPages: items.length,
    async getPage(pageNumber: number) {
      const page = items[pageNumber - 1] ?? []
      return { getTextContent: async () => ({ items: page }), cleanup: () => undefined }
    },
    async renderPage() {
      throw new Error('a page with text is never rendered')
    },
    async destroy() { return undefined },
  }
  return { async open() { return document } }
}

interface MountOptions {
  /** What `loadDocument` answers; an absent entry fails the load. */
  readonly loadDocument?: (path: string, signal?: AbortSignal) => Promise<LoadedReadingDocument>
}

/**
 * Mount the reading panel with a real store and a stub inject face.
 * @param options - the loader the panel calls.
 * @returns the rendered panel, its store actions, and the inject stubs to assert on.
 */
function mount(options: MountOptions = {}) {
  const instance = createReadingStore().create()
  // The requests the registration publishes into; the panel reads them through the bound `useRequest` seat.
  const requests = createReadingRequestSource()
  const loadDocument = vi.fn(options.loadDocument ?? (async (path: string): Promise<LoadedReadingDocument> => {
    throw new DocumentReadError('read-failed', `cannot read ${path}`)
  }))
  const confirmQuoteFork = vi.fn(async (_request: QuoteForkRequest): Promise<{ childSessionId: string }> => ({ childSessionId: 'child-1' }))
  const openChild = vi.fn()
  const openMindmap = vi.fn()
  const openDocument = vi.fn()
  const paintHighlight = vi.fn()

  const base = {
    useStore: <S,>(selector: (state: ReadingState) => S): S => useSyncExternalStore(
      (notify: () => void) => instance.subscribe(notify),
      () => selector(instance.getSnapshot()),
    ),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(SESSIONS),
    useDiscussion: <S,>(selector: (value: undefined) => S): S => selector(undefined),
    useRequest: hookOfSource(requests),
    useLineage: lineageHook(),
    openDocument,
    loadDocument,
    closeDocument: vi.fn(),
    confirmQuoteFork,
    openChild,
    openMindmap,
    highlightSupported: true,
    paintHighlight,
    jumpToChild: vi.fn(),
    backToParent: vi.fn(),
    discussChild: vi.fn(),
    focusFragment: vi.fn(),
    translationCatalog: vi.fn(async () => undefined),
    translationIndex: vi.fn(async () => { throw new Error('no translation fixture') }),
    translationUnitBody: vi.fn(async () => undefined),
    sourcePin: () => undefined,
    locateSource: vi.fn(),
    openSession: vi.fn(),
    SessionProvider: ({ children }: { children?: ReactNode }) => children,
    renderSlot: () => null,
    ...NO_LINEAGE,
    t: translate,
  }

  const ui = render(<ReadingView {...(base as unknown as ReadingViewProps)} />)
  /**
   * Ask the panel to open one document, the way the registration's inject face does: the request is
   * published into the observable the panel's `useRequest` seat reads.
   * @param path - address to open.
   */
  const open = (path: string): void => { requests.request(path, false) }
  return { ...ui, loadDocument, confirmQuoteFork, paintHighlight, open, state: instance }
}

/** The body the reader scrolls and selects in. */
function bodyOf(container: HTMLElement): HTMLElement {
  const body = container.querySelector<HTMLElement>('[data-bq-reading-body]')
  if (body === null) throw new Error('reading view has no body')
  return body
}

/**
 * Select the characters between two offsets of the body's projection, as a reader dragging over the
 * pages does; the selection may span page blocks.
 */
function selectProjection(root: Element, start: number, end: number): void {
  const point = (target: number): { readonly node: Node; readonly offset: number } => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let at = 0
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const length = node.textContent?.length ?? 0
      if (target <= at + length) return { node, offset: target - at }
      at += length
    }
    throw new Error(`offset ${String(target)} is past the projection`)
  }
  const from = point(start)
  const to = point(end)
  const range = document.createRange()
  range.setStart(from.node, from.offset)
  range.setEnd(to.node, to.offset)
  const selection = window.getSelection()
  if (selection === null) throw new Error('document has no selection')
  selection.removeAllRanges()
  selection.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
}

beforeEach(() => { window.getSelection()?.removeAllRanges() })
afterEach(() => {
  window.getSelection()?.removeAllRanges()
  cleanup()
})

describe('reading view over a PDF', () => {
  it('renders extracted pdf text as selectable pages beside page images', async () => {
    const ui = mount({ loadDocument: async () => pdfDocument(MIXED_PAGES, MIXED_TEXT) })

    ui.open(PDF_PATH)

    await waitFor(() => { expect(bodyOf(ui.container).querySelectorAll('[data-bq-pdf-page]')).toHaveLength(3) })
    const body = bodyOf(ui.container)
    // Text pages arrive as text, so the reader can select them; the textless page shows its image.
    expect([...body.querySelectorAll('pre')].map(node => node.textContent)).toEqual([
      'Invoice Total 42\nShip to Berlin',
      'Terms apply',
    ])
    const image = body.querySelector('img')
    expect(image?.getAttribute('src')).toBe('data:image/png;base64,page-two')
    // The projection the anchor is captured over is the extracted text joined by page, nothing else.
    expect(body.textContent).toBe(MIXED_TEXT)
  })

  it('renders past cap pages as unrendered with a locale notice', async () => {
    const pages: readonly PdfContentPage[] = [
      { kind: 'text', pageNumber: 1, text: 'Page one' },
      { kind: 'unrendered', pageNumber: 2 },
    ]
    const ui = mount({ loadDocument: async () => pdfDocument(pages, 'Page one\n') })

    ui.open(PDF_PATH)

    await waitFor(() => { expect(bodyOf(ui.container).textContent).toBe('Page one\n') })
    // The notice sits outside the body: it must not enter the projection a fragment anchor measures.
    const notice = [...ui.container.querySelectorAll('.bq-reading-notice')]
      .map(node => node.textContent)
      .find(text => text?.includes('1'))
    expect(notice).toBe(interactionZh['reading.pdfImagesSkipped'].replace('{count}', '1'))
    expect(bodyOf(ui.container).textContent).not.toContain('图像渲染上限')
    // The capped page is still accounted for by position rather than dropped.
    expect(bodyOf(ui.container).querySelectorAll('[data-bq-pdf-page]')).toHaveLength(1)
  })

  it('reports an unsupported binary format instead of the raw not utf8 failure', async () => {
    const ui = mount({
      loadDocument: async () => {
        throw new DocumentReadError('unsupported-format', '/tmp/image.bin is neither UTF-8 text nor a PDF', {
          code: 'workspace-file/not-text',
          message: '"/tmp/image.bin" is not UTF-8 text',
        })
      },
    })

    ui.open('/tmp/image.bin')

    await waitFor(() => { expect(ui.container.querySelector('[role="alert"]')).not.toBeNull() })
    const alert = ui.container.querySelector('[role="alert"]')?.textContent ?? ''
    expect(alert).toBe(interactionZh['reading.unsupportedFormat'])
    expect(alert).not.toContain('not UTF-8')
  })

  it('pages the workspace byte read through the production pdf loader for a sniffed pdf', async () => {
    const byteReads: { offset: number; length: number | undefined }[] = []
    const pageReads: string[] = []
    const readBytes: DocumentByteRead = async (_sessionId, path, request) => {
      const offset = request.range?.offset ?? 0
      byteReads.push({ offset, length: request.range?.length })
      const end = request.range?.length === undefined ? PDF_BYTES.length : Math.min(PDF_BYTES.length, offset + request.range.length)
      const value: WorkspaceFileBytes = {
        absolutePath: path,
        version: 'v1',
        bytes: PDF_BYTES.length,
        offset,
        data: PDF_BYTES.subarray(offset, end),
        eof: offset + end >= PDF_BYTES.length,
      }
      return { ok: true, value }
    }
    const readPage: DocumentPageRead = async (_sessionId, path) => {
      pageReads.push(path)
      throw new Error('a PDF must not be read as text')
    }
    const opened: Uint8Array[] = []
    const pageRuntime = textRuntime([[{ str: 'Invoice Total 42', hasEOL: false }]])
    const runtime: PdfRuntime = {
      async open(data) {
        opened.push(data)
        return pageRuntime.open(data, new AbortController().signal)
      },
    }

    // The production loader, wired to the production component: only transport and the library are doubles.
    const ui = mount({
      loadDocument: async (path, signal) => {
        const content = await loadReadingContent(
          { readPage, readBytes },
          { sessionId: SessionId('session-1'), path },
          signal,
          runtime,
        )
        return {
          sessionId: SessionId('session-1'),
          path,
          text: content.text,
          version: content.version,
          contentHash: await contentHash(content.text),
          format: content.pages === undefined ? 'text' : 'pdf',
          ...(content.pages === undefined ? {} : { pages: content.pages }),
        }
      },
    })

    ui.open(PDF_PATH)

    await waitFor(() => { expect(bodyOf(ui.container).textContent).toBe('Invoice Total 42') })
    // The four-byte probe decides the kind, then the bytes are read whole and handed to the library.
    expect(byteReads[0]).toEqual({ offset: 0, length: PDF_HEADER_BYTES })
    expect([...(opened[0] ?? new Uint8Array())]).toEqual([...PDF_BYTES])
    expect(pageReads).toEqual([])
    expect(ui.state.getSnapshot().load).toMatchObject({
      kind: 'ready',
      text: 'Invoice Total 42',
      pages: [{ kind: 'text', pageNumber: 1, text: 'Invoice Total 42' }],
    })
  })

  it('captures a pdf fragment anchor over the extracted text projection', async () => {
    const ui = mount({ loadDocument: async () => pdfDocument(MIXED_PAGES, MIXED_TEXT) })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(bodyOf(ui.container).textContent).toBe(MIXED_TEXT) })

    // A fragment that starts on page 1 and runs into page 3, across the image page in between.
    const start = MIXED_TEXT.indexOf('Ship to')
    const end = MIXED_TEXT.indexOf('Terms apply') + 'Terms apply'.length
    selectProjection(bodyOf(ui.container), start, end)
    await waitFor(() => { expect(ui.container.querySelector('.bq-selection-quote')).not.toBeNull() })

    expect(ui.container.querySelector('.bq-selection-quote')?.textContent).toBe(MIXED_TEXT.slice(start, end))

    fireEvent.click(ui.container.querySelectorAll('.bq-selection-actions button')[1] as HTMLElement)

    await waitFor(() => { expect(ui.confirmQuoteFork).toHaveBeenCalledTimes(1) })
    const request = ui.confirmQuoteFork.mock.calls[0]?.[0] as QuoteForkRequest
    // The projection handed to the anchor is the extracted text, not the page markup.
    expect(request.renderedText).toBe(MIXED_TEXT)
    expect(request.documentPath).toBe(PDF_PATH)
    const anchor = captureDocumentAnchor(request.renderedText, request.start, request.end)
    expect(anchor.exact).toBe(MIXED_TEXT.slice(start, end))
    expect(anchor.offsetHint).toBe(start)
    // The same capture over a fresh extraction of the same pages locates the fragment again.
    const reextracted = MIXED_PAGES.map(page => (page.kind === 'text' ? page.text : '')).join('\n')
    expect(reextracted.slice(anchor.offsetHint, anchor.offsetHint + anchor.exact.length)).toBe(anchor.exact)
  })

  it('marks a pdf fragment stale when the re-extracted text no longer holds it', async () => {
    const ui = mount({ loadDocument: async () => pdfDocument(MIXED_PAGES, MIXED_TEXT) })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(bodyOf(ui.container).textContent).toBe(MIXED_TEXT) })
    const start = MIXED_TEXT.indexOf('Ship to Berlin')
    selectProjection(bodyOf(ui.container), start, start + 'Ship to Berlin'.length)
    await waitFor(() => { expect(ui.container.querySelector('.bq-selection-quote')).not.toBeNull() })
    fireEvent.click(ui.container.querySelectorAll('.bq-selection-actions button')[1] as HTMLElement)
    await waitFor(() => { expect(ui.confirmQuoteFork).toHaveBeenCalledTimes(1) })
    const request = ui.confirmQuoteFork.mock.calls[0]?.[0] as QuoteForkRequest
    const anchor = captureDocumentAnchor(request.renderedText, request.start, request.end)

    // The PDF was replaced: the re-extracted projection no longer carries the quoted sentence.
    const { reanchorDocument } = await import('../src/lineage/anchor.ts')
    expect(reanchorDocument(anchor, 'Invoice Total 42\nTerms apply')).toEqual({ kind: 'stale', reason: 'no-match' })
  })

  it('quotes a selected pdf fragment through the real quote fork request', async () => {
    const ui = mount({ loadDocument: async () => pdfDocument(MIXED_PAGES, MIXED_TEXT) })
    ui.open(PDF_PATH)
    await waitFor(() => { expect(bodyOf(ui.container).textContent).toBe(MIXED_TEXT) })
    const start = MIXED_TEXT.indexOf('Invoice Total 42')
    selectProjection(bodyOf(ui.container), start, start + 'Invoice Total 42'.length)
    const input = await waitFor(() => {
      const field = ui.container.querySelector<HTMLInputElement>('.bq-selection-input')
      expect(field).not.toBeNull()
      return field as HTMLInputElement
    })
    fireEvent.change(input, { target: { value: 'Is this total final?' } })
    fireEvent.click(ui.container.querySelectorAll('.bq-selection-actions button')[1] as HTMLElement)
    await waitFor(() => { expect(ui.confirmQuoteFork).toHaveBeenCalledTimes(1) })
    const request = ui.confirmQuoteFork.mock.calls[0]?.[0] as QuoteForkRequest

    // The same three calls the registration makes for a fragment quote: source, anchor, envelope.
    const source = await resolveDocumentSource(request.documentPath, request.renderedText)
    const anchor = captureDocumentAnchor(request.renderedText, request.start, request.end)
    const metadata: LineageMetadata = {
      source,
      anchor,
      parentChain: buildParentChain({ source }),
      quote: anchor.exact,
    }
    const reparsed = parseLineageMetadata(formatQuoteForkMessage(metadata, request.question))
    expect(reparsed).toEqual(metadata)
    // The source is a document source naming the PDF, and the hash covers the extracted text.
    expect(reparsed?.source).toEqual({
      kind: 'document',
      documentPath: PDF_PATH,
      contentHash: await contentHash(MIXED_TEXT),
    })
    expect(reparsed?.quote).toBe('Invoice Total 42')
    expect(reparsed?.parentChain).toEqual([{ kind: 'document', id: PDF_PATH }])
  })
})
