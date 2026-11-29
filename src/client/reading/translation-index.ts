/**
 * Browser reader of the translation projection: one document's catalog, one node's unit plan, and
 * one unit's translated body, each a small workspace file the Host writes.
 *
 * A missing file is an answer, not a failure: no catalog means the document has no translation node
 * yet, and a missing unit body is the placeholder the reader shows. A file that exists but cannot be
 * parsed, or a read the transport refuses, is reported by name instead of being flattened into
 * "nothing here".
 * @module src/client/reading/translation-index
 */
import type { WorkspaceFileRange, WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  isTranslationCatalog,
  isTranslationIndex,
  isTranslationUnitBody,
  translationCatalogPath,
  translationIndexPath,
  translationUnitPath,
  type TranslationCatalog,
  type TranslationIndex,
  type TranslationUnitBody,
} from '../../lineage/translation.ts'

/** Remote failure code a workspace-file read reports for a target that does not exist. */
const REMOTE_NOT_FOUND = 'workspace-file/not-found'

/** Largest catalog or index one read may accumulate before it counts as too large. */
const TRANSLATION_FILE_MAX_CHARS = 1024 * 1024

/** One transport failure, kept with its code so a refused read differs from a missing file. */
export interface TranslationReadFailure {
  readonly code: string
  readonly message: string
}

/** What one file read resolves to. */
export type TranslationReadResult =
  | { readonly ok: true; readonly value: WorkspaceFileText }
  | { readonly ok: false; readonly error: TranslationReadFailure }

/** The page reader this module consumes, with `ctx.remote.workspaceFiles.read` bound as its implementation. */
export type TranslationFileRead = (
  sessionId: SessionId,
  path: string,
  range: WorkspaceFileRange,
  signal?: AbortSignal,
) => Promise<TranslationReadResult>

/** Why a translation read produced no value. */
export type TranslationReadErrorCode = 'read-failed' | 'too-large' | 'unreadable' | 'aborted'

/** Failure of one translation read. */
export class TranslationReadError extends Error {
  readonly code: TranslationReadErrorCode
  readonly remote: TranslationReadFailure | undefined

  constructor(code: TranslationReadErrorCode, message: string, options?: { cause?: unknown; remote?: TranslationReadFailure }) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'TranslationReadError'
    this.code = code
    this.remote = options?.remote
  }
}

/**
 * Read one document's translation catalog.
 * @param read - page reader, normally `ctx.remote.workspaceFiles.read` bound.
 * @param sessionId - session whose workspace root holds the catalog.
 * @param rootDocumentId - the document tree key.
 * @param signal - caller cancellation.
 * @returns the catalog, or undefined when the document has no translation file yet.
 * @throws {TranslationReadError} when the read fails, drifts, or the file is not a catalog.
 */
export async function readTranslationCatalog(
  read: TranslationFileRead,
  sessionId: SessionId,
  rootDocumentId: string,
  signal?: AbortSignal,
): Promise<TranslationCatalog | undefined> {
  const value = await readWholeFile(read, sessionId, translationCatalogPath(rootDocumentId), signal)
  if (value === undefined) return undefined
  if (!isTranslationCatalog(value)) {
    throw new TranslationReadError('unreadable', `the translation catalog of ${rootDocumentId} is not readable`)
  }
  return value
}

/**
 * Read one translation node's unit plan.
 * @param read - page reader.
 * @param sessionId - session whose workspace root holds the file.
 * @param translationId - the node identity.
 * @param signal - caller cancellation.
 * @returns the index, or undefined while the engine has not written it yet.
 * @throws {TranslationReadError} when the file exists but is not readable as an index.
 */
export async function readTranslationIndex(
  read: TranslationFileRead,
  sessionId: SessionId,
  translationId: string,
  signal?: AbortSignal,
): Promise<TranslationIndex | undefined> {
  const value = await readWholeFile(read, sessionId, translationIndexPath(translationId), signal)
  if (value === undefined) return undefined
  if (!isTranslationIndex(value)) {
    throw new TranslationReadError('unreadable', `the translation index of ${translationId} is not readable`)
  }
  return value
}

/**
 * Read one unit's translated body.
 * @param read - page reader.
 * @param sessionId - session whose workspace root holds the file.
 * @param translationId - the node identity.
 * @param unitId - the unit identity.
 * @param signal - caller cancellation.
 * @returns the body, or undefined while the unit has no translation yet.
 * @throws {TranslationReadError} when the file exists but is unreadable.
 */
export async function readTranslationUnit(
  read: TranslationFileRead,
  sessionId: SessionId,
  translationId: string,
  unitId: string,
  signal?: AbortSignal,
): Promise<TranslationUnitBody | undefined> {
  const value = await readWholeFile(read, sessionId, translationUnitPath(translationId, unitId), signal)
  if (value === undefined) return undefined
  if (!isTranslationUnitBody(value)) {
    throw new TranslationReadError('unreadable', `the translated unit ${translationId}/${unitId} is not readable`)
  }
  return value
}

/** Read one whole file and parse it; a first-page not-found is "no file". */
async function readWholeFile(
  read: TranslationFileRead,
  sessionId: SessionId,
  path: string,
  signal: AbortSignal | undefined,
  missingIsError = false,
): Promise<unknown | undefined> {
  const pages: string[] = []
  let baseline: string | undefined
  let offset = 1
  let chars = 0
  for (let page = 1; ; page += 1) {
    if (cancelled(signal)) throw aborted()
    const result = await read(sessionId, path, { offset }, signal)
    if (cancelled(signal)) throw aborted()
    if (!result.ok) {
      if (pages.length === 0 && result.error.code === REMOTE_NOT_FOUND && !missingIsError) return undefined
      throw new TranslationReadError('read-failed', `cannot read ${path}: ${result.error.message}`, {
        remote: result.error,
      })
    }
    if (baseline === undefined) baseline = result.value.version
    else if (result.value.version !== baseline) {
      throw new TranslationReadError('read-failed', `${path} changed while it was read`)
    }
    pages.push(result.value.text)
    chars += result.value.text.length
    if (chars > TRANSLATION_FILE_MAX_CHARS) {
      throw new TranslationReadError('too-large', `${path} exceeds ${TRANSLATION_FILE_MAX_CHARS} characters`)
    }
    if (result.value.eof) break
    if (result.value.lines === 0) {
      throw new TranslationReadError('read-failed', `${path} reported no lines and no end`)
    }
    offset += result.value.lines
  }
  try {
    return JSON.parse(pages.join('\n')) as unknown
  } catch (cause) {
    throw new TranslationReadError('unreadable', `${path} is not parseable JSON`, { cause })
  }
}

function cancelled(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true
}

function aborted(): TranslationReadError {
  return new TranslationReadError('aborted', 'the translation read was cancelled')
}
