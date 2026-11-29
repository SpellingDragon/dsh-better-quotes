/**
 * Derivation of a lineage edge from the message that logs it.
 *
 * The session log is the truth: a quote-fork's first user message carries the `<quote_fork_source>`
 * envelope, and every index write derives its edge from that text. Three paths derive edges this way
 * — creation (`fork.ts`), observation (`observe.ts`), and rebuild (`registry.ts`) — so the derivation
 * lives here instead of being restated in each.
 *
 * Host-only: it reads logged events and produces registry records, but imports no dsh service.
 * @module src/lineage/edge
 */
import { normalizeDocumentPath } from './anchor.ts'
import { parseLineageMetadata } from './metadata.ts'
import { NodeId, RootDocumentId, type LineageEdge, type LineageMetadata, type LineageSource } from './types.ts'

/** Root identity carried by the first quote-fork of a document. */
export interface LineageRootIdentity {
  /** Normalized path of the root document. */
  readonly path: string
  /** Source hash captured with that first quote-fork; absent when it was never seen. */
  readonly contentHash?: string | undefined
}

/** One edge plus the root identity its tree starts with. */
export interface DerivedFork {
  readonly edge: LineageEdge
  /** Absent for a session source, whose tree root was recorded by an earlier fork. */
  readonly root: LineageRootIdentity | undefined
}

/** The part of one logged session event edge derivation reads. */
export interface LineageMessageEvent {
  readonly type: string
  /** Unix epoch milliseconds the event was committed. */
  readonly time: number
  readonly data: unknown
}

/** The first logged quote-fork message in a scan, with the instant it was captured. */
export interface LoggedFork {
  readonly metadata: LineageMetadata
  /** ISO 8601 instant taken from the message event. */
  readonly createdAt: string
}

/** Variables one edge is derived for. */
export interface ForkEdgeSpecifics {
  /** Session the quote-fork created. */
  readonly childSessionId: string
  /** ISO 8601 capture instant stored on the edge. */
  readonly createdAt: string
  /** Set when the fragment could not be located after an edit. */
  readonly stale?: boolean | undefined
}

/**
 * Find the first logged quote-fork message among session events.
 * @param events - events in log order; live or persisted, the shape is the same.
 * @returns the parsed metadata with the message instant, or undefined when no event carries an envelope.
 */
export function lineageForkOf(events: readonly LineageMessageEvent[]): LoggedFork | undefined {
  for (const event of events) {
    if (event.type !== 'user/message') continue
    const metadata = parseLineageMetadata(userMessageText(event.data))
    if (metadata === undefined) continue
    return { metadata, createdAt: new Date(Number.isFinite(event.time) ? event.time : 0).toISOString() }
  }
  return undefined
}

/**
 * Derive the registry edge one quote-fork message describes.
 * @param metadata - the parsed lineage metadata.
 * @param specifics - the child session, capture instant, and staleness the caller determined.
 * @returns the edge plus the root identity used when the edge creates its tree.
 * @throws {TypeError} when the metadata carries no parent chain entry.
 */
export function deriveForkEdge(metadata: LineageMetadata, specifics: ForkEdgeSpecifics): DerivedFork {
  const root = metadata.parentChain[0]
  const parent = metadata.parentChain[metadata.parentChain.length - 1]
  if (root === undefined || parent === undefined) {
    throw new TypeError('a lineage edge needs a non-empty parent chain')
  }
  return {
    edge: {
      childSessionId: specifics.childSessionId,
      rootDocumentId: RootDocumentId(root.id),
      parentNode: { kind: parent.kind, id: NodeId(parent.id) },
      quote: metadata.quote,
      anchor: metadata.anchor,
      ...(metadata.translation === undefined ? {} : { translation: metadata.translation }),
      ...(specifics.stale === true ? { stale: true } : {}),
      createdAt: specifics.createdAt,
    },
    root: rootIdentityOf(metadata.source),
  }
}

/** Root identity a document source carries; a session source names no root of its own. */
export function rootIdentityOf(source: LineageSource): LineageRootIdentity | undefined {
  return source.kind === 'document'
    ? { path: normalizeDocumentPath(source.documentPath), contentHash: source.contentHash }
    : undefined
}

/** Model-facing text of one logged message: its text blocks joined in order. */
function userMessageText(data: unknown): string {
  if (typeof data !== 'object' || data === null) return ''
  const content = (data as { readonly content?: unknown }).content
  if (!Array.isArray(content)) return ''
  const texts: string[] = []
  for (const block of content as readonly unknown[]) {
    if (typeof block !== 'object' || block === null) continue
    const { type, text } = block as { readonly type?: unknown; readonly text?: unknown }
    if (type !== 'text' || typeof text !== 'string') continue
    texts.push(text)
  }
  return texts.join('\n')
}
