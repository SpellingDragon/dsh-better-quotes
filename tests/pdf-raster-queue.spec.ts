/** The raster queue bounds concurrency, dispatches the reader's page first, and drops cancelled work. */
import { describe, expect, it } from 'vitest'
import { PdfRasterQueue } from '../src/client/pdf/pdf-raster-queue.ts'
import type { PdfDocument, RenderedPdfPage } from '../src/client/pdf/pdf-runtime.ts'

/** A document whose renders settle only when the test releases them. */
function controlledDocument() {
  const started: number[] = []
  const gates = new Map<number, (image: RenderedPdfPage) => void>()
  const document: PdfDocument = {
    numPages: 100,
    async getPage() { return { getTextContent: async () => ({ items: [] }), cleanup: () => undefined } },
    renderPage(pageNumber: number) {
      started.push(pageNumber)
      return new Promise<RenderedPdfPage>((resolve) => { gates.set(pageNumber, resolve) })
    },
    async destroy() { return undefined },
  }
  const settle = (pageNumber: number): void => {
    gates.get(pageNumber)?.({ image: `page-${pageNumber}`, width: 10, height: 10 })
    gates.delete(pageNumber)
  }
  return { document, started, settle }
}

const tick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0))

describe('PDF raster queue', () => {
  it('runs at most the concurrency limit and dispatches the nearest page first', async () => {
    const { document, started, settle } = controlledDocument()
    const queue = new PdfRasterQueue(document, 1, 2)
    const done: number[] = []
    queue.request(9, 8, () => done.push(9))
    queue.request(2, 1, () => done.push(2))
    queue.request(5, 4, () => done.push(5))
    await tick()
    // Limit 2: the two nearest (2 then 5) start; the far page waits.
    expect(started).toEqual([2, 5])

    settle(2)
    await tick()
    expect(started).toEqual([2, 5, 9])
    settle(5)
    settle(9)
    await tick()
    expect(done.sort()).toEqual([2, 5, 9])
  })

  it('drops a pending page that scrolls away before it starts', async () => {
    const { document, started, settle } = controlledDocument()
    const queue = new PdfRasterQueue(document, 1, 1)
    const done: number[] = []
    queue.request(1, 0, () => done.push(1))
    queue.request(2, 1, () => done.push(2))
    await tick()
    expect(started).toEqual([1])
    queue.cancel(2)
    settle(1)
    await tick()
    expect(started).toEqual([1])
    expect(done).toEqual([1])
  })

  it('delivers nothing for a render cancelled while in flight', async () => {
    const { document, settle } = controlledDocument()
    const queue = new PdfRasterQueue(document, 1, 1)
    const done: number[] = []
    queue.request(1, 0, () => done.push(1))
    await tick()
    queue.cancel(1)
    settle(1)
    await tick()
    expect(done).toEqual([])
  })

  it('re-attaches a re-activated page instead of queueing a second render', async () => {
    const { document, started, settle } = controlledDocument()
    const queue = new PdfRasterQueue(document, 1, 1)
    const first: number[] = []
    const second: number[] = []
    queue.request(1, 0, () => first.push(1))
    await tick()
    queue.cancel(1)
    queue.request(1, 0, () => second.push(1))
    settle(1)
    await tick()
    expect(started).toEqual([1])
    expect(first).toEqual([])
    expect(second).toEqual([1])
  })

  it('stops scheduling after dispose', async () => {
    const { document, started } = controlledDocument()
    const queue = new PdfRasterQueue(document, 1, 1)
    queue.request(1, 0, () => undefined)
    await tick()
    queue.dispose()
    queue.request(2, 0, () => undefined)
    await tick()
    expect(started).toEqual([1])
  })
})