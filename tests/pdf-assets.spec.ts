/** PDF.js resources: an inlined resource is served as the caller's own bytes, a missing one throws. */
import { describe, expect, it } from 'vitest'
import { createPdfBinaryDataFactory, type PdfAssetMap } from '../src/client/pdf/pdf-assets.ts'

/** Base64 of two bytes, as the build inlines them. */
const CMAP_BYTES = Uint8Array.from([0x00, 0xff])
const CMAP = btoa(String.fromCharCode(...CMAP_BYTES))

const ASSETS: PdfAssetMap = {
  cMapUrl: { 'UniGB-UCS2-H.bcmap': CMAP },
  standardFontDataUrl: { 'LiberationSans-Regular.ttf': CMAP },
  wasmUrl: { 'openjpeg.wasm': CMAP },
}

describe('PDF.js assets', () => {
  it('serves a bundled cmap as independent bytes', async () => {
    const Factory = createPdfBinaryDataFactory(ASSETS)
    const first = await new Factory().fetch({ kind: 'cMapUrl', filename: 'UniGB-UCS2-H.bcmap' })
    expect([...first]).toEqual([...CMAP_BYTES])
    // Each request decodes its own copy: PDF.js transfers the bytes it was handed.
    first[0] = 0x7f
    const second = await new Factory().fetch({ kind: 'cMapUrl', filename: 'UniGB-UCS2-H.bcmap' })
    expect([...second]).toEqual([...CMAP_BYTES])
    // Every resource kind the runtime may ask for is served from its own map.
    await expect(new Factory().fetch({ kind: 'standardFontDataUrl', filename: 'LiberationSans-Regular.ttf' }))
      .resolves.toBeInstanceOf(Uint8Array)
    await expect(new Factory().fetch({ kind: 'wasmUrl', filename: 'openjpeg.wasm' }))
      .resolves.toBeInstanceOf(Uint8Array)
  })

  it('throws for an asset the build did not bundle instead of returning empty bytes', async () => {
    const Factory = createPdfBinaryDataFactory(ASSETS)
    // PDF.js reports a failed resource load as a warning and carries on with empty text, so a missing
    // resource has to fail here rather than look like a page without a text layer.
    await expect(new Factory().fetch({ kind: 'cMapUrl', filename: 'UniJIS-UCS2-H.bcmap' }))
      .rejects.toThrow('PDF.js asset is not bundled: cMapUrl/UniJIS-UCS2-H.bcmap')
    await expect(new Factory().fetch({ kind: 'wasmUrl', filename: 'jbig2.wasm' }))
      .rejects.toThrow('PDF.js asset is not bundled: wasmUrl/jbig2.wasm')
    // An inherited property name is not a bundled file either.
    await expect(new Factory().fetch({ kind: 'cMapUrl', filename: 'constructor' }))
      .rejects.toThrow('cMapUrl/constructor')
  })
})
