/**
 * Paged read of one document up to its last line.
 *
 * The workspace-file Remote returns one page at a time, while the reading view shows the document in
 * full, so the pages are assembled here: they run from line 1 to eof and join with `\n`. The read is not
 * limited to the workspace — an absolute path outside it is read as given, and the workspace root only
 * resolves a relative one. A page from a different version ends the read instead of producing text the
 * reader never had, and nothing is returned for a cancelled read.
 * @module src/client/reading/load-document
 */
import type { WorkspaceFileRange, WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/**
 * Largest number of pages one document may span. The Host's configured page length is 5000 lines by
 * default, so this ceiling sits far past any readable document while still bounding a Host that never
 * reports eof.
 */
export const DOCUMENT_MAX_PAGES = 256

/** Largest number of characters one read may accumulate; the document counts as too large past it. */
export const DOCUMENT_MAX_CHARS = 16 * 1024 * 1024

/** Which document one read addresses: the session resolving a relative path, and the path itself. */
export interface DocumentTarget {
  /** Session whose workspace root resolves a relative path; reads are not confined to that workspace. */
  readonly sessionId: SessionId
  /** Absolute host path, or a path relative to the workspace root; passed to the Remote unchanged. */
  readonly path: string
}

/** What one page read resolves to: the page, or the transport failure it returned. */
export type DocumentPageResult =
  | { readonly ok: true; readonly value: WorkspaceFileText }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } }

/**
 * The page reader this module consumes, with `ctx.remote.workspaceFiles.read` already bound as its
 * implementation. Pages are asked by line offset only and never by limit: the Host's configured page
 * length decides how many lines arrive.
 */
export type DocumentPageRead = (
  sessionId: SessionId,
  path: string,
  range: WorkspaceFileRange,
  signal?: AbortSignal,
) => Promise<DocumentPageResult>

/** A document read to its last line. */
export interface LoadedDocument {
  /** Every page joined by `\n`: the file's lines without a terminator after the last one. */
  readonly text: string
  /** First page's version, the baseline every later page had to match. */
  readonly version: string
  /** Host-resolved absolute path: the document's identity, whatever spelling the request used. */
  readonly absolutePath: string
}

/** Why a document read produced no text. */
export type DocumentReadFailureCode =
  | 'read-failed'
  | 'too-large'
  | 'version-drift'
  | 'aborted'
  /** The file is binary and is neither PDF nor text: reported as a format the reader cannot open. */
  | 'unsupported-format'
  /** A PDF that could not be opened, read, or drawn. */
  | 'pdf-failed'

/**
 * Failure of one document read. A `read-failed` carries the transport failure's own code in `remote`,
 * so a report names what the Remote said (`workspace-file/not-text`, `gateway/…`) rather than a
 * generic message.
 */
export class DocumentReadError extends Error {
  readonly code: DocumentReadFailureCode
  readonly remote: { readonly code: string; readonly message: string } | undefined

  /**
   * @param code - which failure this is.
   * @param message - diagnostic naming the document and the failing step.
   * @param remote - the transport failure this read passed through, when there was one.
   */
  constructor(
    code: DocumentReadFailureCode,
    message: string,
    remote?: { readonly code: string; readonly message: string },
  ) {
    super(message)
    this.name = 'DocumentReadError'
    this.code = code
    this.remote = remote
  }
}

/**
 * Read one document up to its last line.
 *
 * The first page's version is the baseline: a later page reporting another version means the file
 * changed while it was read, and the pages must not be spliced. Failures are reported, never degraded
 * to an empty document; a cancelled read throws without returning text.
 * @param read - page reader, normally `ctx.remote.workspaceFiles.read` bound.
 * @param target - session and path of the document.
 * @param signal - caller cancellation; an aborted read rejects without a document.
 * @returns the assembled text and the version its pages agreed on.
 * @throws {DocumentReadError} when the read fails, drifts, stalls, exceeds a cap, or is cancelled.
 */
export async function loadDocument(
  read: DocumentPageRead,
  target: DocumentTarget,
  signal?: AbortSignal,
): Promise<LoadedDocument> {
  const first = await readPage(read, target, 1, signal)
  if (!first.eof && first.lines === 0) throw stalled(target)
  const pages = [first.text]
  let chars = first.text.length
  if (chars > DOCUMENT_MAX_CHARS) throw tooLarge(target, `${DOCUMENT_MAX_CHARS} characters`)
  let offset = first.offset + first.lines
  let eof = first.eof
  for (let page = 2; !eof; page += 1) {
    if (page > DOCUMENT_MAX_PAGES) throw tooLarge(target, `${DOCUMENT_MAX_PAGES} pages`)
    const chunk = await readPage(read, target, offset, signal)
    if (chunk.version !== first.version) {
      throw new DocumentReadError('version-drift', `${target.path} changed while it was read at page ${page}`)
    }
    pages.push(chunk.text)
    chars += chunk.text.length
    if (chars > DOCUMENT_MAX_CHARS) throw tooLarge(target, `${DOCUMENT_MAX_CHARS} characters`)
    if (!chunk.eof && chunk.lines === 0) throw stalled(target)
    eof = chunk.eof
    offset = chunk.offset + chunk.lines
  }
  return { text: pages.join('\n'), version: first.version, absolutePath: first.absolutePath }
}

/** One page, with cancellation and a transported failure reported as this module's failures. */
async function readPage(
  read: DocumentPageRead,
  target: DocumentTarget,
  offset: number,
  signal: AbortSignal | undefined,
): Promise<WorkspaceFileText> {
  if (cancelled(signal)) throw aborted(target)
  const result = await read(target.sessionId, target.path, { offset }, signal)
  if (!result.ok) {
    if (cancelled(signal)) throw aborted(target)
    throw new DocumentReadError('read-failed', `cannot read ${target.path}: ${result.error.message}`, result.error)
  }
  return result.value
}

function aborted(target: DocumentTarget): DocumentReadError {
  return new DocumentReadError('aborted', `reading ${target.path} was cancelled`)
}

function tooLarge(target: DocumentTarget, bound: string): DocumentReadError {
  return new DocumentReadError('too-large', `${target.path} exceeds ${bound}`)
}

function stalled(target: DocumentTarget): DocumentReadError {
  return new DocumentReadError('read-failed', `${target.path} returned an empty page before its last line`)
}

function cancelled(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true
}
