/** Page content: text runs joined in reading order, textless pages rasterized, and the image cap. */
import { describe, expect, it } from 'vitest'
import {
  extractPdfContent,
  PDF_MAX_IMAGES,
  PdfContentError,
  type PdfContentPage,
} from '../src/client/pdf/pdf-content.ts'
import type { PdfDocument, PdfPage } from '../src/client/pdf/pdf-runtime.ts'

/** One text run as PDF.js reports it. */
function run(str: string, hasEOL = false): { readonly str: string; readonly hasEOL: boolean } {
  return { str, hasEOL }
}

/** One marked-content marker: present in the item list, carrying no text. */
const MARKER = { type: 'beginMarkedContent', tag: 'Span' }

/** What one fake page offers. */
interface FakePage {
  readonly items: readonly unknown[]
  /** Image the fake runtime returns for this page; a page is never rendered when it has text. */
  readonly image?: string
}

/**
 * A document double for the library seam.
 *
 * Only the library is replaced: the pages, their text items, and the images are what a real document
 * would report, so extraction runs its own code over them.
 */
function fakeDocument(pages: readonly FakePage[]): {
  readonly document: PdfDocument
  readonly rendered: number[]
  readonly cleaned: number[]
} {
  const rendered: number[] = []
  const cleaned: number[] = []
  const document: PdfDocument = {
    numPages: pages.length,
    async getPage(pageNumber: number): Promise<PdfPage> {
      const page = pages[pageNumber - 1]
      if (page === undefined) throw new Error(`no page ${String(pageNumber)}`)
      return {
        getTextContent: async () => ({ items: page.items }),
        cleanup: () => { cleaned.push(pageNumber) },
      }
    },
    async renderPage(pageNumber: number) {
      rendered.push(pageNumber)
      const page = pages[pageNumber - 1]
      if (page === undefined) throw new Error(`no page ${String(pageNumber)}`)
      return { image: page.image ?? `data:image/png;base64,page-${String(pageNumber)}`, width: 612, height: 792 }
    },
    async destroy() { return undefined },
  }
  return { document, rendered, cleaned }
}

/** Text of the projection, the basis an anchor is captured over. */
function projection(pages: readonly PdfContentPage[]): string {
  return pages.map(page => (page.kind === 'text' ? page.text : '')).join('\n')
}

describe('PDF page content', () => {
  it('extracts page text in reading order and breaks lines at hasEOL', async () => {
    const { document, rendered, cleaned } = fakeDocument([
      { items: [run('First line', true), run('Second line'), MARKER, run(' then more', true)] },
      { items: [run('Page two')] },
    ])

    const content = await extractPdfContent(document, new AbortController().signal)

    // Runs concatenate in reading order and break only where PDF.js reports a line end; markers carry no text.
    expect(content.pages).toEqual([
      { kind: 'text', pageNumber: 1, text: 'First line\nSecond line then more\n' },
      { kind: 'text', pageNumber: 2, text: 'Page two' },
    ])
    // Pages join with one newline: that string is the reading projection and the re-anchoring basis.
    expect(content.text).toBe('First line\nSecond line then more\n\nPage two')
    expect(projection(content.pages)).toBe(content.text)
    // A page with text is never rasterized, and every page is released.
    expect(rendered).toEqual([])
    expect(cleaned).toEqual([1, 2])
  })

  it('publishes no page when the extraction is aborted', async () => {
    const controller = new AbortController()
    const pages: FakePage[] = [
      { items: [run('First page')] },
      { items: [run('Second page')] },
    ]
    const { document, cleaned } = fakeDocument(pages)
    // Cancel while the second page's text is being read, the way a closed panel does.
    const text = document.getPage
    document.getPage = async (pageNumber: number) => {
      const page = await text(pageNumber)
      if (pageNumber === 2) controller.abort()
      return page
    }

    const extraction = extractPdfContent(document, controller.signal)

    await expect(extraction).rejects.toBeInstanceOf(PdfContentError)
    await expect(extraction).rejects.toMatchObject({ code: 'aborted' })
    // The page that was open is still released; nothing is returned to be published.
    expect(cleaned).toEqual([1, 2])
  })

  it('renders a textless page as a page image', async () => {
    const { document, rendered } = fakeDocument([
      { items: [run('Selectable text')] },
      { items: [] },
      { items: [MARKER] },
      { items: [run('   ', true)] },
    ])

    const content = await extractPdfContent(document, new AbortController().signal)

    expect(content.pages).toEqual([
      { kind: 'text', pageNumber: 1, text: 'Selectable text' },
      { kind: 'image', pageNumber: 2, image: 'data:image/png;base64,page-2' },
      // Markers and whitespace are still no text layer: those pages show their image too.
      { kind: 'image', pageNumber: 3, image: 'data:image/png;base64,page-3' },
      { kind: 'image', pageNumber: 4, image: 'data:image/png;base64,page-4' },
    ])
    expect(rendered).toEqual([2, 3, 4])
    // Image pages add no characters, so the text page's offsets stay where its text put them.
    expect(content.text).toBe('Selectable text\n\n\n')
  })

  it('marks pages past the image cap as unrendered instead of growing without bound', async () => {
    const pages: FakePage[] = Array.from({ length: PDF_MAX_IMAGES + 2 }, () => ({ items: [] }))
    const { document, rendered } = fakeDocument(pages)

    const content = await extractPdfContent(document, new AbortController().signal)

    expect(rendered).toHaveLength(PDF_MAX_IMAGES)
    expect(content.pages.slice(-2)).toEqual([
      { kind: 'unrendered', pageNumber: PDF_MAX_IMAGES + 1 },
      { kind: 'unrendered', pageNumber: PDF_MAX_IMAGES + 2 },
    ])
    // Past the cap a page is still reported by position, so nothing is silently dropped.
    expect(content.pages).toHaveLength(PDF_MAX_IMAGES + 2)
    expect(content.text).toBe('\n'.repeat(PDF_MAX_IMAGES + 1))
  })
})
