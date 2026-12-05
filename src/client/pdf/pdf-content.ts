/**
 * Page content of one opened PDF: the extracted text layer per page, or the page image when the page
 * has no text layer at all.
 *
 * A page's text is what the reading view renders as selectable text and what a fragment anchor is
 * captured over, so pages join with `\n` into one projection and nothing else contributes characters:
 * an image page contributes an empty string, keeping every other page's offsets where the extracted
 * text put them. Extraction never invents text for a page: a page without a text layer becomes an
 * image or, past the image cap, an explicitly unrendered page.
 *
 * Text runs are concatenated in reading order and broken only where PDF.js reports `hasEOL`. Joining
 * with a separator instead would split words the file kept whole (a run per word is common), and never
 * breaking lines would glue the end of one line to the start of the next.
 * @module src/client/pdf/pdf-content
 */
import type { PdfDocument } from './pdf-runtime.ts'

/** Largest number of pages one document rasterizes; a scanned book would otherwise hold every page in memory. */
export const PDF_MAX_IMAGES = 40

/** One page of extracted content: text, a page image, or a page past the image cap. */
export type PdfContentPage =
  | {
    readonly kind: 'text'
    readonly pageNumber: number
    /** The page's text layer, broken where PDF.js reported a line end. */
    readonly text: string
  }
  | {
    readonly kind: 'image'
    readonly pageNumber: number
    /** PNG data URL of the rasterized page. */
    readonly image: string
  }
  | {
    readonly kind: 'unrendered'
    readonly pageNumber: number
  }

/** What one document extracts to: its pages and their joined projection. */
export interface PdfContent {
  readonly pages: readonly PdfContentPage[]
  /** Page texts joined by `\n`; image and unrendered pages contribute nothing. */
  readonly text: string
}

/** Why extraction produced no content. */
export type PdfContentFailureCode = 'pdf-failed' | 'aborted'

/** Failure of one extraction; `pdf-failed` carries PDF.js's own explanation in `message`. */
export class PdfContentError extends Error {
  readonly code: PdfContentFailureCode

  /**
   * @param code - which failure this is.
   * @param message - diagnostic naming the step that failed.
   */
  constructor(code: PdfContentFailureCode, message: string) {
    super(message)
    this.name = 'PdfContentError'
    this.code = code
  }
}

/**
 * Extract every page's text, rasterizing the pages that carry none.
 * @param document - the opened document.
 * @param signal - extraction lifetime; an aborted extraction throws without returning pages.
 * @returns the pages and their joined projection.
 * @throws {PdfContentError} when extraction is cancelled or PDF.js fails to read a page or draw one.
 */
export async function extractPdfContent(document: PdfDocument, signal: AbortSignal): Promise<PdfContent> {
  const pages: PdfContentPage[] = []
  let images = 0
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    if (signal.aborted) throw new PdfContentError('aborted', `extracting page ${String(pageNumber)} was cancelled`)
    const text = await pageText(document, pageNumber, signal)
    if (text.trim() !== '') {
      pages.push({ kind: 'text', pageNumber, text })
      continue
    }
    if (images >= PDF_MAX_IMAGES) {
      pages.push({ kind: 'unrendered', pageNumber })
      continue
    }
    pages.push({ kind: 'image', pageNumber, image: await pageImage(document, pageNumber, signal) })
    images += 1
  }
  return { pages, text: pages.map(page => (page.kind === 'text' ? page.text : '')).join('\n') }
}

/** One page's text layer, released before this returns. */
async function pageText(document: PdfDocument, pageNumber: number, signal: AbortSignal): Promise<string> {
  const page = await document.getPage(pageNumber).catch((cause: unknown) => {
    throw failed(`claiming page ${String(pageNumber)}`, cause)
  })
  try {
    if (signal.aborted) throw new PdfContentError('aborted', `extracting page ${String(pageNumber)} was cancelled`)
    return textOf((await page.getTextContent()).items)
  } catch (cause) {
    throw cause instanceof PdfContentError ? cause : failed(`reading the text of page ${String(pageNumber)}`, cause)
  } finally {
    page.cleanup()
  }
}

/** One page's image, reported as a failure when the runtime cannot draw it. */
async function pageImage(document: PdfDocument, pageNumber: number, signal: AbortSignal): Promise<string> {
  if (signal.aborted) throw new PdfContentError('aborted', `rendering page ${String(pageNumber)} was cancelled`)
  try {
    return (await document.renderPage(pageNumber)).image
  } catch (cause) {
    throw failed(`rendering page ${String(pageNumber)}`, cause)
  }
}

/**
 * Concatenate one page's text items in reading order.
 * @param items - PDF.js text content items; marked-content markers carry no `str` and are skipped.
 * @returns the page text, with `\n` after every run PDF.js marked as a line end.
 */
function textOf(items: readonly unknown[]): string {
  let text = ''
  for (const item of items) {
    if (!isTextRun(item)) continue
    text += item.str
    if (item.hasEOL) text += '\n'
  }
  return text
}

/** Whether one text content item is a text run rather than a marked-content marker. */
function isTextRun(item: unknown): item is { readonly str: string; readonly hasEOL: boolean } {
  return typeof item === 'object' && item !== null
    && 'str' in item && typeof item.str === 'string'
    && 'hasEOL' in item && typeof item.hasEOL === 'boolean'
}

/** PDF.js's own explanation of a page failure, wrapped as this module's failure. */
function failed(step: string, cause: unknown): PdfContentError {
  return new PdfContentError('pdf-failed', `could not read the PDF while ${step}: ${cause instanceof Error ? cause.message : String(cause)}`)
}
