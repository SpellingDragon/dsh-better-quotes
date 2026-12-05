/**
 * PDF pages as a reading surface: real rasterized pages on a warm desk, each a paper card showing the
 * page's own printed folio in its pixels, and a selectable text layer laid over the glyphs.
 *
 * Two facts shape the DOM. The body's `textContent` is the projection a fragment anchor is captured over,
 * so every page contributes exactly its extracted text and nothing else: status icons are
 * attribute-labelled, never text nodes, and pages join with one `\n` text node. And a 733-page book cannot
 * rasterize at once, so a page renders its image only while it is near the viewport, through a bounded
 * queue that dispatches the reader's page first.
 *
 * The text projection is complete from the first paint, before any image exists: each page carries its
 * extracted text as a plain block, and a page near the viewport upgrades that block to PDF.js's positioned
 * text layer. The upgrade is accepted only when it reproduces the extracted text character for character
 * (see `pdf-text-layer`), and it waits while a fragment selection is held, so neither anchoring nor a live
 * selection depends on which pages have been rasterized. Without an open document — or without
 * IntersectionObserver — the same cards show the extracted text as readable pages instead.
 * @module src/client/pdf/PdfPages
 */
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import type { Translate } from '@deepseek-ai/dsh-client-ui-slots'
import type { PdfContentPage } from './pdf-content.ts'
import { alignPdfTextLayer, cleanupPdfTextLayers, renderPdfTextLayer } from './pdf-text-layer.ts'
import { PdfRasterQueue } from './pdf-raster-queue.ts'
import { PDF_PAGE_SCALE, type PdfDocument, type RenderedPdfPage } from './pdf-runtime.ts'
import { DEFAULT_PAGE, pageDisplayWidth, type PdfReader } from './use-pdf-reader.ts'

/** Renders in flight at once; each holds a canvas and encodes a PNG on the main thread. */
const RASTER_CONCURRENCY = 2

/** Copy the page cards label themselves with; attributes only, never text in the projection. */
export type PdfPageLabelKey = 'reading.pdfPage' | 'reading.pdfPageFailed'

/** Props of one document's PDF pages. */
export interface PdfPagesProps {
  /** Pages in document order, as extraction produced them. */
  readonly pages: readonly PdfContentPage[]
  /** Reader state shared with the toolbar; absent, the pages render as extracted text. */
  readonly reader?: PdfReader | undefined
  /** Dictionary of this domain, for the cards' attribute labels. */
  readonly t: Translate<PdfPageLabelKey>
}

/** One page's base geometry in CSS pixels at the display scale. */
interface PageSize {
  readonly width: number
  readonly height: number
}

/**
 * Render one PDF's pages.
 * @param props - pages in document order, the reader state, and copy.
 * @returns the page cards; their joined text is the document's reading projection.
 */
export function PdfPages({ pages, reader, t }: PdfPagesProps): ReactNode {
  const live = reader?.mode === 'live'
  const pdfDocument = live ? reader?.document : undefined
  const renderScale = reader?.renderScale ?? PDF_PAGE_SCALE
  const quality = reader?.quality ?? 1
  const queue = useMemo(
    () => (pdfDocument === undefined ? undefined : new PdfRasterQueue(pdfDocument, renderScale, RASTER_CONCURRENCY)),
    [pdfDocument, renderScale],
  )
  const [images, setImages] = useState<ReadonlyMap<number, RenderedPdfPage>>(new Map())
  // The page size is the reader's, not these cards': a card that mounts again is laid out at the
  // document's real size from its first paint.
  const estimate = reader?.pageSize ?? DEFAULT_PAGE
  const currentRef = useRef(1)
  currentRef.current = reader?.currentPage ?? 1

  useEffect(() => () => { queue?.dispose() }, [queue])
  useEffect(() => () => { cleanupPdfTextLayers() }, [])
  // A new document, or a new raster scale (zoom / column width), invalidates the held page images so
  // they are drawn again at the size they will actually be shown.
  useLayoutEffect(() => {
    setImages(new Map())
  }, [pages, renderScale])

  const reportPageSize = reader?.reportPageSize
  const onImage = useCallback((pageNumber: number, image: RenderedPdfPage | undefined): void => {
    setImages((previous) => {
      const next = new Map(previous)
      if (image === undefined) next.delete(pageNumber)
      else next.set(pageNumber, image)
      return next
    })
    if (image !== undefined) {
      reportPageSize?.({ width: image.width / quality, height: image.height / quality })
    }
  }, [quality, reportPageSize])

  const observePage = reader?.observePage
  // Every page of a rasterized document is shown at the width the reading column gives it.
  const pageWidth = live && reader !== undefined ? pageDisplayWidth(reader) : undefined
  const textLayer = reader?.textLayer ?? false
  const paused = reader?.selectionActive ?? false

  return (
    <div className="bq-pdf-pages" data-bq-pdf-pages="" data-bq-pdf-mode={live ? 'live' : 'static'}>
      {pages.map((page, index) => (
        <Fragment key={page.pageNumber}>
          {index > 0 && '\n'}
          {(live || page.kind !== 'unrendered') && (
            <PdfPageCard
              page={page}
              live={live}
              pdfDocument={pdfDocument}
              queue={queue}
              image={images.get(page.pageNumber)}
              estimate={estimate}
              pageWidth={pageWidth}
              quality={quality}
              textLayer={textLayer}
              paused={paused}
              currentRef={currentRef}
              observePage={observePage}
              onImage={onImage}
              t={t}
            />
          )}
        </Fragment>
      ))}
    </div>
  )
}

/** Props of one page card; every value is primitive or stable so a scroll re-renders only what changed. */
interface PdfPageCardProps {
  readonly page: PdfContentPage
  readonly live: boolean
  readonly pdfDocument: PdfDocument | undefined
  readonly queue: PdfRasterQueue | undefined
  readonly image: RenderedPdfPage | undefined
  readonly estimate: PageSize
  /** Width the reading column gives a page; absent, the page is shown at its own size. */
  readonly pageWidth: number | undefined
  readonly quality: number
  readonly textLayer: boolean
  readonly paused: boolean
  readonly currentRef: { readonly current: number }
  readonly observePage: PdfReader['observePage'] | undefined
  readonly onImage: (pageNumber: number, image: RenderedPdfPage | undefined) => void
  readonly t: PdfPagesProps['t']
}

/** One page: its paper card, rasterized image, and selectable text. */
const PdfPageCard = memo(function PdfPageCard(props: PdfPageCardProps): ReactNode {
  const { page, live, pdfDocument, queue, image, estimate, pageWidth, quality, textLayer, paused, currentRef, observePage, onImage, t } = props
  const cardRef = useRef<HTMLDivElement | null>(null)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [active, setActive] = useState(false)
  const [raster, setRaster] = useState<'idle' | 'pending' | 'ready' | 'failed'>('idle')

  const text = page.kind === 'text' ? page.text : ''
  const layerIdentity = useMemo(() => ({
    pdfDocument,
    pageNumber: page.pageNumber,
    text,
  }), [pdfDocument, page.pageNumber, text])
  const staged = useRef<{
    readonly identity: typeof layerIdentity
    readonly nodes: readonly Node[]
    readonly cssText: string
    readonly rotation: string
  } | undefined>(undefined)
  const [upgraded, setUpgraded] = useState<typeof layerIdentity | undefined>(undefined)
  const isUpgraded = upgraded === layerIdentity

  const stored = page.kind === 'image' ? page.image : undefined
  const shown = image?.image ?? stored
  const base: PageSize = image === undefined ? estimate : { width: image.width / quality, height: image.height / quality }
  const displayWidth = pageWidth ?? base.width
  const displayScale = displayWidth / base.width
  const displayHeight = base.height * displayScale
  // The text is ink only when no page image carries the glyphs: a static card, or a live page whose
  // raster failed. Otherwise it is the transparent overlay the reader selects through.
  const ink = shown !== undefined || (live && raster !== 'failed') ? 'paper' : 'text'
  const settled = !live || page.kind === 'image' || raster === 'ready' || raster === 'failed'
  const isImagePage = page.kind === 'image'

  useLayoutEffect(() => {
    const element = cardRef.current
    if (element === null || !live || observePage === undefined) return
    return observePage(element, page.pageNumber, setActive)
  }, [live, observePage, page.pageNumber])

  // Rasterize while near the viewport; release the image when the page leaves it, so a long book holds
  // only the pages around the reader rather than every page it has ever shown.
  useEffect(() => {
    if (!live || queue === undefined || isImagePage) return
    if (!active) {
      if (image !== undefined) onImage(page.pageNumber, undefined)
      return
    }
    if (image !== undefined) return
    let cancelled = false
    setRaster('pending')
    queue.request(page.pageNumber, Math.abs(page.pageNumber - currentRef.current), (result) => {
      if (cancelled) return
      if (result === undefined) setRaster('failed')
      else {
        setRaster('ready')
        onImage(page.pageNumber, result)
      }
    })
    return () => {
      cancelled = true
      queue.cancel(page.pageNumber)
    }
  }, [live, queue, isImagePage, page.pageNumber, active, image, onImage, currentRef])

  // Lay the positioned text layer into a detached element and accept it only when it reproduces the
  // extraction. React swaps the plain block for an empty host, and the runs move into that host, so
  // React never reconciles nodes it does not own.
  useEffect(() => {
    if (pdfDocument === undefined || !live || !textLayer || !active || paused || !settled || isUpgraded || text === '') return
    let cancelled = false
    void (async () => {
      const layer = await pdfDocument.pageTextLayer?.(page.pageNumber)
      if (cancelled || layer === undefined) return
      const staging = document.createElement('div')
      staging.style.setProperty('--scale-factor', String(PDF_PAGE_SCALE))
      const rendered = await renderPdfTextLayer(staging, layer.textContent, layer.viewport)
      if (cancelled) {
        rendered.cancel()
        return
      }
      if (!alignPdfTextLayer(staging, layer.textContent.items, text)) {
        rendered.cancel()
        return
      }
      staged.current = {
        identity: layerIdentity,
        nodes: Array.from(staging.childNodes),
        cssText: staging.style.cssText,
        rotation: staging.getAttribute('data-main-rotation') ?? '0',
      }
      setUpgraded(layerIdentity)
    })().catch(() => {
      // A page whose overlay cannot be laid out keeps its extracted-text block; the projection is
      // unchanged and the page stays selectable.
    })
    return () => {
      cancelled = true
      if (staged.current?.identity === layerIdentity) staged.current = undefined
    }
  }, [pdfDocument, live, textLayer, active, paused, settled, isUpgraded, layerIdentity, text, page.pageNumber])

  // Move the accepted runs into the host React just rendered. An identity change renders the plain block,
  // removing the old host wholesale; staged runs are accepted only for the identity that produced them.
  useLayoutEffect(() => {
    const layer = staged.current
    if (layer !== undefined && layer.identity !== layerIdentity) {
      staged.current = undefined
      return
    }
    if (!isUpgraded || layer === undefined) return
    const host = hostRef.current
    if (host === null) return
    host.style.cssText = layer.cssText
    host.setAttribute('data-main-rotation', layer.rotation)
    host.replaceChildren(...layer.nodes)
    staged.current = undefined
  }, [isUpgraded, layerIdentity])

  // Drop the overlay when it is off or the page is far away, but never while a selection is held: the
  // swap would move the nodes that selection names. A different document, page or text is not that overlay.
  useLayoutEffect(() => {
    if (upgraded !== undefined && !isUpgraded) {
      setUpgraded(undefined)
      return
    }
    if (!isUpgraded || paused) return
    if (!live || !textLayer || !active) setUpgraded(undefined)
  }, [upgraded, isUpgraded, paused, live, textLayer, active])

  const surfaceStyle: CSSProperties & { '--scale-factor': string } = {
    width: base.width,
    height: base.height,
    transform: `scale(${String(displayScale)})`,
    '--scale-factor': String(PDF_PAGE_SCALE),
  }
  const textStyle: CSSProperties & { '--bq-pdf-base-width': string } = { '--bq-pdf-base-width': `${String(base.width)}px` }
  const cardStyle: CSSProperties | undefined = live
    ? (isImagePage ? { width: displayWidth } : { width: displayWidth, height: displayHeight })
    : undefined

  return (
    <div
      className="bq-pdf-card"
      data-bq-pdf-page={page.pageNumber}
      data-bq-pdf-ink={ink}
      data-bq-pdf-status={live && !isImagePage ? raster : 'ready'}
      ref={cardRef}
      role="group"
      aria-label={t('reading.pdfPage', { number: page.pageNumber })}
      style={cardStyle}
    >
      <div className="bq-pdf-surface" style={live ? (isImagePage ? { width: displayWidth } : surfaceStyle) : undefined}>
        {shown !== undefined && (
          <img
            className="bq-pdf-image"
            src={shown}
            alt=""
            width={live && !isImagePage ? base.width : undefined}
            height={live && !isImagePage ? base.height : undefined}
            style={live && isImagePage ? { width: displayWidth } : undefined}
          />
        )}
        {text !== '' && (
          <div className="bq-pdf-text" data-bq-pdf-text={isUpgraded ? 'layer' : 'plain'} style={textStyle}>
            {isUpgraded
              ? <div className="bq-pdf-text-host" ref={hostRef} />
              : <pre className="bq-pdf-text-plain">{text}</pre>}
          </div>
        )}
      </div>
      {live && raster === 'failed' && (
        <span className="bq-pdf-failed" title={t('reading.pdfPageFailed')} aria-label={t('reading.pdfPageFailed')}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 1.6 15 14H1L8 1.6Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
            <path d="M8 6v3.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            <circle cx="8" cy="11.6" r="0.7" fill="currentColor" />
          </svg>
        </span>
      )}
    </div>
  )
})