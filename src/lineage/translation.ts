/**
 * Translation vocabulary shared by the Host observer and the browser reader.
 *
 * A translation node is a derived child of one document: identified by the document's root id, the
 * content hash it was created against, and the target language. The provider/model pair is a mutable
 * session property, recorded on the node and per unit body for audit but never part of its identity:
 * switching models continues the same node. The engine session's log is the only durable record of
 * model calls; the files under `.better-quotes/translations/` are a rebuildable projection of it.
 *
 * Browser-safe: types plus the manifest, batch, and reply codecs and the guards consumers need to
 * narrow parsed values.
 * @module src/lineage/translation
 */
import { brandString, type Branded } from '@deepseek-ai/dsh-brand'

/** Filesystem-safe identity of one translation node. */
export type TranslationId = Branded<'TranslationId'>

/** Target language a translation node is written in. */
export type TranslationLanguage = 'zh' | 'en'

/** Which unit kind a translation plan is built from. */
export type TranslationUnitKind = 'page' | 'block'

/** Lifecycle of a translation node as the Host derives it from its unit plan. */
export type TranslationState = 'translating' | 'complete'

/** One unit of the plan: its identity in the source document and its translation status. */
export interface TranslationUnitMeta {
  /** Stable unit identity inside one document, e.g. `page-52` or `block-12`. */
  readonly id: string
  /** Hash of the source unit text; a change means the unit must be translated again. */
  readonly sourceHash: string
  readonly kind: TranslationUnitKind
  /** 1-based PDF page the unit lies on; paragraph units carry it so the reader and the page layer can tell which page a unit belongs to. */
  readonly page?: number | undefined
  /** Offset of the source unit text in the document's reading projection. */
  readonly sourceOffset: number
  /** Length of the source unit text in that projection. */
  readonly sourceLength: number
  readonly status: 'missing' | 'ready' | 'failed'
  /** Hash of the translated text; present once `status` is `ready`. */
  readonly textHash?: string | undefined
  /** Engine log position of the assistant answer, for audit and rebuild. */
  readonly engineSeq?: number | undefined
  readonly engineMessageId?: string | undefined
  readonly updatedAt?: string | undefined
}

/** Body file of one translated unit. */
export interface TranslationUnitBody {
  readonly text: string
  readonly textHash: string
  /** Provider that generated this text, as the engine session was configured for that batch. */
  readonly provider?: string | undefined
  /** Model that generated this text; a later batch may carry a different one. */
  readonly model?: string | undefined
  readonly engineSeq?: number | undefined
  readonly engineMessageId?: string | undefined
  readonly updatedAt: string
}

/** Unit plan and node metadata of one translation, without the translated bodies. */
export interface TranslationIndex {
  readonly version: 2
  readonly translationId: string
  readonly documentPath: string
  readonly rootDocumentId: string
  readonly contentHash: string
  readonly language: TranslationLanguage
  readonly languageLabel: string
  readonly provider: string
  readonly model: string
  readonly modelName: string
  readonly engineSessionId: string
  readonly state: TranslationState
  readonly units: readonly TranslationUnitMeta[]
  /** Why the latest batch failed, as the engine reported it; absent after a successful batch. */
  readonly lastError?: TranslationFailure | undefined
  readonly updatedAt: string
}

/** One failed batch's engine-reported reason, kept so the reader can tell a quota stop from a glitch. */
export interface TranslationFailure {
  readonly message: string
  readonly code?: string | undefined
  readonly updatedAt: string
}

/** One document's translation nodes as the catalog file lists them. */
export interface TranslationCatalogEntry {
  readonly translationId: string
  readonly language: TranslationLanguage
  readonly languageLabel: string
  readonly provider: string
  readonly model: string
  readonly modelName: string
  readonly engineSessionId: string
  readonly state: TranslationState
  readonly ready: number
  readonly total: number
  /**
   * Hash of each ready unit's translated text, by unit id. A quote records the hash it was captured
   * against, so a re-translation marks that quote stale instead of sliding it onto different text.
   */
  readonly unitHashes?: Readonly<Record<string, string>> | undefined
  readonly updatedAt: string
}

/** Document-level catalog: which translation nodes exist for one root document. */
export interface TranslationCatalog {
  readonly version: 2
  readonly rootDocumentId: string
  readonly translations: readonly TranslationCatalogEntry[]
  readonly updatedAt: string
}

/** Opening tag of the engine session's first message. */
export const TRANSLATION_ENGINE_OPEN = '<translation_engine version="1">'

/** Closing tag of the engine manifest. */
export const TRANSLATION_ENGINE_CLOSE = '</translation_engine>'

/** Manifest carried by an engine session's first message. */
export interface TranslationEngineManifest {
  readonly translationId: string
  readonly documentPath: string
  readonly rootDocumentId: string
  readonly contentHash: string
  readonly language: TranslationLanguage
  readonly languageLabel: string
  readonly provider: string
  readonly model: string
  readonly modelName: string
  /** Full unit plan; the Host pre-seeds every entry as `missing`. */
  readonly units: readonly TranslationUnitPlanEntry[]
}

/** One planned unit as the manifest carries it, before any status exists. */
export interface TranslationUnitPlanEntry {
  readonly id: string
  readonly sourceHash: string
  readonly kind: TranslationUnitKind
  readonly page?: number | undefined
  readonly sourceOffset: number
  readonly sourceLength: number
}

/** One unit a later engine message asks to translate, with the source text the model receives. */
export interface TranslationBatchUnitPlan {
  readonly id: string
  readonly kind: TranslationUnitKind
  /** 1-based PDF page the unit lies on; paragraph units carry it so the reader and the page layer can tell which page a unit belongs to. */
  readonly page?: number | undefined
  readonly sourceText: string
}

/** One submitted batch as the Host observer pairs it with the next assistant answer. */
export interface TranslationBatchRequest {
  readonly translationId: string
  readonly unitIds: readonly string[]
}

/**
 * Compute a translation node's identity.
 *
 * The model is deliberately absent: provider/model are session properties a reader may change without
 * creating a second node for the same document and language.
 * @param rootDocumentId - the document tree key the node hangs under.
 * @param contentHash - the document content hash the plan was built against.
 * @param language - target language.
 * @returns the branded translation id.
 */
export function translationIdOf(
  rootDocumentId: string,
  contentHash: string,
  language: TranslationLanguage,
): TranslationId {
  return brandString<TranslationId>(
    `tr-${fnv1a(`${rootDocumentId}\u0000${contentHash}\u0000${language}`)}`,
  )
}

/** Hash of one source or translated text; stable within a page load and across rebuilds. */
export function translationTextHash(text: string): string {
  return fnv1a(text)
}

/** Wrap one JSON value in an envelope with the given tags. */
export function formatTranslationEnvelope(open: string, close: string, value: unknown): string {
  return `${open}${JSON.stringify(value)}${close}`
}

/**
 * Parse the first envelope with the given tags.
 * @param open - opening tag.
 * @param close - closing tag.
 * @param text - message text to search.
 * @returns the parsed JSON value, or undefined when no complete envelope parses.
 */
export function parseTranslationEnvelope(open: string, close: string, text: string): unknown {
  const start = text.indexOf(open)
  if (start < 0) return undefined
  const bodyStart = start + open.length
  const end = text.indexOf(close, bodyStart)
  if (end < 0) return undefined
  try {
    return JSON.parse(text.slice(bodyStart, end)) as unknown
  } catch {
    return undefined
  }
}

/**
 * Format one batch message: the batch tag names the translation, one unit tag per planned unit carries
 * its id, kind, optional page, and the verbatim source text.
 * @param translationId - translation the units belong to.
 * @param units - units the model translates in this message, in document order.
 * @returns the model-facing batch text.
 */
export function formatTranslationBatch(translationId: string, units: readonly TranslationBatchUnitPlan[]): string {
  const body = units.map((unit) => {
    const page = unit.page === undefined ? '' : ` page="${String(unit.page)}"`
    return `<translation_unit id="${unit.id}" kind="${unit.kind}"${page}>\n${unit.sourceText}\n</translation_unit>`
  }).join('\n')
  return `<translation_batch version="1" id="${translationId}">\n${body}\n</translation_batch>`
}

/**
 * Read one batch message back: the translation it belongs to and the unit ids it asks for.
 *
 * Only the tags are read; the source texts stay with the model and are never parsed here.
 * @param text - logged message text.
 * @returns the batch identity and unit ids, or undefined when no complete batch with units is present.
 */
export function parseTranslationBatch(text: string): TranslationBatchRequest | undefined {
  const open = text.indexOf('<translation_batch')
  if (open < 0) return undefined
  const headerEnd = text.indexOf('>', open)
  if (headerEnd < 0) return undefined
  const translationId = attributeIn(text.slice(open, headerEnd), 'id')
  if (translationId === undefined) return undefined
  const close = text.indexOf('</translation_batch>', headerEnd)
  if (close < 0) return undefined
  const unitIds: string[] = []
  for (const match of text.slice(headerEnd + 1, close).matchAll(/<translation_unit\b[^>]*>/g)) {
    const id = attributeIn(match[0], 'id')
    if (id !== undefined) unitIds.push(id)
  }
  if (unitIds.length === 0) return undefined
  return { translationId, unitIds }
}

/**
 * Read a structured batch reply: one JSON object with a `units` array of `{ id, translation }`.
 *
 * Surrounding prose and a ``` fence are tolerated because a model may add them. Entries without a
 * string id and translation are skipped, and a repeated id keeps its last translation.
 * @param text - assistant message text.
 * @returns translated text by unit id, or undefined when no usable entry is present.
 */
export function parseTranslationReply(text: string): ReadonlyMap<string, string> | undefined {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1)) as unknown
  } catch {
    return undefined
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.units)) return undefined
  const translations = new Map<string, string>()
  for (const entry of parsed.units) {
    if (!isRecord(entry)) continue
    const { id, translation } = entry
    if (typeof id !== 'string' || id === '' || typeof translation !== 'string') continue
    translations.set(id, translation)
  }
  return translations.size === 0 ? undefined : translations
}

/** Narrow a parsed value to a translation catalog. */
export function isTranslationCatalog(value: unknown): value is TranslationCatalog {
  return isRecord(value) && value.version === 2
    && typeof value.rootDocumentId === 'string'
    && Array.isArray(value.translations)
    && value.translations.every(entry => isRecord(entry)
      && typeof entry.translationId === 'string'
      && (entry.language === 'zh' || entry.language === 'en')
      && typeof entry.provider === 'string'
      && typeof entry.model === 'string'
      && typeof entry.engineSessionId === 'string'
      && typeof entry.ready === 'number'
      && typeof entry.total === 'number'
      && (entry.unitHashes === undefined || isTextHashRecord(entry.unitHashes)))
}

/** Narrow a parsed value to a translation index. */
export function isTranslationIndex(value: unknown): value is TranslationIndex {
  return isRecord(value) && value.version === 2
    && typeof value.translationId === 'string'
    && typeof value.rootDocumentId === 'string'
    && typeof value.contentHash === 'string'
    && (value.language === 'zh' || value.language === 'en')
    && typeof value.provider === 'string'
    && typeof value.model === 'string'
    && typeof value.engineSessionId === 'string'
    && (value.lastError === undefined || isTranslationFailure(value.lastError))
    && Array.isArray(value.units)
    && value.units.every(unit => isRecord(unit)
      && typeof unit.id === 'string'
      && typeof unit.sourceHash === 'string'
      && (unit.kind === 'page' || unit.kind === 'block')
      && typeof unit.sourceOffset === 'number'
      && typeof unit.sourceLength === 'number'
      && (unit.status === 'missing' || unit.status === 'ready' || unit.status === 'failed'))
}

/** Narrow a parsed index's recorded batch failure. */
function isTranslationFailure(value: unknown): value is TranslationFailure {
  return isRecord(value)
    && typeof value.message === 'string'
    && (value.code === undefined || typeof value.code === 'string')
    && typeof value.updatedAt === 'string'
}

/** Narrow a parsed value to a unit body file. */
export function isTranslationUnitBody(value: unknown): value is TranslationUnitBody {
  return isRecord(value)
    && typeof value.text === 'string'
    && typeof value.textHash === 'string'
    && typeof value.updatedAt === 'string'
}

/** Directory every translation projection file lives under, beside the lineage bridge. */
export const TRANSLATIONS_DIR = '.better-quotes/translations'

/**
 * Catalog path of one document's translation nodes.
 * @param rootDocumentId - the document tree key.
 * @returns workspace-relative path of the catalog file.
 */
export function translationCatalogPath(rootDocumentId: string): string {
  return `${TRANSLATIONS_DIR}/doc-${fnv1a(rootDocumentId)}.json`
}

/**
 * Index path of one translation node.
 * @param translationId - the node identity.
 * @returns workspace-relative path of the unit-plan file.
 */
export function translationIndexPath(translationId: string): string {
  return `${TRANSLATIONS_DIR}/${translationId}/index.json`
}

/**
 * Body path of one translated unit.
 * @param translationId - the node identity.
 * @param unitId - the unit identity.
 * @returns workspace-relative path of the unit body file.
 */
export function translationUnitPath(translationId: string, unitId: string): string {
  return `${TRANSLATIONS_DIR}/${translationId}/${unitId}.json`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Whether a parsed value maps unit ids to text hashes, every value a string. */
function isTextHashRecord(value: unknown): value is Readonly<Record<string, string>> {
  return isRecord(value) && Object.values(value).every(hash => typeof hash === 'string')
}

/** Value of one double-quoted attribute inside an already isolated tag, or undefined when absent. */
function attributeIn(tag: string, name: string): string | undefined {
  return new RegExp(`\\b${name}="([^"]+)"`).exec(tag)?.[1]
}

/** FNV-1a 32-bit hash as 8 hex chars; a collision-safe-enough identity for ids and change detection. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}
