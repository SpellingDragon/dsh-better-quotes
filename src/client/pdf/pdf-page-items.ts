/**
 * One page's text runs, normalized once per open document.
 *
 * Both the in-place layer and the translation planner read a page's runs: the layer for the boxes it draws
 * in, the planner for the segments it plans units over. The extraction and the normalization are the same
 * work for both, so they are read once per page and shared. A page the document cannot describe — no text
 * layer, a rotated page — reads as absent, and both callers keep the original page.
 * @module src/client/pdf/pdf-page-items
 */
import { PDF_PAGE_SCALE, type PdfDocument } from './pdf-runtime.ts'
import type { PdfContentPage } from './pdf-content.ts'
import type { PdfTextItem } from './page-blocks.ts'

/** One page's runs as the geometry functions read them. */
export interface PageItems {
  /** The page's extracted text, the string the plan and the reader address. */
  readonly text: string
  /** The runs, in page-space units with their font metrics. */
  readonly items: readonly PdfTextItem[]
  /** Page height in the same page-space units. */
  readonly pageHeight: number
}

const pageItemsCache = new WeakMap<PdfDocument, WeakMap<PdfContentPage, Map<string, Promise<PageItems | undefined>>>>()

/** Whether a text transform keeps the baseline horizontal and the glyphs upright. */
function uprightTransform(transform: readonly number[]): boolean {
  const [a, b, c, d] = transform
  return b === 0 && c === 0 && (a ?? 0) > 0 && (d ?? 0) > 0
}

/**
 * Read one page's runs, from the document's cache when this page was read before.
 * @param pdfDocument - the open document.
 * @param page - the page to read.
 * @returns the page's text and runs, or undefined when the document cannot describe the page upright.
 */
export function readPageItems(pdfDocument: PdfDocument, page: PdfContentPage): Promise<PageItems | undefined> {
  let pages = pageItemsCache.get(pdfDocument)
  if (pages === undefined) {
    pages = new WeakMap()
    pageItemsCache.set(pdfDocument, pages)
  }
  let entries = pages.get(page)
  if (entries === undefined) {
    entries = new Map()
    pages.set(page, entries)
  }
  const key = `${page.pageNumber}:${page.kind}:${page.kind === 'text' ? page.text : ''}`
  const cached = entries.get(key)
  if (cached !== undefined) return cached
  const pending = (async (): Promise<PageItems | undefined> => {
    if (pdfDocument.pageTextLayer === undefined) return undefined
    const layer = await pdfDocument.pageTextLayer(page.pageNumber)
    // The geometry draws unrotated words inside the page's rectangle; a rotated page has no such rectangle.
    if ((layer.viewport.rotation ?? 0) % 360 !== 0) return undefined
    // A page can be upright while one label, watermark or table heading is rotated inside it. Normalizing
    // that item's translation alone would put its words in a horizontal box the page never painted.
    if (layer.textContent.items.some(item => 'str' in item && item.str !== '' && !uprightTransform(item.transform))) return undefined
    const styles = layer.textContent.styles
    const items = layer.textContent.items.flatMap((item) => {
      if (!('str' in item)) return []
      const style = styles[item.fontName]
      // The run's font size: its transform unless the producer reported no scale, then its height.
      const em = Math.hypot(item.transform[2] ?? 0, item.transform[3] ?? 0) || (item.height ?? 0)
      return [{
        str: item.str,
        transform: [0, 0, 0, 0, (item.transform[4] ?? 0) * PDF_PAGE_SCALE, (item.transform[5] ?? 0) * PDF_PAGE_SCALE],
        width: (item.width ?? 0) * PDF_PAGE_SCALE,
        height: (item.height ?? 0) * PDF_PAGE_SCALE,
        em: em * PDF_PAGE_SCALE,
        // A style whose ascent and descent are both zero describes no box at all — some embedded
        // fonts report that way — so the run falls back to its height above the baseline.
        ...(style === undefined || (style.ascent === 0 && style.descent === 0)
          ? {}
          : { ascent: style.ascent, descent: style.descent }),
        monospace: style?.fontFamily === 'monospace',
        // The face the producer reports, passed through as it reports it: the layer sets a translated line
        // in its original line's face, and only the producer knows the name.
        fontFamily: style?.fontFamily,
        hasEOL: item.hasEOL,
      }]
    })
    return {
      text: page.kind === 'text' ? page.text : '',
      items,
      pageHeight: layer.viewport.height,
    }
  })().catch(() => undefined)
  entries.set(key, pending)
  return pending
}
