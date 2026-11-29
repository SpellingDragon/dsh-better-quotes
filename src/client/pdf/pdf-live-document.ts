/**
 * The open PDF document a finished load hands to the reading view.
 *
 * Extraction reads every page's text and then the load returns, but the reading view rasterizes pages
 * lazily while it is on screen and lays out their selectable text layer, so the document has to outlive
 * the load that produced it. The load's own result carries only pages and text — the content route and
 * the store pass those through unchanged — so the open document is handed over here, keyed by the very
 * pages array the view receives. The view claims it for as long as it renders those pages and releases
 * it when it unmounts or switches documents; releasing destroys the document, its Worker, and the Blob
 * URL the Worker came from.
 *
 * One document is retained at a time, matching the one document the reading view shows. A newer load
 * supersedes an unclaimed handoff, and the load's abort signal abandons one the view never claimed, so a
 * load that settles after its panel closed does not leave a Worker running.
 *
 * A document the view showed stays the retained one after the view releases it: the reading view
 * unmounts whenever the reader goes back to the conversation while the document stays open, and the view
 * that mounts again claims the same document instead of showing the pages without one. A newer load
 * destroys it.
 * @module src/client/pdf/pdf-live-document
 */
import type { PdfContentPage } from './pdf-content.ts'
import type { PdfDocument } from './pdf-runtime.ts'

/** One retained document and the claims held against it. */
interface RetainedDocument {
  readonly pages: readonly PdfContentPage[]
  readonly document: PdfDocument
  claims: number
  /** Whether a view ever showed this document; only a handoff no view claimed is abandoned. */
  shown: boolean
  disposed: boolean
}

/** The handoff the next reading view render claims; superseded by the next successful PDF load. */
let retained: RetainedDocument | undefined

/** A borrowed document; releasing it returns the document to the handoff's disposal. */
export interface PdfDocumentLease {
  readonly document: PdfDocument
  /** Return this claim. Idempotent; the document is destroyed once the last claim is returned. */
  release(): void
}

/**
 * Hand one finished extraction's document to the reading view instead of destroying it.
 * @param pages - the pages array the extraction returned; the view claims the document by this identity.
 * @param document - the open document, owned by the handoff until claimed or abandoned.
 * @param signal - the load's lifetime; an abort abandons the handoff while no view holds it.
 */
export function retainPdfDocument(
  pages: readonly PdfContentPage[],
  document: PdfDocument,
  signal: AbortSignal,
): void {
  const previous = retained
  const entry: RetainedDocument = { pages, document, claims: 0, shown: false, disposed: false }
  retained = entry
  // A claimed predecessor belongs to the view still showing it; that view's release destroys it.
  if (previous !== undefined && previous.claims === 0) dispose(previous)
  const abandon = (): void => { if (entry.claims === 0 && !entry.shown) dispose(entry) }
  if (signal.aborted) abandon()
  else signal.addEventListener('abort', abandon, { once: true })
}

/**
 * Claim the retained document for one reading view.
 * @param pages - the pages the view renders; only the array the load returned claims its document.
 * @returns the lease, or undefined when no open document matches these pages.
 */
export function claimPdfDocument(pages: readonly PdfContentPage[] | undefined): PdfDocumentLease | undefined {
  const entry = retained
  if (pages === undefined || entry === undefined || entry.pages !== pages || entry.disposed) return undefined
  entry.claims += 1
  entry.shown = true
  let released = false
  return {
    document: entry.document,
    release(): void {
      if (released) return
      released = true
      entry.claims -= 1
      // Deferred so a remount that re-claims in the same commit keeps the document: React runs an
      // effect's cleanup and its setup again back to back, and the claim must survive that pair. Only a
      // document a newer load superseded is destroyed here; the one still retained awaits its view.
      queueMicrotask(() => { if (entry.claims <= 0 && retained !== entry) dispose(entry) })
    },
  }
}

/** Destroy one retained document once, reporting a teardown failure rather than throwing it. */
function dispose(entry: RetainedDocument): void {
  if (entry.disposed) return
  entry.disposed = true
  if (retained === entry) retained = undefined
  void entry.document.destroy().catch((cause: unknown) => {
    console.error('better-quotes: releasing the PDF document failed', cause)
  })
}