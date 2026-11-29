/**
 * PDF pages as a reading surface: real rasterized pages on a warm desk, each a paper card showing the
 * page's own printed folio in its pixels, and a selectable text layer laid over the glyphs.
 *
 * Two facts shape the DOM. The body's `textContent` is the projection a fragment anchor is captured over,
 * so every page contributes exactly its extracted text and nothing else: status icons are
 * attribute-labelled, never text nodes, and pages join with one `\n` text node. A translation layer
 * replaces the page's words in place: source slices and translations stay in source order, and each translation
 * is drawn inside the page card at the paragraph's own box. A patch repaints the ground the page painted in that
 * box, so a card reads its own raster — where it has one — before drawing the layer, and a paragraph standing
 * on a ground that is not one flat color keeps its words. And a 733-page book cannot rasterize at once, so
 * a page renders its image only while it is near the viewport, through a bounded queue that dispatches the
 * reader's page first.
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
import { pageBlocksResult, type PageBlocksResult, type PageUnitRange, type UnitBlock } from './page-blocks.ts'
import { readPageItems } from './pdf-page-items.ts'
import { InPlaceLayer, type InPlaceUnit } from '../reading/InPlaceLayer.tsx'
import { classifyLineBackground, type PixelSampler } from '../reading/inplace-background.ts'

/** Renders in flight at once; each holds a canvas and encodes a PNG on the main thread. */
const RASTER_CONCURRENCY = 2

/** Copy the page cards label themselves with; attributes only, never text in the projection. */
export type PdfPageLabelKey = 'reading.pdfPage' | 'reading.pdfPageFailed' | 'translation.pendingMark' | 'translation.failedMark' | 'translation.blockedMark' | 'translation.complexMark'

/** The translation layer over one page: its units and the character ranges they cover. */
export interface InPlaceSource {
  /** Units of one page, in document order, with their standing. */
  unitsOf(pageNumber: number): readonly InPlaceUnit[]
  /** Character ranges of those units within the page's extracted text. */
  rangesOf(pageNumber: number): readonly PageUnitRange[]
}

/** Props of one document's PDF pages. */
export interface PdfPagesProps {
  /** Pages in document order, as extraction produced them. */
  readonly pages: readonly PdfContentPage[]
  /** Reader state shared with the toolbar; absent, the pages render as extracted text. */
  readonly reader?: PdfReader | undefined
  /** The translation drawn over these pages; absent, the pages show the document alone. */
  readonly inplace?: InPlaceSource | undefined
  /** Dictionary of this domain, for the cards' attribute labels. */
  readonly t: Translate<PdfPageLabelKey | 'translation.pendingMark' | 'translation.failedMark' | 'translation.blockedMark'>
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
export function PdfPages({ pages, reader, inplace, t }: PdfPagesProps): ReactNode {
  const live = reader?.mode === 'live'
  const pdfDocument = live ? reader?.document : undefined
  const renderScale = reader?.renderScale ?? PDF_PAGE_SCALE
  const quality = reader?.quality ?? 1
  const queue = useMemo(
    () => (pdfDocument === undefined ? undefined : new PdfRasterQueue(pdfDocument, renderScale, RASTER_CONCURRENCY)),
    [pdfDocument, renderScale],
  )
  const [images, setImages] = useState<ReadonlyMap<number, RenderedPdfPage>>(new Map())
  // The page size is the reader's, not these cards': a card that mounts again, after the translation
  // layer, is laid out at the document's real size from its first paint.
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
              inplace={inplace}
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
  readonly inplace: InPlaceSource | undefined
  readonly t: PdfPagesProps['t']
}

/**
 * The translation of one page, as the card draws it: the page's text with covered paragraphs removed, and
 * the layer over the words it replaces.
 *
 * A patch repaints the ground the page painted in its line box, so the card reads that ground from its own
 * raster before it draws anything: an image whose pixels are still being classified leaves the page's words
 * and pixels alone, because a patch painted before the ground is known is how a figure's fill or a table's
 * rule disappears under the paper. Pending, failed, or unreadable rasters leave the original text whole.
 * @param props - the page, the open document, the page's raster and its scale, the translation source, the
 * page's text style and copy.
 * @returns the page's text block and the in-place layer; while a raster waits to be read, the text stays
 * whole and nothing is covered.
 */
function CardInPlace({ page, pdfDocument, raster, rasterStatus, quality, source, text, textStyle, t }: {
  readonly page: PdfContentPage
  readonly pdfDocument: PdfDocument | undefined
  /** The page's own image as a data URL, once this card has rasterized one. */
  readonly raster: string | undefined
  /** Whether the page image succeeded; pending and failed pages keep their original text. */
  readonly rasterStatus: 'idle' | 'pending' | 'ready' | 'failed'
  /** Raster pixels per page-space unit, the factor the page image was rendered at. */
  readonly quality: number
  readonly source: InPlaceSource
  readonly text: string
  readonly textStyle: CSSProperties
  readonly t: PdfPagesProps['t']
}): ReactNode {
  // A page's geometry is derived from its runs and its units' current ranges, so the effect keys on the
  // ranges' content: the source hands back a fresh array on every render, and keying on that array would
  // derive again on each render, while keying on the source would miss a range change under one identity.
  const ranges = source.rangesOf(page.pageNumber)
  const rangesKey = ranges
    .map(range => `${range.id}:${String(range.start)}:${String(range.end)}`)
    .join('|')
  const textKey = `${page.kind}:${text}`
  // Geometry is shown only while it belongs to the current document, page, text and ranges. An effect that clears
  // old state after paint would let a new translation use the previous plan's boxes for one frame.
  const [geometry, setGeometry] = useState<{
    readonly pdfDocument: PdfDocument | undefined
    readonly page: PdfContentPage
    readonly pageNumber: number
    readonly textKey: string
    readonly rangesKey: string
    readonly result: PageBlocksResult
  } | undefined>(undefined)
  const result = geometry !== undefined
    && geometry.pdfDocument === pdfDocument
    && geometry.page === page
    && geometry.pageNumber === page.pageNumber
    && geometry.textKey === textKey
    && geometry.rangesKey === rangesKey
    ? geometry.result
    : undefined
  // Ground colors belong to one geometry and one raster. A new range set or image invalidates them in the
  // same render, before a patch can paint with the previous page's answer.
  const [groundReading, setGroundReading] = useState<{
    readonly result: PageBlocksResult
    readonly raster: string | undefined
    readonly quality: number
    readonly blocks: ReadonlyMap<string, UnitBlock>
    readonly unplaceable: ReadonlySet<string>
  } | undefined>(undefined)
  const grounded = groundReading !== undefined
    && groundReading.result === result
    && groundReading.raster === raster
    && groundReading.quality === quality
    ? groundReading.blocks
    : undefined
  const maskRequest = useRef<{
    readonly pdfDocument: PdfDocument
    readonly pageNumber: number
    readonly quality: number
    readonly promise: Promise<string>
  } | undefined>(undefined)
  const unplaceable = grounded === undefined
    ? undefined
    : new Set([...(result?.unplaceable ?? []), ...(groundReading?.unplaceable ?? [])])
  useEffect(() => {
    // The page's runs are read once per page and document (see `readPageItems`); its blocks are not, because
    // they depend on the ranges this render is showing. A translation revision re-renders every card, and
    // re-deriving one page's blocks per revision is cheap next to re-extracting the book.
    if (pdfDocument === undefined) return
    if (pdfDocument.pageTextLayer === undefined) {
      setGeometry({
        pdfDocument,
        page,
        pageNumber: page.pageNumber,
        textKey,
        rangesKey,
        result: { blocks: new Map<string, UnitBlock>(), layout: 'unaligned' },
      })
      return
    }
    let cancelled = false
    void readPageItems(pdfDocument, page)
      .then(read => (read === undefined
        ? { blocks: new Map<string, UnitBlock>(), layout: 'unaligned' as const }
        : pageBlocksResult({ ...read, units: ranges })))
      .catch(() => ({ blocks: new Map<string, UnitBlock>(), layout: 'unaligned' as const }))
      .then((read) => {
        if (!cancelled) setGeometry({ pdfDocument, page, pageNumber: page.pageNumber, textKey, rangesKey, result: read })
      })
    return () => { cancelled = true }
  }, [pdfDocument, page, textKey, rangesKey])
  useEffect(() => {
    if (result === undefined) {
      setGroundReading(undefined)
      return
    }
    // A page with no block to draw covers nothing, and its mark stands without a ground to read.
    if (result.blocks.size === 0) {
      maskRequest.current = undefined
      setGroundReading({ result, raster, quality, blocks: result.blocks, unplaceable: new Set() })
      return
    }
    // Pending and failed rasters are not paper: they are unknown. The original text stays whole until a
    // real image has decoded and every line's ground has been classified. Release the cached mask with the
    // raster so scrolling a long book does not retain one PNG for every page it has visited.
    if (rasterStatus !== 'ready' || raster === undefined) {
      maskRequest.current = undefined
      setGroundReading(undefined)
      return
    }
    let cancelled = false
    setGroundReading(undefined)
    let mask: Promise<string | undefined> = Promise.resolve(undefined)
    if (pdfDocument?.renderTextMask !== undefined) {
      const held = maskRequest.current
      if (held?.pdfDocument === pdfDocument
        && held.pageNumber === page.pageNumber
        && held.quality === quality) {
        mask = held.promise
      } else {
        const promise = pdfDocument.renderTextMask(page.pageNumber, PDF_PAGE_SCALE * quality)
        maskRequest.current = { pdfDocument, pageNumber: page.pageNumber, quality, promise }
        mask = promise
      }
    }
    void mask.then(textMask => groundBlocks(result.blocks, raster, textMask, quality)).then((ground) => {
      if (!cancelled) setGroundReading({ result, raster, quality, ...ground })
    }, () => {
      if (!cancelled) setGroundReading({ result, raster, quality, blocks: new Map(), unplaceable: new Set() })
    })
    return () => { cancelled = true }
  }, [pdfDocument, page, result, raster, rasterStatus, quality])
  const units = source.unitsOf(page.pageNumber)
  // The layer carries source slices and translations in source order. Only a placed unit omits its original
  // words; margins, narrow lines and paragraphs whose ground the raster refuses stay quotable.
  return (
    <div className="bq-pdf-text" data-bq-pdf-text="plain" style={textStyle}>
      {grounded === undefined
        ? <pre className="bq-pdf-text-plain">{text}</pre>
        : result !== undefined && (
          <InPlaceLayer
            units={units}
            blocks={grounded}
            unplaceable={unplaceable}
            complex={result.layout === 'complex'}
            scale={1}
            t={t}
            sourceText={text}
            ranges={ranges}
            sourceLines={result?.sourceLines}
          />
        )}
    </div>
  )
}

/**
 * The blocks a page may cover, with the ground each line paints.
 *
 * A paragraph is covered as a whole or not at all: one line whose ground the raster does not show as one
 * flat opaque color keeps the whole paragraph's original words, because a patch over that line would erase
 * a rule or a fill the page painted there.
 * @param blocks - the page's blocks, in page space.
 * @param raster - the page's own image, as a data URL.
 * @param textMask - PDF.js's text-only image in the same raster coordinates, when available.
 * @param quality - raster pixels per page-space unit.
 * @returns the blocks that keep a measured ground, each colored line carrying that color's CSS value, and
 * the units whose known ground is unsafe to repaint.
 */
async function groundBlocks(
  blocks: ReadonlyMap<string, UnitBlock>,
  raster: string,
  textMask: string | undefined,
  quality: number,
): Promise<{ readonly blocks: ReadonlyMap<string, UnitBlock>; readonly unplaceable: ReadonlySet<string> }> {
  const [sample, maskSample] = await Promise.all([
    rasterPixels(raster),
    textMask === undefined ? undefined : rasterPixels(textMask),
  ])
  // A raster nobody can read is no evidence of the ground: every paragraph keeps its original words.
  if (sample === undefined || (textMask !== undefined && maskSample === undefined)) return { blocks: new Map(), unplaceable: new Set() }
  const grounded = new Map<string, UnitBlock>()
  const unplaceable = new Set<string>()
  for (const [id, block] of blocks) {
    const grounds = block.lines.map(line => classifyLineBackground(line, quality, sample, maskSample))
    if (grounds.some(ground => ground.kind === 'refuse')) {
      unplaceable.add(id)
      continue
    }
    grounded.set(id, {
      rect: block.rect,
      lines: block.lines.map((line, index) => {
        const ground = grounds[index]
        return ground?.kind === 'color'
          ? { ...line, background: ground.css, ...(ground.ink === undefined ? {} : { color: ground.ink }) }
          : line
      }),
    })
  }
  return { blocks: grounded, unplaceable }
}

/**
 * The page raster as a pixel reader.
 *
 * The raster is a PNG data URL, so it is decoded through an `Image` and drawn into an offscreen canvas once,
 * and the classification then reads a probe's few pixels back with `getImageData`. Both steps are document
 * work, which is why they stay here rather than in the pure classification. A raster that this page cannot
 * decode gives no ground, so the caller keeps every paragraph's original words.
 * @param raster - the page image as a data URL.
 * @returns the sampler over the raster's pixels, or undefined when this page cannot read them at all.
 */
async function rasterPixels(raster: string): Promise<PixelSampler | undefined> {
  // A page that cannot name a 2D context cannot have an image read back at all: jsdom is one, and so is a
  // browser with canvas support switched off. An unreadable image gives no ground, so the caller keeps
  // every paragraph's original words.
  if (typeof document === 'undefined' || typeof CanvasRenderingContext2D === 'undefined') return undefined
  const canvas = document.createElement('canvas')
  let context: CanvasRenderingContext2D | null
  try {
    context = canvas.getContext('2d', { willReadFrequently: true })
  } catch {
    return undefined
  }
  if (context === null) return undefined
  const image = new Image()
  const decoded = await new Promise<boolean>((resolve) => {
    image.onload = () => { resolve(true) }
    image.onerror = () => { resolve(false) }
    image.src = raster
  })
  if (!decoded) return undefined
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  try {
    context.drawImage(image, 0, 0)
  } catch {
    return undefined
  }
  return (x, y, width, height) => {
    if (width <= 0 || height <= 0) return undefined
    if (x < 0 || y < 0 || x + width > canvas.width || y + height > canvas.height) return undefined
    try {
      return context.getImageData(x, y, width, height).data
    } catch {
      return undefined
    }
  }
}

/** One page: its paper card, rasterized image, and selectable text. */
const PdfPageCard = memo(function PdfPageCard(props: PdfPageCardProps): ReactNode {
  const { page, live, pdfDocument, queue, image, estimate, pageWidth, quality, textLayer, paused, currentRef, observePage, onImage, inplace, t } = props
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
        {text !== '' && !(live && inplace !== undefined) && (
          <div className="bq-pdf-text" data-bq-pdf-text={isUpgraded ? 'layer' : 'plain'} style={textStyle}>
            {isUpgraded
              ? <div className="bq-pdf-text-host" ref={hostRef} />
              : <pre className="bq-pdf-text-plain">{text}</pre>}
          </div>
        )}
        {live && inplace !== undefined && (
          <CardInPlace
            page={page}
            pdfDocument={pdfDocument}
            raster={image?.image}
            rasterStatus={raster}
            quality={quality}
            source={inplace}
            text={text}
            textStyle={textStyle}
            t={t}
          />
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