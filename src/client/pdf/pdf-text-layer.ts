/**
 * The selectable text layer over one rasterized PDF page.
 *
 * PDF.js's `TextLayer` positions a span per text run from the run's transform and font, which is what
 * makes a selection land on the glyphs the reader sees. Its own DOM is not the reading projection: it
 * emits a `<br>` per line end, and a `<br>` contributes no character, while the extracted page text breaks
 * lines with `\n`. {@link alignPdfTextLayer} turns those breaks into `\n` text nodes and then checks the
 * result against the extracted text character for character. A layer that does not reproduce the
 * extraction is discarded, so the projection a fragment anchor is captured over never depends on whether
 * a page's overlay has been laid out.
 *
 * The layer is rendered into a detached element and moved into the page only after it matches: the live
 * projection is never momentarily wrong while a layer is being laid out or rejected.
 * @module src/client/pdf/pdf-text-layer
 */
import type { PageViewport, TextLayer } from 'pdfjs-dist'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'

/**
 * Lay out one page's text runs into a detached container.
 * @param container - detached element the layer renders into; it carries the layer's CSS variables.
 * @param textContent - the page's complete text content, as `PdfDocument.pageTextLayer` returned it.
 * @param viewport - the viewport the runs are positioned against.
 * @returns the rendered layer, so a caller that no longer needs it can cancel its reader.
 */
export async function renderPdfTextLayer(
  container: HTMLElement,
  textContent: TextContent,
  viewport: PageViewport,
): Promise<TextLayer> {
  const { TextLayer: Layer } = await import('pdfjs-dist')
  const layer = new Layer({ textContentSource: textContent, container, viewport })
  await layer.render()
  return layer
}

/**
 * Make a rendered layer's text the extracted projection, or report that it cannot be.
 *
 * Every line end PDF.js marked becomes a `\n` text node in place of the `<br>` the layer emitted, in
 * document order, which is the order the runs were extracted in. The container's text is then compared
 * to the extraction: a layer that dropped runs, reordered them, or stopped at its own per-page cap fails
 * the comparison and is not used.
 * @param container - element holding the rendered layer.
 * @param items - the page's text content items, in extraction order.
 * @param expected - the page's extracted text.
 * @returns whether the container's text is now exactly the extracted text.
 */
export function alignPdfTextLayer(container: HTMLElement, items: readonly unknown[], expected: string): boolean {
  const breaks = container.querySelectorAll('br')
  let at = 0
  for (const item of items) {
    if (!isTextRun(item) || !item.hasEOL) continue
    const br = breaks[at]
    at += 1
    br?.replaceWith(document.createTextNode('\n'))
  }
  return container.textContent === expected
}

/** Whether one text content item is a text run rather than a marked-content marker. */
function isTextRun(item: unknown): item is { readonly str: string; readonly hasEOL: boolean } {
  return typeof item === 'object' && item !== null
    && 'str' in item && typeof item.str === 'string'
    && 'hasEOL' in item && typeof item.hasEOL === 'boolean'
}

/**
 * Release the measurement canvases PDF.js's text layers keep on the document body.
 *
 * The layers share static font-metric caches and a hidden measuring canvas; PDF.js clears them only once
 * no layer is still rendering, so this is safe to call when the reading view closes.
 */
export function cleanupPdfTextLayers(): void {
  void import('pdfjs-dist').then(({ TextLayer }) => { TextLayer.cleanup() }).catch(() => {
    // The library was never loaded in this session, so there is nothing to release.
  })
}