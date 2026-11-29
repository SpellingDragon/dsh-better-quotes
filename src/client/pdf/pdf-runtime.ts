/**
 * The PDF.js boundary: what extraction needs from a loaded document, and the browser runtime that
 * provides it.
 *
 * Two things keep this seam narrow. The page type exposes only text extraction and `cleanup`, so the
 * extraction module never sees a canvas, a worker, or a viewport; and the document owns rasterization,
 * because turning a page into an image needs the DOM canvas and the page's viewport, neither of which a
 * test environment provides. A test drives extraction with a fake document; production drives it with
 * `browserPdfRuntime`.
 *
 * PDF.js and its worker source are imported when a PDF is first opened rather than at module load: the
 * library is a large parser and the worker source is a megabyte of text, and both are only reachable
 * through this runtime.
 * @module src/client/pdf/pdf-runtime
 */
import type { PageViewport } from 'pdfjs-dist'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'
import { createPdfBinaryDataFactory } from './pdf-assets.ts'

/** Message the Worker posts once its module has evaluated, before PDF.js talks to it. */
const WORKER_READY = 'better-quotes-pdf-worker-ready'

/** Page geometry expressed in CSS pixels at the runtime's fixed display scale. */
export interface PdfPageSize {
  readonly width: number
  readonly height: number
}

/** One page image: a PNG data URL with the CSS-pixel dimensions it was rendered at. */
export interface RenderedPdfPage extends PdfPageSize {
  /** `data:image/png;base64,…` of the rasterized page. */
  readonly image: string
}

/**
 * One page's selectable overlay inputs: the complete text content PDF.js's `TextLayer` lays out, and the
 * viewport it lays out against.
 *
 * The text content is the whole `TextContent`, not the joined string extraction keeps: `TextLayer`
 * positions each run from its `transform`, `width`, and font style, none of which survive joining.
 */
export interface PdfPageTextLayer {
  readonly textContent: TextContent
  readonly viewport: PageViewport
}

/** The page operations text extraction needs. */
export interface PdfPage {
  /**
   * Read the page's text items.
   * @returns PDF.js's text content, whose `items` mix text runs with marked-content markers.
   */
  getTextContent(): Promise<{ readonly items: readonly unknown[] }>
  /** Release this page's cached resources; the page stays reachable through its document. */
  cleanup(): void
}

/** One loaded PDF document and the operations this plugin performs on it. */
export interface PdfDocument {
  /** Number of pages, 1-based when a page is requested. */
  readonly numPages: number
  /**
   * Read one page.
   * @param pageNumber - 1-based page position.
   * @returns the page, owned by the caller until `cleanup`.
   */
  getPage(pageNumber: number): Promise<PdfPage>
  /**
   * Rasterize one page as a PNG data URL.
   *
   * Takes the page number rather than the page because the canvas and the viewport belong to the
   * runtime; PDF.js serves the page from its own cache, so re-requesting it costs no parse.
   * @param pageNumber - 1-based page position.
   * @param scale - viewport scale; omitted, the fixed display scale {@link PDF_PAGE_SCALE}. The reading
   *   view asks for a higher scale so the image stays sharp on a high-density display.
   * @returns the page image, its text-only mask, and its CSS-pixel size at the scale it was rendered at.
   */
  renderPage(pageNumber: number, scale?: number): Promise<RenderedPdfPage>
  /**
   * Render only visible PDF text into a transparent PNG in the page raster's coordinates.
   *
   * Optional for extraction-only runtimes. The browser runtime uses the same viewport scale as the page
   * image and filters graphics while retaining text inside Form XObjects.
   * @param pageNumber - 1-based page position.
   * @param scale - viewport scale matching the page raster.
   * @returns a transparent PNG data URL, or rejects when a text mask cannot be produced.
   */
  renderTextMask?(pageNumber: number, scale?: number): Promise<string>
  /**
   * Read one page's selectable overlay inputs.
   *
   * Optional because extraction-only runtimes provide no text layer: the reading view keeps its
   * extracted-text projection when this is absent, and upgrades to positioned runs when it is present.
   * @param pageNumber - 1-based page position.
   * @returns the page's complete text content and its display viewport.
   */
  pageTextLayer?(pageNumber: number): Promise<PdfPageTextLayer>
  /** Destroy the document, its worker, and the Blob URL the worker was created from. */
  destroy(): Promise<void>
}

/** The library seam extraction and loading are written against. */
export interface PdfRuntime {
  /**
   * Open complete PDF bytes.
   * @param data - the whole file; the worker receives a copy, the caller keeps its own.
   * @param signal - load lifetime; an aborted load rejects without a document.
   * @returns the loaded document.
   * @throws {Error} when the worker cannot start or PDF.js refuses the bytes.
   */
  open(data: Uint8Array, signal: AbortSignal): Promise<PdfDocument>
}

/** Display scale every page uses: 96 CSS pixels per inch against PDF's 72. */
export const PDF_PAGE_SCALE = 96 / 72

/**
 * The production runtime: a real module Worker, PDF.js's own binary resources, and a DOM canvas.
 *
 * The Worker is created from a Blob URL holding the build-inlined worker source plus a ready banner, so
 * the document loads only after the Worker module has evaluated: a broken worker fails the open instead
 * of hanging it. Nothing falls back to main-thread parsing.
 * @returns the runtime; nothing is allocated until `open` is called.
 */
export function browserPdfRuntime(): PdfRuntime {
  return {
    async open(data, signal) {
      const [pdfjs, workerModule] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?raw'),
      ])
      signal.throwIfAborted()
      const source = URL.createObjectURL(new Blob([
        workerModule.default,
        `\nself.postMessage({type:${JSON.stringify(WORKER_READY)}});\n`,
      ], { type: 'text/javascript' }))
      const port = new Worker(source, { type: 'module', name: 'better-quotes-pdf' })
      const release = (): void => {
        port.terminate()
        URL.revokeObjectURL(source)
      }
      try {
        await workerReady(port)
        signal.throwIfAborted()
      } catch (cause) {
        release()
        throw cause
      }
      const task = pdfjs.getDocument({
        data: data.slice(),
        worker: pdfjs.PDFWorker.create({ port }),
        BinaryDataFactory: createPdfBinaryDataFactory(),
        cMapPacked: true,
        useWorkerFetch: false,
        enableXfa: false,
        stopAtErrors: true,
      })
      try {
        const pdf = await task.promise
        let disposed = false
        const renderTextMask = async (pageNumber: number, scale = PDF_PAGE_SCALE): Promise<string> => {
          const page = await pdf.getPage(pageNumber)
          try {
            const viewport = page.getViewport({ scale })
            const operatorList = await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE })
            const blocked = new Set([
              pdfjs.OPS.clip, pdfjs.OPS.eoClip, pdfjs.OPS.fill, pdfjs.OPS.eoFill,
              pdfjs.OPS.fillStroke, pdfjs.OPS.eoFillStroke, pdfjs.OPS.closeFillStroke,
              pdfjs.OPS.closeEOFillStroke, pdfjs.OPS.stroke, pdfjs.OPS.closeStroke,
              pdfjs.OPS.shadingFill, pdfjs.OPS.paintImageMaskXObject,
              pdfjs.OPS.paintImageMaskXObjectGroup, pdfjs.OPS.paintImageMaskXObjectRepeat,
              pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintImageXObjectRepeat,
              pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintInlineImageXObjectGroup,
              pdfjs.OPS.paintSolidColorImageMask, pdfjs.OPS.paintXObject,
            ])
            const mask = document.createElement('canvas')
            mask.width = Math.max(1, Math.floor(viewport.width))
            mask.height = Math.max(1, Math.floor(viewport.height))
            const maskContext = mask.getContext('2d', { alpha: true, willReadFrequently: true })
            if (maskContext === null) throw new Error('PDF text mask canvas is unavailable')
            if (maskContext.getContextAttributes().alpha !== true) throw new Error('PDF text mask canvas is opaque')
            await page.render({
              canvas: null,
              canvasContext: maskContext,
              viewport,
              background: 'transparent',
              annotationMode: pdfjs.AnnotationMode.DISABLE,
              operationsFilter: index => {
                const operation = operatorList.fnArray[index] ?? -1
                if (operation === pdfjs.OPS.constructPath) {
                  return !blocked.has(operatorList.argsArray[index]?.[0] ?? -1)
                }
                return !blocked.has(operation)
              },
            }).promise
            return mask.toDataURL('image/png')
          } finally {
            page.cleanup()
          }
        }
        return {
          numPages: pdf.numPages,
          getPage: (pageNumber: number) => pdf.getPage(pageNumber),
          async renderPage(pageNumber, scale = PDF_PAGE_SCALE) {
            const page = await pdf.getPage(pageNumber)
            try {
              const viewport = page.getViewport({ scale })
              const canvas = document.createElement('canvas')
              canvas.width = Math.max(1, Math.floor(viewport.width))
              canvas.height = Math.max(1, Math.floor(viewport.height))
              await page.render({ canvas, viewport }).promise
              return { image: canvas.toDataURL('image/png'), width: viewport.width, height: viewport.height }
            } finally {
              page.cleanup()
            }
          },
          renderTextMask,
          async pageTextLayer(pageNumber) {
            const page = await pdf.getPage(pageNumber)
            // The page is not cleaned up here: the reading view rasterizes the same page before it lays
            // out its text, and a cleanup between the two would release resources the render still uses.
            // The document's own destroy releases every page when the view closes.
            const textContent = await page.getTextContent()
            return { textContent, viewport: page.getViewport({ scale: PDF_PAGE_SCALE }) }
          },
          async destroy() {
            if (disposed) return
            disposed = true
            try {
              await task.destroy()
            } finally {
              release()
            }
          },
        } satisfies PdfDocument
      } catch (cause) {
        release()
        throw cause
      }
    },
  }
}

/**
 * Resolve once the Worker module has evaluated.
 * @param port - the Worker created from the worker source.
 * @returns completion of the ready handshake.
 * @throws {Error} when the Worker reports an error or a message it cannot clone.
 */
function workerReady(port: Worker): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const settled = (): void => {
      port.removeEventListener('message', onMessage)
      port.removeEventListener('error', onError)
      port.removeEventListener('messageerror', onError)
    }
    const onMessage = (event: MessageEvent<unknown>): void => {
      if (!isReadyMessage(event.data)) return
      settled()
      resolve()
    }
    const onError = (event: Event): void => {
      settled()
      reject(new Error(`the PDF worker failed to start: ${event.type}`))
    }
    port.addEventListener('message', onMessage)
    port.addEventListener('error', onError)
    port.addEventListener('messageerror', onError)
  })
}

/** Whether one Worker message is this module's ready banner. */
function isReadyMessage(data: unknown): boolean {
  return typeof data === 'object' && data !== null && 'type' in data && data.type === WORKER_READY
}
