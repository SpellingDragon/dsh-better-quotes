/**
 * The share manifest: the version 1 JSON index a share package carries at its root.
 *
 * The manifest indexes; it never repeats what the snapshot already states. Titles, tombstones, staleness,
 * quotes, and anchors live in the snapshot's nodes and edges (their single home), so a viewer reads each
 * fact from exactly one place. Building is pure and parsing guards the contract — kind, version, and
 * package-relative paths — and reports a typed failure instead of accepting a package the viewer would
 * then have to guess about.
 * @module src/share/manifest
 */
import {
  isShareEntryPath,
  SHARE_PACKAGE_KIND,
  SHARE_PACKAGE_VERSION,
  SHARE_SNAPSHOT_FILENAME,
} from './transport.ts'

/** Who generated a package: the plugin and its version. */
export interface ShareManifestGenerator {
  readonly name: string
  readonly version: string
}

/** What became of one indexed session's transcript. */
export type ShareManifestSessionStatus = 'included' | 'missing'

/** One indexed session: its opaque source-machine id and the transcript entry it maps to. */
export interface ShareManifestSession {
  /** Source-machine session id. An opaque label in the package, never a recipient identity. */
  readonly id: string
  /** Package path of the session's canonical JSONL transcript. */
  readonly log: string
  /** `missing` when the source machine holds no stored log; the manifest keeps the entry. */
  readonly status: ShareManifestSessionStatus
}

/** What became of one root document's content. */
export type ShareManifestDocumentStatus = 'included' | 'missing' | 'unreadable'

/** One indexed root document: the tree key, its source path, and the content entry it maps to. */
export interface ShareManifestDocument {
  /** Tree key the snapshot forest uses for this root. */
  readonly rootDocumentId: string
  /** The snapshot root's `path`, verbatim; the viewer joins on it. */
  readonly path: string
  /** Source hash the snapshot captured, when the tree records one. */
  readonly contentHash?: string | undefined
  /** Package path of the exported document text, present exactly when `status` is `included`. */
  readonly file?: string | undefined
  /** SHA-256 of the bytes this export wrote, for the viewer's drift check. */
  readonly exportedContentHash?: string | undefined
  /** `missing` when the file is gone, `unreadable` when it could not be read within the size cap. */
  readonly status: ShareManifestDocumentStatus
}

/** The version 1 index of one share package. */
export interface ShareManifest {
  readonly version: typeof SHARE_PACKAGE_VERSION
  readonly kind: typeof SHARE_PACKAGE_KIND
  /** ISO 8601 instant, the same one the snapshot stamps. */
  readonly generatedAt: string
  readonly generator: ShareManifestGenerator
  /** Always true: the package is for viewing, never for resuming. */
  readonly viewOnly: true
  /** Package path of the snapshot the manifest indexes. */
  readonly snapshot: string
  readonly sessions: readonly ShareManifestSession[]
  readonly documents: readonly ShareManifestDocument[]
}

/** Why a value is not a share manifest. */
export type ShareManifestFailureCode = 'not-an-object' | 'version' | 'kind' | 'field' | 'path' | 'entry'

/** Rejection of a value that does not satisfy the manifest contract. */
export class ShareManifestError extends Error {
  readonly code: ShareManifestFailureCode

  /**
   * @param code - which part of the contract failed.
   * @param message - what the value carried instead.
   */
  constructor(code: ShareManifestFailureCode, message: string) {
    super(message)
    this.name = 'ShareManifestError'
    this.code = code
  }
}

/** Everything a manifest states, before the contract fields are added. */
export interface ShareManifestInput {
  /** The instant the export stamps; the snapshot's own `generatedAt`. */
  readonly generatedAt: string
  readonly generator: ShareManifestGenerator
  readonly sessions: readonly ShareManifestSession[]
  readonly documents: readonly ShareManifestDocument[]
}

/**
 * Build the manifest of one export.
 *
 * Sessions and documents are indexed in the order given, so a caller that derives them from one forest
 * capture gets a package whose entry order and index order agree and repeat.
 * @param input - instant, generator, and the indexed sessions and documents.
 * @returns the version 1 manifest.
 */
export function buildShareManifest(input: ShareManifestInput): ShareManifest {
  return {
    version: SHARE_PACKAGE_VERSION,
    kind: SHARE_PACKAGE_KIND,
    generatedAt: input.generatedAt,
    generator: { name: input.generator.name, version: input.generator.version },
    viewOnly: true,
    snapshot: SHARE_SNAPSHOT_FILENAME,
    sessions: input.sessions.map(session => ({
      id: session.id,
      log: session.log,
      status: session.status,
    })),
    documents: input.documents.map(document => ({
      rootDocumentId: document.rootDocumentId,
      path: document.path,
      ...(document.contentHash === undefined ? {} : { contentHash: document.contentHash }),
      ...(document.file === undefined ? {} : { file: document.file }),
      ...(document.exportedContentHash === undefined ? {} : { exportedContentHash: document.exportedContentHash }),
      status: document.status,
    })),
  }
}

/**
 * Parse and validate one manifest.
 * @param value - parsed JSON from the package's manifest entry.
 * @returns the manifest, with only the fields the contract declares.
 * @throws {ShareManifestError} when the value is not this package's manifest.
 */
export function parseShareManifest(value: unknown): ShareManifest {
  if (!isRecord(value)) throw new ShareManifestError('not-an-object', 'a share manifest is an object')
  if (value['version'] !== SHARE_PACKAGE_VERSION) {
    throw new ShareManifestError(
      'version',
      `a share manifest is version ${String(SHARE_PACKAGE_VERSION)}, not ${JSON.stringify(value['version'])}`,
    )
  }
  if (value['kind'] !== SHARE_PACKAGE_KIND) {
    throw new ShareManifestError('kind', `a share manifest is kind "${SHARE_PACKAGE_KIND}", not ${JSON.stringify(value['kind'])}`)
  }
  if (value['viewOnly'] !== true) throw new ShareManifestError('field', 'a share manifest is view-only and says so')
  const generatedAt = text(value['generatedAt'], 'generatedAt')
  const generator = record(value['generator'], 'generator')
  const name = text(generator['name'], 'generator.name')
  const version = text(generator['version'], 'generator.version')
  const snapshot = entryPath(value['snapshot'], 'snapshot')
  if (snapshot !== SHARE_SNAPSHOT_FILENAME) {
    throw new ShareManifestError('entry', `the snapshot entry is ${SHARE_SNAPSHOT_FILENAME}, not "${snapshot}"`)
  }
  return {
    version: SHARE_PACKAGE_VERSION,
    kind: SHARE_PACKAGE_KIND,
    generatedAt,
    generator: { name, version },
    viewOnly: true,
    snapshot,
    sessions: list(value['sessions'], 'sessions').map((session, index) => sessionEntry(session, index)),
    documents: list(value['documents'], 'documents').map((document, index) => documentEntry(document, index)),
  }
}

function sessionEntry(value: unknown, index: number): ShareManifestSession {
  const entry = record(value, `sessions[${String(index)}]`)
  const status = entry['status']
  if (status !== 'included' && status !== 'missing') {
    throw new ShareManifestError('field', `sessions[${String(index)}].status is "included" or "missing"`)
  }
  return {
    id: text(entry['id'], `sessions[${String(index)}].id`),
    log: entryPath(entry['log'], `sessions[${String(index)}].log`),
    status,
  }
}

function documentEntry(value: unknown, index: number): ShareManifestDocument {
  const label = `documents[${String(index)}]`
  const entry = record(value, label)
  const status = entry['status']
  if (status !== 'included' && status !== 'missing' && status !== 'unreadable') {
    throw new ShareManifestError('field', `${label}.status is "included", "missing", or "unreadable"`)
  }
  const file = entry['file']
  if (status === 'included' && file === undefined) {
    throw new ShareManifestError('field', `${label}.file is required for an included document`)
  }
  return {
    rootDocumentId: text(entry['rootDocumentId'], `${label}.rootDocumentId`),
    path: text(entry['path'], `${label}.path`),
    ...optionalText(entry['contentHash'], `${label}.contentHash`, 'contentHash'),
    ...optionalText(entry['exportedContentHash'], `${label}.exportedContentHash`, 'exportedContentHash'),
    ...(file === undefined ? {} : { file: entryPath(file, `${label}.file`) }),
    status,
  }
}

function optionalText(value: unknown, label: string, field: 'contentHash' | 'exportedContentHash'): Record<string, string> {
  return value === undefined ? {} : { [field]: text(value, label) }
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new ShareManifestError('field', `${label} is an object`)
  return value
}

function text(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new ShareManifestError('field', `${label} is a string`)
  return value
}

function list(value: unknown, label: string): readonly unknown[] {
  if (!Array.isArray(value)) throw new ShareManifestError('field', `${label} is an array`)
  return value
}

function entryPath(value: unknown, label: string): string {
  if (!isShareEntryPath(value)) {
    throw new ShareManifestError('path', `${label} stays inside the package root`)
  }
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
