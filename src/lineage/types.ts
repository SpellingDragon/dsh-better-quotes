/**
 * Shared lineage vocabulary: fragment quote-fork metadata, registry records, and the derived
 * snapshot / bridge documents.
 *
 * Browser-safe: types plus the two brand constructors and the discriminant guards. The guards are
 * the only runtime code consumers need to narrow a parsed envelope or a stored record.
 * @module src/lineage/types
 */
import { brandString, type Branded } from '@deepseek-ai/dsh-brand'

/** Registry key of one lineage tree: the normalized path of its root document. */
export type RootDocumentId = Branded<'RootDocumentId'>

/** Identity of one node inside a lineage tree: the document root or a session. */
export type NodeId = Branded<'NodeId'>

/**
 * Brand a root document id.
 * @param value - normalized document path.
 * @returns the same string carrying the root-document brand.
 */
export function RootDocumentId(value: string): RootDocumentId {
  return brandString<RootDocumentId>(value)
}

/**
 * Brand a node id.
 * @param value - document root id or session id.
 * @returns the same string carrying the node brand.
 */
export function NodeId(value: string): NodeId {
  return brandString<NodeId>(value)
}

/** Whether a node is a document root or a session. */
export type NodeKind = 'document' | 'session'

/** Where a fragment was quoted from. */
export interface DocumentSource {
  readonly kind: 'document'
  /** Normalized absolute path of the source document. */
  readonly documentPath: string
  /** SHA-256 (hex) of the source text at capture time; a drift signal, never a tree key. */
  readonly contentHash: string
}

/** Where a fragment was quoted from when the source is a session message. */
export interface SessionSource {
  readonly kind: 'session'
  readonly sessionId: string
  /** Primary locator of the quoted message; survives a seq shift. */
  readonly messageId: string
  /** Log position of the quoted message at capture time; secondary locator. */
  readonly seq: number
}

/**
 * Where a fragment was quoted from when the source is a web page.
 *
 * The URL is the page's identity and the tree's root document id, so it is stored normalized. The hash
 * covers the quote-time snapshot, never the live page: a page differs on every load, and an identity that
 * moves cannot key a tree.
 */
export interface WebSource {
  readonly kind: 'web'
  /** Normalized URL of the quoted page; also the root document id of its tree. */
  readonly url: string
  /** SHA-256 (hex) of the quote-time snapshot's source text. */
  readonly contentHash: string
  /** Reference to the persisted quote-time snapshot the quote keeps. */
  readonly snapshotRef: string
}

/** Source identity of a fragment quote. */
export type LineageSource = DocumentSource | SessionSource | WebSource

/** TextQuoteSelector over the rendered projection of a document. */
export interface DocumentAnchor {
  readonly exact: string
  readonly prefix: string
  readonly suffix: string
  /** Character offset of `exact` in the rendered projection at capture time. */
  readonly offsetHint: number
}

/** Locator of a fragment inside one session message. */
export interface SessionAnchor {
  readonly messageId: string
  readonly seq: number
  readonly exact: string
  readonly offsetHint: number
}

/** Locator of a fragment quote inside its source. */
export type LineageAnchor = DocumentAnchor | SessionAnchor

/** One link of a parent chain: the root document, then each session between it and the parent. */
export interface ParentNodeRef {
  readonly kind: NodeKind
  readonly id: string
}

/**
 * The translated unit a quote was drawn from.
 *
 * A translation is keyed by the document, its content hash, and the language, so the unit id only names
 * the fragment inside that node. The hash covers the translated body the fragment was measured against:
 * a re-translation leaves the quote where it is and marks it stale instead of sliding it onto new text.
 */
export interface TranslationQuote {
  readonly translationId: string
  readonly unitId: string
  readonly unitTextHash: string
}

/** The source link carried in a quote-fork child's first message. Logged and model-visible. */
export interface LineageMetadata {
  readonly source: LineageSource
  readonly anchor: LineageAnchor
  /** Root → parent, non-empty; the first entry is always the document root. */
  readonly parentChain: ParentNodeRef[]
  /** The quoted fragment text. */
  readonly quote: string
  /**
   * The translated unit the fragment came from; absent on a quote of an original document. Written without
   * an explicit `undefined`: the transcript rule publishes this metadata as a JSON payload, whose property
   * types carry no `undefined` under `exactOptionalPropertyTypes`.
   */
  readonly translation?: TranslationQuote
}

/** One vertex of a lineage tree. */
export interface LineageNode {
  readonly id: NodeId
  readonly kind: NodeKind
  readonly title?: string | undefined
  /** Set when the session was deleted: the quote snapshot survives, the session cannot be opened. */
  readonly tombstone?: boolean | undefined
}

/** The root vertex of a lineage tree. */
export interface LineageTreeRoot {
  readonly kind: 'document'
  readonly id: RootDocumentId
  readonly path: string
  /** Source hash as captured by the first quote-fork of this tree; absent when it was never seen. */
  readonly contentHash?: string | undefined
}

/** One quote-fork relationship: a quote is an edge attribute, not a node. */
export interface LineageEdge {
  readonly childSessionId: string
  readonly rootDocumentId: RootDocumentId
  readonly parentNode: { readonly kind: NodeKind; readonly id: NodeId }
  readonly quote: string
  readonly anchor: LineageAnchor
  /** The translated unit the fragment came from; the tree hangs such a child under its translation. */
  readonly translation?: TranslationQuote | undefined
  /** Set when the anchor can no longer be located; the relationship survives. */
  readonly stale?: boolean | undefined
  /** ISO 8601 capture instant. */
  readonly createdAt: string
}

/** One lineage tree: a document root plus every quote-fork beneath it. */
export interface LineageTree {
  readonly root: LineageTreeRoot
  readonly nodes: LineageNode[]
  readonly edges: LineageEdge[]
}

/** One node as a snapshot or bridge document exports it. */
export interface LineageDocumentNode {
  readonly id: string
  readonly kind: NodeKind
  readonly title?: string | undefined
  readonly tombstone?: boolean | undefined
}

/** One edge as a snapshot or bridge document exports it. */
export interface LineageDocumentEdge {
  readonly from: string
  readonly to: string
  readonly quote: string
  readonly anchor: LineageAnchor
  /** The translated unit the fragment came from; omitted on a quote of an original document. */
  readonly translation?: TranslationQuote | undefined
  readonly stale?: boolean | undefined
}

/** One tree as a snapshot or bridge document exports it. */
export interface LineageDocumentTree {
  readonly root: { readonly kind: 'document'; readonly path: string; readonly contentHash?: string | undefined }
  readonly nodes: LineageDocumentNode[]
  readonly edges: LineageDocumentEdge[]
}

/** Registry-derived YAML export. Derived and read-only: never a source of truth. */
export interface LineageSnapshot {
  readonly version: 1
  readonly generatedAt: string
  readonly forest: LineageDocumentTree[]
}

/** JSON document the Host writes for the client to browse the forest. A derivative, not truth. */
export interface LineageBridge {
  readonly version: 1
  readonly generatedAt: string
  readonly forest: LineageDocumentTree[]
}

/**
 * Narrow a parsed value to a lineage source.
 * @param value - candidate read from a parsed envelope.
 * @returns whether the value is a complete document, session, or web source.
 */
export function isLineageSource(value: unknown): value is LineageSource {
  if (!isRecord(value)) return false
  if (value.kind === 'document') {
    return typeof value.documentPath === 'string' && typeof value.contentHash === 'string'
  }
  if (value.kind === 'session') {
    return typeof value.sessionId === 'string' && typeof value.messageId === 'string' && isCount(value.seq)
  }
  if (value.kind === 'web') {
    return typeof value.url === 'string' && typeof value.contentHash === 'string' && typeof value.snapshotRef === 'string'
  }
  return false
}

/**
 * Narrow a parsed value to a lineage anchor.
 * @param value - candidate read from a parsed envelope.
 * @returns whether the value is a complete document or session anchor.
 */
export function isLineageAnchor(value: unknown): value is LineageAnchor {
  if (!isRecord(value)) return false
  if (typeof value.exact !== 'string' || !isOffset(value.offsetHint)) return false
  if (typeof value.messageId === 'string') return isCount(value.seq)
  return typeof value.prefix === 'string' && typeof value.suffix === 'string'
}

/**
 * Narrow a parsed value to a translation quote marker.
 * @param value - candidate read from a parsed envelope or a bridge edge.
 * @returns whether the value names a translation, one of its units, and that unit's body hash.
 */
export function isTranslationQuote(value: unknown): value is TranslationQuote {
  if (!isRecord(value)) return false
  return typeof value.translationId === 'string'
    && typeof value.unitId === 'string'
    && typeof value.unitTextHash === 'string'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isOffset(value: unknown): value is number {
  return isCount(value)
}
