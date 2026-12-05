/**
 * Reader state shared by the PDF toolbar and the PDF pages.
 *
 * The toolbar sits outside the measured reading body — its labels and page numbers are chrome, and the
 * body's text is the projection a fragment anchor is captured over — so the two surfaces cannot be one
 * component. This hook owns what they share: the open document's lifetime, the zoom and text-layer
 * controls, the page the reader is on, and the visibility observer that decides which pages rasterize.
 *
 * The document is claimed for as long as these pages are shown and released when they stop being shown,
 * which destroys its Worker. A browser without IntersectionObserver reads the extracted text as pages
 * instead of rasterizing: the projection is the same either way, and the reader still gets the document.
 * @module src/client/pdf/use-pdf-reader
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { PdfContentPage } from './pdf-content.ts'
import { claimPdfDocument, type PdfDocumentLease } from './pdf-live-document.ts'
import { PDF_PAGE_SCALE, type PdfDocument, type PdfPageSize } from './pdf-runtime.ts'

/** Zoom steps relative to fit-width; the middle step is the width the reading column gives a page. */
export const PDF_ZOOM_STEPS: readonly number[] = [0.5, 0.75, 1, 1.25, 1.5, 2]

/** Page geometry assumed before a page's own size is known: US Letter at the display scale. */
export const DEFAULT_PAGE = { width: 612 * PDF_PAGE_SCALE, height: 792 * PDF_PAGE_SCALE }

/** Index of the fit-width step. */
const FIT_STEP = PDF_ZOOM_STEPS.indexOf(1)

/** How far beyond the viewport a page stays active: enough to rasterize before it scrolls into view. */
const ACTIVE_MARGIN = '120% 0px 120% 0px'

/** Most renders in flight at once; a render holds a canvas and encodes a PNG on the main thread. */
const RASTER_CONCURRENCY = 2

/** What the toolbar and the pages share about one PDF being read. */
export interface PdfReader {
  /** `live` rasterizes real pages; `static` shows the extracted content without a rasterizer. */
  readonly mode: 'live' | 'static'
  readonly document: PdfDocument | undefined
  readonly pageCount: number
  /** 1-based page at the top of the viewport. */
  readonly currentPage: number
  readonly zoomIndex: number
  readonly zoom: number
  readonly textLayer: boolean
  /** Width the reading column gives one page at fit-width, in CSS pixels. */
  readonly fitWidth: number
  /** Rasterization quality factor over the display scale, from the display's pixel density. */
  readonly quality: number
  readonly renderScale: number
  /**
   * Size of the open document's pages at the display scale, taken from the first page rasterized; undefined
   * until one is. The reader holds it rather than the page cards, so cards that mount again take the real
   * size on their first paint instead of the assumed page.
   */
  readonly pageSize: PdfPageSize | undefined
  /** Whether a fragment selection is held; text-layer swaps wait for it to clear. */
  readonly selectionActive: boolean
  setZoomIndex(index: number): void
  setTextLayer(on: boolean): void
  goToPage(pageNumber: number): void
  /**
   * Record a rasterized page's size; the first one stands for every page until the document changes.
   * @param size - page width and height in CSS pixels at the display scale.
   */
  reportPageSize(size: PdfPageSize): void
  /**
   * Register one page card for visibility tracking.
   * @param element - the card element.
   * @param pageNumber - 1-based page position.
   * @param onActive - receives whether the card is within the active margin.
   * @returns unregister; the card stops being tracked.
   */
  observePage(element: HTMLElement, pageNumber: number, onActive: (active: boolean) => void): () => void
}

/** One registered page card. */
interface Registration {
  readonly element: HTMLElement
  readonly onActive: (active: boolean) => void
}

/**
 * Width one page takes in the reading column, in CSS pixels: the column width the reader measured for a
 * page, times the zoom step.
 * @param reader - reader state of the open document.
 * @returns the width every page takes, or undefined when nothing measured the column yet (no pages, or
 * pages that are not rasterized), where a page falls back to its own size.
 */
export function pageDisplayWidth(reader: Pick<PdfReader, 'fitWidth' | 'zoom'>): number | undefined {
  return reader.fitWidth > 0 ? reader.fitWidth * reader.zoom : undefined
}

/**
 * Hold the reader state for one PDF.
 * @param options - the pages being shown, the scrolling body, and whether a selection is held.
 * @returns the reader, or undefined when the content is not a PDF.
 */
export function usePdfReader(options: {
  readonly pages: readonly PdfContentPage[] | undefined
  readonly bodyRef: RefObject<HTMLDivElement | null>
  readonly selectionActive: boolean
}): PdfReader | undefined {
  const { pages, bodyRef, selectionActive } = options
  const [lease, setLease] = useState<PdfDocumentLease | undefined>(undefined)
  const [zoomIndex, setZoomIndex] = useState(FIT_STEP)
  const [textLayer, setTextLayer] = useState(true)
  const [currentPage, setCurrentPage] = useState(1)
  const [fitWidth, setFitWidth] = useState(0)
  const [pageSize, setPageSize] = useState<PdfPageSize | undefined>(undefined)
  const registrations = useRef(new Map<number, Registration>())
  const observer = useRef<IntersectionObserver | null>(null)
  const near = useRef(new Set<number>())
  const frame = useRef(0)

  // Rasterize at the size the page is actually displayed, times the display's pixel density, so book
  // text stays sharp at fit-width and at zoom instead of being upscaled from a fixed small raster.
  // Quantized to half steps so a continuous window resize does not re-rasterize every frame, and capped
  // so one page's canvas stays bounded.
  const zoom = PDF_ZOOM_STEPS[zoomIndex] ?? 1
  const density = typeof window === 'undefined' ? 1 : Math.min(3, Math.max(1, window.devicePixelRatio || 1))
  const fitScale = fitWidth > 0 ? fitWidth / DEFAULT_PAGE.width : 1
  const quality = Math.min(3, Math.max(1, Math.round(fitScale * zoom * density * 2) / 2))

  // Claim after the commit, before paint: the first painted frame already rasterizes. The cleanup
  // releases the claim, and a remount that re-claims in the same commit keeps the document alive.
  useLayoutEffect(() => {
    if (pages === undefined) return
    const claimed = claimPdfDocument(pages)
    setLease(claimed)
    return () => {
      claimed?.release()
      setLease(undefined)
    }
  }, [pages])

  const document = lease?.document
  const supported = typeof IntersectionObserver !== 'undefined'
  const mode: 'live' | 'static' = document !== undefined && supported ? 'live' : 'static'

  useLayoutEffect(() => {
    setCurrentPage(1)
    setZoomIndex(FIT_STEP)
    setPageSize(undefined)
    near.current.clear()
  }, [pages])

  // The column width a page fits: the body's content box, measured rather than assumed from padding.
  useLayoutEffect(() => {
    const body = bodyRef.current
    if (body === null || mode !== 'live') return
    const measure = (): void => {
      const style = getComputedStyle(body)
      const padding = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
      setFitWidth(Math.max(160, body.clientWidth - (Number.isFinite(padding) ? padding : 0)))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const resize = new ResizeObserver(measure)
    resize.observe(body)
    return () => { resize.disconnect() }
  }, [bodyRef, mode])

  /** Recompute the page at the top of the viewport from the cards near it. */
  const track = useCallback((): void => {
    const body = bodyRef.current
    if (body === null || near.current.size === 0) return
    const top = body.getBoundingClientRect().top
    let current: number | undefined
    let bestTop = -Infinity
    let first: number | undefined
    for (const pageNumber of near.current) {
      const element = registrations.current.get(pageNumber)?.element
      if (element === undefined) continue
      const rect = element.getBoundingClientRect()
      if (rect.bottom <= top || rect.top >= top + body.clientHeight) continue
      if (first === undefined || pageNumber < first) first = pageNumber
      if (rect.top <= top + 40 && rect.top > bestTop) {
        bestTop = rect.top
        current = pageNumber
      }
    }
    const next = current ?? first
    if (next !== undefined) setCurrentPage(previous => (previous === next ? previous : next))
  }, [bodyRef])

  /**
   * Activate the cards around the viewport from their measured boxes.
   *
   * An IntersectionObserver only reports on the frames it observes: a root laid out after the observer
   * was created (a panel shown again, a split that re-lays the column) can leave every card unobserved
   * until the next scroll, and a hidden panel's zero-size root never delivers one. The boxes decide
   * here, so a reader who reopens the view or jumps a page always finds the new pages rendered.
   */
  const refreshActive = useCallback((): void => {
    const body = bodyRef.current
    if (body === null || body.clientHeight === 0) return
    const bodyBox = body.getBoundingClientRect()
    const margin = bodyBox.height * 1.2
    for (const [pageNumber, registration] of registrations.current) {
      const rect = registration.element.getBoundingClientRect()
      const active = rect.bottom > bodyBox.top - margin && rect.top < bodyBox.bottom + margin
      const held = near.current.has(pageNumber)
      if (active === held) continue
      if (active) near.current.add(pageNumber)
      else near.current.delete(pageNumber)
      registration.onActive(active)
    }
    track()
  }, [bodyRef, track])

  useLayoutEffect(() => {
    const body = bodyRef.current
    if (body === null || mode !== 'live') return
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!(entry.target instanceof HTMLElement)) continue
        const pageNumber = Number(entry.target.dataset.bqPdfPage)
        if (!Number.isFinite(pageNumber)) continue
        const registration = registrations.current.get(pageNumber)
        if (entry.isIntersecting) near.current.add(pageNumber)
        else near.current.delete(pageNumber)
        registration?.onActive(entry.isIntersecting)
      }
      track()
    }, { root: body, rootMargin: ACTIVE_MARGIN })
    observer.current = io
    for (const { element } of registrations.current.values()) io.observe(element)
    const refresh = (): void => {
      if (frame.current !== 0) return
      frame.current = requestAnimationFrame(() => {
        frame.current = 0
        refreshActive()
      })
    }
    body.addEventListener('scroll', refresh, { passive: true })
    window.addEventListener('resize', refresh)
    globalThis.document.addEventListener('visibilitychange', refresh)
    // A root laid out after the observer was created never reports on its own; the boxes answer now.
    refresh()
    return () => {
      body.removeEventListener('scroll', refresh)
      window.removeEventListener('resize', refresh)
      globalThis.document.removeEventListener('visibilitychange', refresh)
      if (frame.current !== 0) cancelAnimationFrame(frame.current)
      frame.current = 0
      io.disconnect()
      observer.current = null
    }
  }, [bodyRef, mode, track, refreshActive])

  const observePage = useCallback((element: HTMLElement, pageNumber: number, onActive: (active: boolean) => void): () => void => {
    registrations.current.set(pageNumber, { element, onActive })
    observer.current?.observe(element)
    return () => {
      registrations.current.delete(pageNumber)
      near.current.delete(pageNumber)
      observer.current?.unobserve(element)
    }
  }, [])

  const goToPage = useCallback((pageNumber: number): void => {
    const body = bodyRef.current
    const element = registrations.current.get(pageNumber)?.element
    if (body === null || element === undefined) return
    body.scrollTop += element.getBoundingClientRect().top - body.getBoundingClientRect().top - 12
    setCurrentPage(pageNumber)
  }, [bodyRef])

  const reportPageSize = useCallback((size: PdfPageSize): void => {
    setPageSize(previous => previous ?? size)
  }, [])

  if (pages === undefined) return undefined
  return {
    mode,
    document,
    pageCount: pages.length,
    currentPage,
    zoomIndex,
    zoom,
    textLayer,
    fitWidth,
    quality,
    renderScale: PDF_PAGE_SCALE * quality,
    pageSize,
    selectionActive,
    setZoomIndex: (index) => { setZoomIndex(Math.min(PDF_ZOOM_STEPS.length - 1, Math.max(0, index))) },
    setTextLayer,
    goToPage,
    reportPageSize,
    observePage,
  }
}