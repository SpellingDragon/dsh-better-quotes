/**
 * PDF.js binary resources: the CMaps, standard fonts, and image decoders the bundled runtime reads
 * without a network fetch.
 *
 * The client bundle has no module URL and no server route to resolve a resource path from, so the
 * build inlines every file as base64 (`script/build.mjs` defines `__DSH_PDFJS_ASSETS__`). A resource the
 * build did not inline throws instead of resolving to empty bytes: PDF.js reports a failed font or CMap
 * load as a warning and carries on with empty text, which would turn a bundling mistake into pages that
 * silently look scanned.
 * @module src/client/pdf/pdf-assets
 */

/** Resource kinds PDF.js 6 requests through its `BinaryDataFactory`. */
export type PdfAssetKind = 'cMapUrl' | 'standardFontDataUrl' | 'wasmUrl'

/** Original filenames mapped to base64, in the same PDF.js version as the bundled worker. */
export type PdfAssetMap = Readonly<Record<PdfAssetKind, Readonly<Record<string, string>>>>

declare global {
  /** Inline artifact data supplied by `script/build.mjs`; read only when a PDF is opened. */
  const __DSH_PDFJS_ASSETS__: PdfAssetMap
}

/** The methods PDF.js's `BinaryDataFactory` option calls on one instance. */
export interface PdfBinaryDataFactory {
  /**
   * Read one bundled resource.
   * @param request - resource kind and exact filename PDF.js asked for.
   * @returns the resource bytes, owned by the caller.
   * @throws {Error} when the build did not inline that resource.
   */
  fetch(request: { readonly kind: PdfAssetKind; readonly filename: string }): Promise<Uint8Array>
}

/**
 * Build the constructor PDF.js accepts as its `BinaryDataFactory` option.
 *
 * Decoding happens per request, so opening a document without CJK or standard-font needs pays for
 * neither, and every page keeps its own copy of the bytes PDF.js transfers to the worker.
 * @param assets - build-inlined base64 resources; defaults to the artifact's own map.
 * @returns a constructor producing one factory per `getDocument` call.
 */
export function createPdfBinaryDataFactory(assets: PdfAssetMap = __DSH_PDFJS_ASSETS__): new () => PdfBinaryDataFactory {
  return class implements PdfBinaryDataFactory {
    fetch({ kind, filename }: { readonly kind: PdfAssetKind; readonly filename: string }): Promise<Uint8Array> {
      return Promise.resolve().then(() => {
        const files = assets[kind]
        const data = Object.hasOwn(files, filename) ? files[filename] : undefined
        if (data === undefined) throw new Error(`PDF.js asset is not bundled: ${kind}/${filename}`)
        return Uint8Array.from(atob(data), character => character.charCodeAt(0))
      })
    }
  }
}
