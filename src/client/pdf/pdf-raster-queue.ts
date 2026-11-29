/**
 * Rasterization queue for the reading view's lazy pages.
 *
 * A 733-page book must not rasterize every page at once, and the pages the reader is looking at must not
 * wait behind pages far below the fold. The queue runs a bounded number of renders at a time and always
 * dispatches the pending page closest to the reader first; ties break by page number so the order never
 * depends on insertion or scheduling chance. A page that scrolls away cancels its pending render, and a
 * render already in flight finishes but delivers nothing.
 * @module src/client/pdf/pdf-raster-queue
 */
import type { PdfDocument, RenderedPdfPage } from './pdf-runtime.ts'

/** One scheduled page render. */
interface QueueEntry {
  priority: number
  done: (image: RenderedPdfPage | undefined) => void
  cancelled: boolean
  running: boolean
}

/** Renders one document's pages at a fixed scale, a few at a time, nearest page first. */
export class PdfRasterQueue {
  readonly #document: PdfDocument
  readonly #scale: number
  readonly #limit: number
  readonly #entries = new Map<number, QueueEntry>()
  #disposed = false
  #scheduled = false

  /**
   * @param document - the open document the pages are rendered from.
   * @param scale - viewport scale every page is rasterized at.
   * @param limit - largest number of renders in flight at once.
   */
  constructor(document: PdfDocument, scale: number, limit: number) {
    this.#document = document
    this.#scale = scale
    this.#limit = limit
  }

  /**
   * Schedule one page's render.
   *
   * A page already scheduled keeps its place and takes the new callback, so a re-activated page does not
   * queue a second render of itself.
   * @param pageNumber - 1-based page position.
   * @param priority - distance from the page the reader is on; lower dispatches first.
   * @param done - receives the image, or undefined when the render was cancelled or failed.
   */
  request(pageNumber: number, priority: number, done: (image: RenderedPdfPage | undefined) => void): void {
    if (this.#disposed) return
    const existing = this.#entries.get(pageNumber)
    if (existing !== undefined) {
      existing.priority = priority
      existing.done = done
      existing.cancelled = false
      return
    }
    this.#entries.set(pageNumber, { priority, done, cancelled: false, running: false })
    this.#schedule()
  }

  /**
   * Drop one page's claim on the queue.
   * @param pageNumber - 1-based page position.
   */
  cancel(pageNumber: number): void {
    const entry = this.#entries.get(pageNumber)
    if (entry === undefined) return
    if (entry.running) entry.cancelled = true
    else this.#entries.delete(pageNumber)
  }

  /** Stop scheduling; renders in flight finish and deliver nothing. */
  dispose(): void {
    this.#disposed = true
    this.#entries.clear()
  }

  /** Start as many pending renders as the concurrency limit allows, nearest page first. */
  #dispatch(): void {
    let running = 0
    for (const entry of this.#entries.values()) if (entry.running) running += 1
    while (running < this.#limit) {
      let next: number | undefined
      let best: QueueEntry | undefined
      for (const [pageNumber, entry] of this.#entries) {
        if (entry.running || entry.cancelled) continue
        const closer = entry.priority < (best?.priority ?? Infinity)
        const tie = entry.priority === best?.priority && next !== undefined && pageNumber < next
        if (best === undefined || closer || tie) {
          next = pageNumber
          best = entry
        }
      }
      if (next === undefined || best === undefined) return
      best.running = true
      running += 1
      const pageNumber = next
      const entry = best
      void this.#document.renderPage(pageNumber, this.#scale).then(
        (image) => { this.#settle(pageNumber, entry, image) },
        () => { this.#settle(pageNumber, entry, undefined) },
      )
    }
  }

  /** Deliver one finished render unless it was cancelled, then dispatch the next. */
  #settle(pageNumber: number, entry: QueueEntry, image: RenderedPdfPage | undefined): void {
    if (this.#entries.get(pageNumber) === entry) this.#entries.delete(pageNumber)
    if (!this.#disposed && !entry.cancelled) entry.done(image)
    this.#schedule()
  }

  /**
   * Dispatch on a microtask, not per request: a batch of pages activating together must all be pending
   * before the nearest is chosen, or the first request would grab a slot ahead of a nearer page.
   */
  #schedule(): void {
    if (this.#scheduled || this.#disposed) return
    this.#scheduled = true
    queueMicrotask(() => {
      this.#scheduled = false
      if (!this.#disposed) this.#dispatch()
    })
  }
}