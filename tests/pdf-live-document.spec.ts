/** The open document outlives its load and the view that shows it, and is destroyed when a newer load supersedes it. */
import { describe, expect, it, vi } from 'vitest'
import { claimPdfDocument, retainPdfDocument } from '../src/client/pdf/pdf-live-document.ts'
import type { PdfContentPage } from '../src/client/pdf/pdf-content.ts'
import type { PdfDocument } from '../src/client/pdf/pdf-runtime.ts'

/** A document double that records its destruction. */
function fakeDocument(): { readonly document: PdfDocument; readonly destroyed: () => number } {
  let destroyed = 0
  const document: PdfDocument = {
    numPages: 1,
    async getPage() { return { getTextContent: async () => ({ items: [] }), cleanup: () => undefined } },
    async renderPage() { return { image: 'data:image/png;base64,x', width: 1, height: 1 } },
    async destroy() { destroyed += 1 },
  }
  return { document, destroyed: () => destroyed }
}

const pagesOf = (n: number): readonly PdfContentPage[] => [{ kind: 'text', pageNumber: n, text: `page ${n}` }]
const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0))

describe('PDF live document handoff', () => {
  it('hands the open document to a view that claims the very pages the load returned, again after a release', async () => {
    const pages = pagesOf(1)
    const { document, destroyed } = fakeDocument()
    retainPdfDocument(pages, document, new AbortController().signal)

    const lease = claimPdfDocument(pages)
    expect(lease?.document).toBe(document)
    // A different pages array is a different document; it claims nothing.
    expect(claimPdfDocument(pagesOf(2))).toBeUndefined()

    lease?.release()
    await flush()
    // A released document stays for the reading view that mounts again.
    expect(destroyed()).toBe(0)
    const again = claimPdfDocument(pages)
    expect(again?.document).toBe(document)
    again?.release()
    await flush()
    expect(destroyed()).toBe(0)

    // A newer load destroys it once no view holds it.
    retainPdfDocument(pagesOf(2), fakeDocument().document, new AbortController().signal)
    await flush()
    expect(destroyed()).toBe(1)
  })

  it('destroys an unclaimed handoff when a newer load supersedes it', async () => {
    const first = fakeDocument()
    const second = fakeDocument()
    const secondPages = pagesOf(2)
    retainPdfDocument(pagesOf(1), first.document, new AbortController().signal)
    retainPdfDocument(secondPages, second.document, new AbortController().signal)
    await flush()
    expect(first.destroyed()).toBe(1)
    expect(second.destroyed()).toBe(0)
    expect(claimPdfDocument(secondPages)?.document).toBe(second.document)
  })

  it('abandons an unclaimed handoff when the load is aborted', async () => {
    const controller = new AbortController()
    const pages = pagesOf(1)
    const { document, destroyed } = fakeDocument()
    retainPdfDocument(pages, document, controller.signal)
    controller.abort()
    await flush()
    expect(destroyed()).toBe(1)
    expect(claimPdfDocument(pages)).toBeUndefined()
  })

  it('keeps a shown document alive across an abort of its load, before and after the view releases it', async () => {
    const controller = new AbortController()
    const pages = pagesOf(1)
    const { document, destroyed } = fakeDocument()
    retainPdfDocument(pages, document, controller.signal)
    const lease = claimPdfDocument(pages)
    controller.abort()
    await flush()
    expect(destroyed()).toBe(0)
    lease?.release()
    await flush()
    expect(destroyed()).toBe(0)

    // Only a newer load destroys it.
    retainPdfDocument(pagesOf(2), fakeDocument().document, new AbortController().signal)
    await flush()
    expect(destroyed()).toBe(1)
  })

  it('keeps a shown document when its view unmounts, where the release precedes the abort of its load', async () => {
    const controller = new AbortController()
    const pages = pagesOf(1)
    const { document, destroyed } = fakeDocument()
    retainPdfDocument(pages, document, controller.signal)
    const lease = claimPdfDocument(pages)

    // React runs the layout effect that holds the claim down before the effect that aborts the read.
    lease?.release()
    controller.abort()
    await flush()
    expect(destroyed()).toBe(0)
    // The view that mounts again claims the same document.
    expect(claimPdfDocument(pages)?.document).toBe(document)
  })

  it('survives a remount that releases and re-claims in the same commit', async () => {
    const pages = pagesOf(1)
    const { document, destroyed } = fakeDocument()
    retainPdfDocument(pages, document, new AbortController().signal)
    const first = claimPdfDocument(pages)
    first?.release()
    const second = claimPdfDocument(pages)
    await flush()
    expect(destroyed()).toBe(0)
    expect(second?.document).toBe(document)
    second?.release()
    await flush()
    expect(destroyed()).toBe(0)
  })

  it('reports a teardown failure without throwing it at the caller', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const pages = pagesOf(1)
    const document: PdfDocument = {
      numPages: 1,
      async getPage() { return { getTextContent: async () => ({ items: [] }), cleanup: () => undefined } },
      async renderPage() { return { image: '', width: 1, height: 1 } },
      async destroy() { throw new Error('worker already gone') },
    }
    retainPdfDocument(pages, document, new AbortController().signal)
    claimPdfDocument(pages)?.release()
    await flush()
    expect(error).not.toHaveBeenCalled()
    retainPdfDocument(pagesOf(2), fakeDocument().document, new AbortController().signal)
    await flush()
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
})