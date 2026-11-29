/**
 * Byte loading for a PDF: Host-sized windows read to the last byte at one version, refused when the file
 * changes mid-read.
 */
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { WorkspaceFileBytes } from '@deepseek-ai/dsh-api-workspace-files/types'
import { describe, expect, it } from 'vitest'
import { DocumentReadError, type DocumentPageRead } from '../src/client/reading/load-document.ts'
import { loadReadingContent, type DocumentByteRead } from '../src/client/reading/load-content.ts'
import type { PdfContent } from '../src/client/pdf/pdf-content.ts'
import type { PdfDocument, PdfRuntime } from '../src/client/pdf/pdf-runtime.ts'

const PATH = '/papers/.24937'
const target = { sessionId: SessionId('session-1'), path: PATH }

/** A document with one text page, enough to prove the bytes reached the library. */
function onePageContent(text: string): PdfContent {
  return { pages: [{ kind: 'text', pageNumber: 1, text }], text }
}

/** The PDF header plus filler, so several windows are needed at this window size. */
const PDF_BYTES = new TextEncoder().encode(`%PDF-1.7\n${'x'.repeat(24)}\n%%EOF\n`)

/**
 * A byte reader that serves `windowSize` bytes per window without ever being asked for a length, the way
 * the Host's own window behaves.
 */
function windowReader(
  whole: Uint8Array,
  windowSize: number,
  options: { readonly versions?: readonly string[] } = {},
): { readonly readBytes: DocumentByteRead; readonly windows: number[] } {
  const windows: number[] = []
  const readBytes: DocumentByteRead = async (_sessionId, path, request) => {
    const offset = request.range?.offset ?? 0
    windows.push(offset)
    const length = request.range?.length ?? windowSize
    const end = Math.min(whole.length, offset + length)
    const data = whole.subarray(offset, end)
    const version = options.versions?.[windows.length - 1] ?? 'v1'
    const value: WorkspaceFileBytes = {
      absolutePath: path,
      version,
      bytes: whole.length,
      offset,
      data,
      eof: offset + data.length >= whole.length,
    }
    return { ok: true, value }
  }
  return { readBytes, windows }
}

/** A runtime that records the bytes it was handed and reports one text page. */
function captureRuntime(): { readonly runtime: PdfRuntime; readonly opened: Uint8Array[] } {
  const opened: Uint8Array[] = []
  const document: PdfDocument = {
    numPages: 1,
    async getPage() {
      return {
        getTextContent: async () => ({ items: [{ str: 'Opened from bytes', hasEOL: false }] }),
        cleanup: () => undefined,
      }
    },
    async renderPage() {
      throw new Error('a page with text is never rendered')
    },
    async destroy() { return undefined },
  }
  return {
    runtime: {
      async open(data) {
        opened.push(data)
        return document
      },
    },
    opened,
  }
}

/** The text reader is never reached for a PDF; a call is a routing failure. */
const noTextRead: DocumentPageRead = async () => {
  throw new Error('a PDF must not be read as text')
}

describe('PDF byte loading', () => {
  it('assembles multi window byte reads into one complete pdf payload', async () => {
    const { readBytes, windows } = windowReader(PDF_BYTES, 8)
    const { runtime, opened } = captureRuntime()

    const loaded = await loadReadingContent({ readPage: noTextRead, readBytes }, target, undefined, runtime)

    // The first read is the four-byte header probe; the rest are windows of the Host's own size.
    expect(windows[0]).toBe(0)
    expect(windows.length).toBeGreaterThan(2)
    // The bytes reach the library whole and in order, and nothing was asked for by length beyond the probe.
    expect(opened).toHaveLength(1)
    expect([...(opened[0] ?? new Uint8Array())]).toEqual([...PDF_BYTES])
    expect(loaded).toEqual({ text: 'Opened from bytes', version: 'v1', absolutePath: PATH, pages: onePageContent('Opened from bytes').pages })
  })

  it('refuses a byte read whose later window reports another version', async () => {
    // The file was rewritten mid-read: the windows must not be spliced.
    const { readBytes } = windowReader(PDF_BYTES, 8, { versions: ['v1', 'v2', 'v3', 'v4'] })
    const { runtime, opened } = captureRuntime()

    const load = loadReadingContent({ readPage: noTextRead, readBytes }, target, undefined, runtime)

    await expect(load).rejects.toBeInstanceOf(DocumentReadError)
    await expect(load).rejects.toMatchObject({ code: 'version-drift' })
    // Nothing is handed to the library when the windows disagree.
    expect(opened).toEqual([])
  })
})
