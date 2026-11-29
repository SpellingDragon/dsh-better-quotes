/**
 * Fragment anchors: capture, document identity, and re-anchoring after an edit.
 *
 * Two bases stay separate (D7). Anchor fields (`exact` / `prefix` / `suffix` / `offsetHint`) describe
 * the **rendered projection** the reading view shows, because markdown source offsets do not exist in
 * the projection. `contentHash` describes the **source text** and is only a drift signal.
 *
 * Re-anchoring never guesses: a search that misses or matches in several places reports `stale` and
 * the lineage edge survives with an unknown position.
 * @module src/lineage/anchor
 */
import { RootDocumentId } from './types.ts'
import type { DocumentAnchor, DocumentSource, SessionAnchor } from './types.ts'

/** Characters of surrounding context captured on each side of a fragment. */
const CONTEXT_CHARS = 32

/**
 * The single SubtleCrypto operation this module needs. Naming it structurally keeps the module
 * runnable under both faces: the browser face has `Crypto` from the DOM library and the Host face
 * does not import that library at all.
 */
interface Sha256Digest {
  digest(algorithm: 'SHA-256', data: Uint8Array): Promise<ArrayBuffer>
}

/** Where an anchor currently points. */
export interface LocatedAnchor {
  readonly kind: 'located'
  /** Character offset of the fragment in the rendered projection now searched. */
  readonly offsetHint: number
  /** Whether the position moved: `true` after a re-anchor, `false` when the capture still holds. */
  readonly reanchored: boolean
}

/** An anchor whose fragment could not be located; the relationship survives. */
export interface StaleAnchor {
  readonly kind: 'stale'
  readonly reason: 'no-match' | 'ambiguous'
}

/** Result of locating an anchor in a text. */
export type AnchorLocation = LocatedAnchor | StaleAnchor

/** One re-anchor attempt after the source changed. */
export interface DocumentEdit {
  readonly anchor: DocumentAnchor
  /** Source hash captured with the anchor. */
  readonly capturedSourceHash: string
  /** Source hash of the current source text. */
  readonly currentSourceHash: string
  /** Rendered projection of the current source, produced by the reading view. */
  readonly renderedText: string
}

/**
 * Normalize a document path into its canonical form.
 *
 * A Windows drive path keeps its drive and uses forward slashes (`C:\a\b` → `C:/a/b`), and a UNC share
 * keeps its leading `//`; a POSIX path keeps its leading `/`. Collapsing a drive path into `/C:\…` would
 * key a tree the Host cannot reopen, so the spelling the platform reports survives normalization.
 * @param documentPath - absolute path as the workspace reports it.
 * @returns the path with `.`/`..` segments, duplicate separators, and a trailing separator removed.
 */
export function normalizeDocumentPath(documentPath: string): string {
  const unified = documentPath.replace(/\\/g, '/')
  const drive = /^([A-Za-z]):\//.exec(unified)
  const unc = unified.startsWith('//')
  const body = drive !== null ? unified.slice(2) : unified
  const segments: string[] = []
  for (const segment of body.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      segments.pop()
      continue
    }
    segments.push(segment)
  }
  const joined = segments.join('/')
  if (drive !== null) return `${drive[1]?.toUpperCase()}:/${joined}`
  if (unc) return `//${joined}`
  return `/${joined}`
}

/**
 * Root document id of one document. A renamed file has a new path and therefore a new id.
 * @param documentPath - path of the document, in any spelling.
 * @returns the normalized path as the lineage tree key.
 */
export function documentRootId(documentPath: string): RootDocumentId {
  return RootDocumentId(normalizeDocumentPath(documentPath))
}

/**
 * SHA-256 of the source text, hex encoded. This is the drift signal for a document, not its key.
 * @param sourceText - markdown or text source, never the rendered projection.
 * @returns lowercase hex digest.
 * @throws when the runtime exposes no SubtleCrypto implementation.
 */
export async function contentHash(sourceText: string): Promise<string> {
  const subtle = (globalThis as typeof globalThis & { readonly crypto?: { readonly subtle?: Sha256Digest } }).crypto?.subtle
  if (subtle === undefined) throw new Error('contentHash needs SubtleCrypto, which this runtime does not expose')
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(sourceText))
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Compose a document source identity: normalized path plus the source hash captured with it.
 * @param documentPath - path of the document.
 * @param sourceText - the document's source text.
 * @returns the source identity a quote-fork carries.
 */
export async function resolveDocumentSource(
  documentPath: string,
  sourceText: string,
): Promise<DocumentSource> {
  return {
    kind: 'document',
    documentPath: normalizeDocumentPath(documentPath),
    contentHash: await contentHash(sourceText),
  }
}

/**
 * Capture a TextQuoteSelector over the rendered projection.
 * @param renderedText - the projection the reading view rendered from the current source.
 * @param start - inclusive character offset of the fragment in `renderedText`.
 * @param end - exclusive character offset of the fragment in `renderedText`.
 * @returns the anchor with its context window and offset.
 * @throws {RangeError} when the range is empty or outside `renderedText`.
 */
export function captureDocumentAnchor(
  renderedText: string,
  start: number,
  end: number,
): DocumentAnchor {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
    throw new RangeError('a fragment anchor needs integer offsets')
  }
  if (start < 0 || end <= start || end > renderedText.length) {
    throw new RangeError(`a fragment anchor needs a non-empty range inside the rendered text (${String(start)}..${String(end)})`)
  }
  return {
    exact: renderedText.slice(start, end),
    prefix: renderedText.slice(Math.max(0, start - CONTEXT_CHARS), start),
    suffix: renderedText.slice(end, Math.min(renderedText.length, end + CONTEXT_CHARS)),
    offsetHint: start,
  }
}

/**
 * Locate a document anchor in the rendered projection of the current source: exact match first,
 * then the surrounding context. Several candidates without a unique winner is `stale`.
 * @param anchor - the captured anchor.
 * @param renderedText - rendered projection of the current source.
 * @returns the located offset or the reason the fragment cannot be placed.
 */
export function reanchorDocument(
  anchor: DocumentAnchor,
  renderedText: string,
): AnchorLocation {
  const matches = occurrences(renderedText, anchor.exact)
  if (matches.length === 1) return { kind: 'located', offsetHint: matches[0] ?? 0, reanchored: true }
  if (matches.length > 1) {
    const contextual = matches.filter(index => contextMatches(anchor, renderedText, index))
    const winner = contextual.length === 1 ? contextual[0] : undefined
    return winner === undefined
      ? { kind: 'stale', reason: 'ambiguous' }
      : { kind: 'located', offsetHint: winner, reanchored: true }
  }
  const contextual = contextLocatedOffset(anchor, renderedText)
  return contextual === undefined
    ? { kind: 'stale', reason: 'no-match' }
    : { kind: 'located', offsetHint: contextual, reanchored: true }
}

/**
 * Whether the source changed since the anchor was captured. Drift alone is never staleness.
 * @param capturedSourceHash - source hash stored with the anchor.
 * @param currentSourceHash - source hash of the current source text.
 * @returns whether the two hashes differ.
 */
export function contentHashDrifted(capturedSourceHash: string, currentSourceHash: string): boolean {
  return capturedSourceHash !== currentSourceHash
}

/**
 * Locate an anchor after the source may have changed.
 *
 * An unchanged source keeps the captured offset. A drifted source triggers exactly one re-anchor
 * attempt against the rendered projection, and only that attempt may report `stale`.
 * @param edit - the anchor, both source hashes, and the projection of the current source.
 * @returns the located offset or the reason the fragment cannot be placed.
 */
export function reanchorDocumentOnEdit(edit: DocumentEdit): AnchorLocation {
  if (!contentHashDrifted(edit.capturedSourceHash, edit.currentSourceHash)) {
    return { kind: 'located', offsetHint: edit.anchor.offsetHint, reanchored: false }
  }
  return reanchorDocument(edit.anchor, edit.renderedText)
}

/** One session message an anchor is captured from or located in. */
export interface SessionAnchorMessage {
  /** Durable message identity; `''` when the message carries none. */
  readonly messageId: string
  /** Log position of the message in the scan that produced it. */
  readonly seq: number
  /** Model-facing message text: the anchor searches this, never the rendered transcript chrome. */
  readonly text: string
}

/**
 * Capture a session anchor over one message's text.
 * @param message - the message whose fragment is quoted.
 * @param start - inclusive character offset of the fragment in `message.text`.
 * @param end - exclusive character offset of the fragment in `message.text`.
 * @returns the anchor with the message identity, its log position, and the fragment offset.
 * @throws {RangeError} when the range is empty or outside the message text.
 */
export function captureSessionAnchor(
  message: SessionAnchorMessage,
  start: number,
  end: number,
): SessionAnchor {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
    throw new RangeError('a fragment anchor needs integer offsets')
  }
  if (start < 0 || end <= start || end > message.text.length) {
    throw new RangeError(`a fragment anchor needs a non-empty range inside the message text (${String(start)}..${String(end)})`)
  }
  return {
    messageId: message.messageId,
    seq: message.seq,
    exact: message.text.slice(start, end),
    offsetHint: start,
  }
}

/**
 * Locate a session anchor in the current scan of its session's messages.
 *
 * The message id is the locator: a migration can renumber `seq` without invalidating a quote, so the
 * recorded `seq` never decides staleness and never stands in for a missing id. Without an id there is
 * nothing to locate the quote against — attaching it to whatever now sits at the recorded position
 * would point at a different message, which is worse than reporting the position unknown.
 * @param anchor - the captured anchor.
 * @param messages - the session's messages in log order.
 * @returns the located offset inside the message text, or the reason the fragment cannot be placed.
 */
export function reanchorSession(
  anchor: SessionAnchor,
  messages: readonly SessionAnchorMessage[],
): AnchorLocation {
  if (anchor.messageId === '') return { kind: 'stale', reason: 'no-match' }
  const message = messages.find(candidate => candidate.messageId === anchor.messageId)
  if (message === undefined) return { kind: 'stale', reason: 'no-match' }
  const matches = occurrences(message.text, anchor.exact)
  const captured = matches.find(index => index === anchor.offsetHint)
  if (captured !== undefined) return { kind: 'located', offsetHint: captured, reanchored: false }
  const [only] = matches
  if (only === undefined) return { kind: 'stale', reason: 'no-match' }
  if (matches.length > 1) return { kind: 'stale', reason: 'ambiguous' }
  return { kind: 'located', offsetHint: only, reanchored: true }
}

/** Every index `needle` starts at, left to right. */
function occurrences(text: string, needle: string): number[] {
  if (needle === '') return []
  const found: number[] = []
  let index = text.indexOf(needle)
  while (index !== -1) {
    found.push(index)
    index = text.indexOf(needle, index + 1)
  }
  return found
}

/** Whether the captured context surrounds the match at `index`. */
function contextMatches(
  anchor: DocumentAnchor,
  text: string,
  index: number,
): boolean {
  const before = text.slice(Math.max(0, index - anchor.prefix.length), index)
  const after = text.slice(index + anchor.exact.length, index + anchor.exact.length + anchor.suffix.length)
  return before === anchor.prefix && after === anchor.suffix
}

/**
 * Offset reached through the surrounding context when the fragment text itself is gone: the capture
 * prefix, then the first following occurrence of the capture suffix. Exactly one such pair locates
 * the fragment; several pairs are ambiguous.
 */
function contextLocatedOffset(
  anchor: DocumentAnchor,
  text: string,
): number | undefined {
  const candidates = new Set<number>()
  if (anchor.prefix === '' && anchor.suffix === '') return undefined
  if (anchor.prefix === '') {
    for (const index of occurrences(text, anchor.suffix)) candidates.add(index)
  } else {
    for (const start of occurrences(text, anchor.prefix)) {
      const offset = start + anchor.prefix.length
      if (anchor.suffix === '' || text.indexOf(anchor.suffix, offset) !== -1) candidates.add(offset)
    }
  }
  const [only, ...rest] = [...candidates]
  return rest.length === 0 ? only : undefined
}
