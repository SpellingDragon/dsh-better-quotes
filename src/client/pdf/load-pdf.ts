/**
 * One PDF, from complete bytes to page content.
 *
 * The runtime is a parameter so extraction and this load are drivable without a browser: PDF.js needs a
 * Worker and a canvas, and neither exists outside one. Production callers pass nothing and get the
 * browser runtime, which is imported here rather than at module load: the library and its inlined
 * resources cost several megabytes, and a session that never opens a PDF must not pay for them.
 *
 * The document is destroyed on every failed path out of this function, because a loaded PDF holds a
 * Worker and the Blob URL its source came from. A successful extraction hands the open document to the
 * reading view instead (see `pdf-live-document`): the view rasterizes pages lazily while it is shown and
 * destroys the document when it closes.
 * @module src/client/pdf/load-pdf
 */
import { extractPdfContent, PdfContentError, type PdfContent } from './pdf-content.ts'
import { retainPdfDocument } from './pdf-live-document.ts'
import type { PdfRuntime } from './pdf-runtime.ts'

/**
 * Open complete PDF bytes and extract every page.
 * @param data - the whole file.
 * @param signal - load and extraction lifetime.
 * @param runtime - library seam; omitted, the browser runtime is imported and used.
 * @returns the pages and their joined text projection.
 * @throws {PdfContentError} when the document cannot be opened, read, drawn, or was cancelled.
 */
export async function loadPdfDocument(
  data: Uint8Array,
  signal: AbortSignal,
  runtime?: PdfRuntime,
): Promise<PdfContent> {
  if (signal.aborted) throw new PdfContentError('aborted', 'the PDF load was cancelled')
  const library = runtime ?? (await import('./pdf-runtime.ts')).browserPdfRuntime()
  const document = await library.open(data, signal).catch((cause: unknown) => {
    throw new PdfContentError('pdf-failed', `the PDF could not be opened: ${cause instanceof Error ? cause.message : String(cause)}`)
  })
  try {
    const content = await extractPdfContent(document, signal)
    retainPdfDocument(content.pages, document, signal)
    return content
  } catch (cause) {
    await document.destroy().catch((releaseCause: unknown) => {
      // A teardown failure is reported, never thrown over the load's own failure: the Worker is
      // released either way.
      console.error('better-quotes: releasing the PDF document failed', releaseCause)
    })
    throw cause
  }
}
