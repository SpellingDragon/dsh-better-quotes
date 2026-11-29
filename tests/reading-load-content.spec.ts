/**
 * The reading view's load route: the header decides between the PDF path and the text path, and a binary
 * file becomes an unsupported format rather than a decoding error.
 */
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { WorkspaceFileBytes, WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import { describe, expect, it } from 'vitest'
import { DocumentReadError, type DocumentPageRead } from '../src/client/reading/load-document.ts'
import { loadReadingContent, type DocumentByteRead } from '../src/client/reading/load-content.ts'
import type { PdfDocument, PdfRuntime } from '../src/client/pdf/pdf-runtime.ts'

const target = { sessionId: SessionId('session-1'), path: '/docs/guide.md' }

/** One text page, as the workspace-file Remote serves a document under one page. */
function textPage(path: string, text: string): WorkspaceFileText {
  return { absolutePath: path, version: 'v1', offset: 1, text, lines: text.split('\n').length, eof: true }
}

/** Bytes reader serving the first `length` bytes of one file; no length means the rest of it. */
function bytesOf(path: string, whole: Uint8Array): DocumentByteRead {
  return async (_sessionId, readPath, request) => {
    const offset = request.range?.offset ?? 0
    const end = request.range?.length === undefined ? whole.length : Math.min(whole.length, offset + request.range.length)
    const data = whole.subarray(offset, end)
    const value: WorkspaceFileBytes = {
      absolutePath: readPath,
      version: 'v1',
      bytes: whole.length,
      offset,
      data,
      eof: offset + data.length >= whole.length,
    }
    return readPath === path ? { ok: true, value } : { ok: false, error: { code: 'workspace-file/not-found', message: 'no entry' } }
  }
}

/** A runtime reporting one text page, recording whether it was opened at all. */
function runtimeOf(opened: { count: number }): PdfRuntime {
  const document: PdfDocument = {
    numPages: 1,
    async getPage() {
      return {
        getTextContent: async () => ({ items: [{ str: 'Page one', hasEOL: false }] }),
        cleanup: () => undefined,
      }
    },
    async renderPage() {
      throw new Error('a page with text is never rendered')
    },
    async destroy() { return undefined },
  }
  return {
    async open() {
      opened.count += 1
      return document
    },
  }
}

describe('reading content route', () => {
  it('routes pdf bytes to the pdf loader and other bytes to the text reader', async () => {
    const opened = { count: 0 }
    const pdfBytes = new TextEncoder().encode('%PDF-1.7\nbody\n')
    const textBytes = new TextEncoder().encode('# Guide\n\nfirst paragraph')
    const pdfTarget = { sessionId: target.sessionId, path: '/papers/.24937' }
    const textReads: string[] = []
    const readPage: DocumentPageRead = async (_sessionId, path) => {
      textReads.push(path)
      return { ok: true, value: textPage(path, '# Guide\n\nfirst paragraph') }
    }

    const pdf = await loadReadingContent(
      { readPage, readBytes: bytesOf(pdfTarget.path, pdfBytes) },
      pdfTarget,
      undefined,
      runtimeOf(opened),
    )

    // The PDF's own text and pages come back, and the text reader was never asked for a line page.
    expect(opened.count).toBe(1)
    expect(textReads).toEqual([])
    expect(pdf.pages).toEqual([{ kind: 'text', pageNumber: 1, text: 'Page one' }])
    expect(pdf.text).toBe('Page one')

    const text = await loadReadingContent(
      { readPage, readBytes: bytesOf('/docs/guide.md', textBytes) },
      target,
      undefined,
      runtimeOf(opened),
    )

    // A text document keeps the line-based read, and the PDF library is not opened for it.
    expect(opened.count).toBe(1)
    expect(textReads).toEqual(['/docs/guide.md'])
    expect(text).toEqual({ text: '# Guide\n\nfirst paragraph', version: 'v1', absolutePath: '/docs/guide.md' })
    expect(text.pages).toBeUndefined()
  })

  it('routes a not text read failure to an unsupported format report', async () => {
    // A binary file that is not a PDF: the transport refuses to decode it as UTF-8.
    const binary = new TextEncoder().encode('\x89PNG\r\n')
    const readPage: DocumentPageRead = async () => ({
      ok: false,
      error: { code: 'workspace-file/not-text', message: '"/tmp/image.bin" is not UTF-8 text' },
    })

    const load = loadReadingContent(
      { readPage, readBytes: bytesOf('/tmp/image.bin', binary) },
      { sessionId: target.sessionId, path: '/tmp/image.bin' },
      undefined,
      runtimeOf({ count: 0 }),
    )

    await expect(load).rejects.toBeInstanceOf(DocumentReadError)
    await expect(load).rejects.toMatchObject({
      code: 'unsupported-format',
      message: '/tmp/image.bin is neither UTF-8 text nor a PDF',
      remote: { code: 'workspace-file/not-text' },
    })
  })
})
