/**
 * Load one document for the reading view, deciding its kind by content.
 *
 * The decision order is fixed. A four-byte probe reads the file's header, and a `%PDF` header sends the
 * document down the byte path: PDF.js parses complete bytes and each page contributes extracted text or a
 * page image. Any other header takes the line-based text read this view has always used, unchanged. When
 * that text read reports `workspace-file/not-text`, the file is binary and unreadable here, so the reader
 * gets an unsupported-format report instead of a raw decoding error.
 *
 * Bytes arrive one Host-chosen window at a time: the request names an offset and never a length, so this
 * module holds no copy of the Host's window size, and every window has to agree on the file's version
 * before they are spliced.
 * @module src/client/reading/load-content
 */
import type { WorkspaceByteReadOptions, WorkspaceFileBytes } from '@deepseek-ai/dsh-api-workspace-files/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isPdfHeader, PDF_HEADER_BYTES } from '../pdf/file-kind.ts'
import { loadPdfDocument } from '../pdf/load-pdf.ts'
import { PdfContentError, type PdfContentPage } from '../pdf/pdf-content.ts'
import type { PdfRuntime } from '../pdf/pdf-runtime.ts'
import { DocumentReadError, loadDocument, type DocumentPageRead } from './load-document.ts'

/** Largest file this view opens as a PDF. */
export const PDF_MAX_BYTES = 32 * 1024 * 1024

/** Largest number of byte windows one read may span, bounding a Host that never reports eof. */
export const PDF_MAX_WINDOWS = 512

/** Lifetime used when a caller passes none: a load with no cancellation source is never cancelled. */
const NEVER_ABORTED = new AbortController().signal

/** One byte window as the workspace-file Remote reports it, or the failure it returned. */
export type DocumentByteResult =
  | { readonly ok: true; readonly value: WorkspaceFileBytes }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } }

/**
 * The byte reader this module consumes, with `ctx.remote.workspaceFiles.readBytes` bound as its
 * implementation. Windows are asked by byte offset only: the length is the Host's own window size.
 */
export type DocumentByteRead = (
  sessionId: SessionId,
  path: string,
  options: WorkspaceByteReadOptions,
  signal?: AbortSignal,
) => Promise<DocumentByteResult>

/** The two readers one document load needs. */
export interface ReadingContentReads {
  readonly readPage: DocumentPageRead
  readonly readBytes: DocumentByteRead
}

/** Which document one load addresses. */
export interface ReadingContentTarget {
  /** Session whose workspace root resolves a relative path. */
  readonly sessionId: SessionId
  /** Absolute host path, or a path relative to the workspace root. */
  readonly path: string
}

/** One document read for the reading view. */
export interface LoadedReadingContent {
  /** Complete text: the file's lines for a text document, the extracted pages for a PDF. */
  readonly text: string
  /** Version the read's windows or pages agreed on. */
  readonly version: string
  /** Host-resolved absolute path: the document's identity, whatever spelling the request used. */
  readonly absolutePath: string
  /** PDF pages, present only when the document is a PDF. */
  readonly pages?: readonly PdfContentPage[]
}

/**
 * Load one document, choosing the PDF path by the file's own header.
 * @param reads - bound page and byte readers.
 * @param target - session and path of the document.
 * @param signal - caller cancellation; nothing is returned for a cancelled load.
 * @param runtime - PDF library seam; defaults to the browser runtime when a PDF is opened.
 * @returns the document's text, its version, and its pages for a PDF.
 * @throws {DocumentReadError} when the probe, the PDF load, or the text read fails or is cancelled.
 */
export async function loadReadingContent(
  reads: ReadingContentReads,
  target: ReadingContentTarget,
  signal?: AbortSignal,
  runtime?: PdfRuntime,
): Promise<LoadedReadingContent> {
  const header = await loadHeader(reads.readBytes, target, signal)
  if (!isPdfHeader(header)) return await loadText(reads.readPage, target, signal)
  const bytes = await loadBytes(reads.readBytes, target, signal)
  const content = await loadPdfDocument(bytes.data, signal ?? NEVER_ABORTED, runtime).catch((cause: unknown) => {
    if (cause instanceof PdfContentError) throw new DocumentReadError(cause.code, cause.message)
    throw cause
  })
  return { text: content.text, version: bytes.version, absolutePath: bytes.absolutePath, pages: content.pages }
}

/** The document's first bytes, as the kind decision reads them. */
async function loadHeader(
  readBytes: DocumentByteRead,
  target: ReadingContentTarget,
  signal: AbortSignal | undefined,
): Promise<Uint8Array> {
  if (cancelled(signal)) throw aborted(target)
  const result = await readBytes(target.sessionId, target.path, { range: { offset: 0, length: PDF_HEADER_BYTES } }, signal)
  if (!result.ok) {
    if (cancelled(signal)) throw aborted(target)
    throw new DocumentReadError('read-failed', `cannot read ${target.path}: ${result.error.message}`, result.error)
  }
  return result.value.data
}

/** Complete bytes of one file, window by window, at one version. */
async function loadBytes(
  readBytes: DocumentByteRead,
  target: ReadingContentTarget,
  signal: AbortSignal | undefined,
): Promise<{ readonly data: Uint8Array; readonly version: string; readonly absolutePath: string }> {
  const windows: Uint8Array[] = []
  let total = 0
  let version: string | undefined
  let absolutePath = ''
  let offset = 0
  for (let window = 1; ; window += 1) {
    if (window > PDF_MAX_WINDOWS) throw tooLarge(target, `${String(PDF_MAX_WINDOWS)} windows`)
    if (cancelled(signal)) throw aborted(target)
    const result = await readBytes(target.sessionId, target.path, { range: { offset } }, signal)
    if (!result.ok) {
      if (cancelled(signal)) throw aborted(target)
      throw new DocumentReadError('read-failed', `cannot read ${target.path}: ${result.error.message}`, result.error)
    }
    const value = result.value
    if (version === undefined) { version = value.version; absolutePath = value.absolutePath }
    else if (value.version !== version) {
      throw new DocumentReadError('version-drift', `${target.path} changed while it was read at window ${String(window)}`)
    }
    windows.push(value.data)
    total += value.data.length
    if (total > PDF_MAX_BYTES) throw tooLarge(target, `${String(PDF_MAX_BYTES)} bytes`)
    if (value.eof) break
    if (value.data.length === 0) {
      throw new DocumentReadError('read-failed', `${target.path} returned an empty window before its last byte`)
    }
    offset = value.offset + value.data.length
  }
  return { data: join(windows, total), version: version ?? '', absolutePath }
}

/** One buffer holding every window, in order. */
function join(windows: readonly Uint8Array[], total: number): Uint8Array {
  const data = new Uint8Array(total)
  let at = 0
  for (const window of windows) {
    data.set(window, at)
    at += window.length
  }
  return data
}

/** The line-based read, with a binary file reported as an unsupported format. */
async function loadText(
  readPage: DocumentPageRead,
  target: ReadingContentTarget,
  signal: AbortSignal | undefined,
): Promise<LoadedReadingContent> {
  return await loadDocument(readPage, target, signal).catch((cause: unknown) => {
    if (cause instanceof DocumentReadError && cause.remote?.code === 'workspace-file/not-text') {
      throw new DocumentReadError('unsupported-format', `${target.path} is neither UTF-8 text nor a PDF`, cause.remote)
    }
    throw cause
  })
}

function aborted(target: ReadingContentTarget): DocumentReadError {
  return new DocumentReadError('aborted', `reading ${target.path} was cancelled`)
}

function tooLarge(target: ReadingContentTarget, bound: string): DocumentReadError {
  return new DocumentReadError('too-large', `${target.path} exceeds ${bound}`)
}

function cancelled(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true
}
