/**
 * Browser-side unpacking of one share package: the validated snapshot, the manifest, and the entries.
 *
 * Unpacking is a commitment: nothing is published until every check passed, because a half-published
 * forest would show a recipient a tree the package does not actually support. The checks are the
 * package's own contract — kind and version, a version 1 snapshot, every indexed entry present, every
 * path inside the package root, and size caps on both the compressed file and the extracted entries — and
 * each failure is reported with its own code instead of a generic refusal.
 * @module src/client/share/parse-package
 */
import { unzipSync } from 'fflate'
import { parse as parseYaml } from 'yaml'
import { isLineageAnchor, type LineageDocumentTree, type LineageSnapshot } from '../../lineage/types.ts'
import { parseShareManifest, ShareManifestError, type ShareManifest } from '../../share/manifest.ts'
import {
  isShareEntryPath,
  SHARE_MANIFEST_FILENAME,
  SHARE_MAX_COMPRESSED_BYTES,
  SHARE_MAX_EXTRACTED_BYTES,
  SHARE_PACKAGE_VERSION,
} from '../../share/transport.ts'

/** Why a file is not a share package the viewer can open. */
export type SharePackageFailureCode =
  | 'too-large'
  | 'not-a-package'
  | 'path-escape'
  | 'manifest'
  | 'snapshot'
  | 'entry-missing'
  | 'inconsistent'

/** Rejection of a package that failed one clause of its own contract. */
export class SharePackageError extends Error {
  readonly code: SharePackageFailureCode

  /**
   * @param code - which clause failed.
   * @param message - what the package carried instead.
   */
  constructor(code: SharePackageFailureCode, message: string) {
    super(message)
    this.name = 'SharePackageError'
    this.code = code
  }
}

/** One opened package: the index, the snapshot it indexes, and the bytes it carries. */
export interface SharePackage {
  readonly manifest: ShareManifest
  readonly snapshot: LineageSnapshot
  /** Entry bytes by package path; every path stayed inside the package root. */
  readonly entries: ReadonlyMap<string, Uint8Array>
}

/**
 * Unpack and validate one share package.
 *
 * The result is all-or-nothing: a package that fails any check rejects, so a caller never publishes a
 * forest assembled from a partly invalid package.
 * @param bytes - the ZIP file a recipient opened.
 * @returns the validated package.
 * @throws {SharePackageError} when the file is not a share package this viewer can read.
 */
export function parseSharePackage(bytes: Uint8Array): SharePackage {
  if (bytes.byteLength > SHARE_MAX_COMPRESSED_BYTES) {
    throw new SharePackageError('too-large', `the package is ${String(bytes.byteLength)} bytes, above the ${String(SHARE_MAX_COMPRESSED_BYTES)}-byte limit`)
  }
  const entries = unzip(bytes)
  const extracted = [...entries.values()].reduce((sum, entry) => sum + entry.byteLength, 0)
  if (extracted > SHARE_MAX_EXTRACTED_BYTES) {
    throw new SharePackageError('too-large', `the package unpacks to ${String(extracted)} bytes, above the ${String(SHARE_MAX_EXTRACTED_BYTES)}-byte limit`)
  }
  const manifest = readManifest(entries)
  const snapshot = readSnapshot(entries, manifest)
  crossCheck(manifest, snapshot, entries)
  return { manifest, snapshot, entries }
}

/**
 * Decompress the package, refusing an unreadable file or an entry path that would leave the package root.
 * @param bytes - the ZIP file.
 * @returns the entry bytes by path.
 */
function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
  let raw: Record<string, Uint8Array>
  try {
    raw = unzipSync(bytes)
  } catch (cause) {
    throw new SharePackageError('not-a-package', `the file is not a readable ZIP archive: ${message(cause)}`)
  }
  const entries = new Map<string, Uint8Array>()
  for (const [path, entry] of Object.entries(raw)) {
    if (!isShareEntryPath(path)) {
      throw new SharePackageError('path-escape', `the package carries an entry outside its root: "${path}"`)
    }
    entries.set(path, entry)
  }
  return entries
}

/**
 * Read and validate the manifest entry.
 * @param entries - the package's entries.
 * @returns the parsed manifest.
 */
function readManifest(entries: ReadonlyMap<string, Uint8Array>): ShareManifest {
  const entry = entries.get(SHARE_MANIFEST_FILENAME)
  if (entry === undefined) {
    throw new SharePackageError('manifest', `the package carries no ${SHARE_MANIFEST_FILENAME}`)
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(entry))
  } catch (cause) {
    throw new SharePackageError('manifest', `${SHARE_MANIFEST_FILENAME} is not JSON: ${message(cause)}`)
  }
  try {
    return parseShareManifest(parsed)
  } catch (cause) {
    // A path leaving the package root is the contract's own clause, so it keeps its own code.
    if (cause instanceof ShareManifestError && cause.code === 'path') {
      throw new SharePackageError('path-escape', `the manifest names an entry outside the package root: ${cause.message}`)
    }
    throw new SharePackageError('manifest', `the package's manifest does not satisfy the share contract: ${message(cause)}`)
  }
}

/**
 * Read and validate the snapshot the manifest indexes.
 * @param entries - the package's entries.
 * @param manifest - the validated manifest.
 * @returns the version 1 snapshot.
 */
function readSnapshot(entries: ReadonlyMap<string, Uint8Array>, manifest: ShareManifest): LineageSnapshot {
  const entry = entries.get(manifest.snapshot)
  if (entry === undefined) {
    throw new SharePackageError('entry-missing', `the package carries no ${manifest.snapshot}`)
  }
  let parsed: unknown
  try {
    parsed = parseYaml(new TextDecoder().decode(entry))
  } catch (cause) {
    throw new SharePackageError('snapshot', `${manifest.snapshot} is not YAML: ${message(cause)}`)
  }
  if (!isRecord(parsed) || parsed['version'] !== SHARE_PACKAGE_VERSION) {
    throw new SharePackageError('snapshot', `${manifest.snapshot} is not a version ${String(SHARE_PACKAGE_VERSION)} lineage snapshot`)
  }
  const generatedAt = parsed['generatedAt']
  if (typeof generatedAt !== 'string') throw new SharePackageError('snapshot', `${manifest.snapshot} carries no generatedAt`)
  if (!Array.isArray(parsed['forest'])) throw new SharePackageError('snapshot', `${manifest.snapshot} carries no forest`)
  return {
    version: SHARE_PACKAGE_VERSION,
    generatedAt,
    forest: parsed['forest'].map((tree: unknown) => documentTree(tree)),
  }
}

/**
 * Check the index, the snapshot, and the entries against each other.
 *
 * The manifest states what the package indexes and the snapshot states what the trees are; a viewer that
 * trusted either alone would show a node it cannot open or drop one it never heard of.
 * @param manifest - the validated manifest.
 * @param snapshot - the validated snapshot.
 * @param entries - the package's entries.
 */
function crossCheck(manifest: ShareManifest, snapshot: LineageSnapshot, entries: ReadonlyMap<string, Uint8Array>): void {
  for (const session of manifest.sessions) {
    if (!entries.has(session.log)) {
      throw new SharePackageError('entry-missing', `the manifest indexes ${session.log}, which the package does not carry`)
    }
  }
  for (const document of manifest.documents) {
    if (document.file !== undefined && !entries.has(document.file)) {
      throw new SharePackageError('entry-missing', `the manifest indexes ${document.file}, which the package does not carry`)
    }
  }
  const sessionIds = new Set(snapshot.forest.flatMap(tree => tree.nodes).filter(node => node.kind === 'session').map(node => node.id))
  for (const session of manifest.sessions) {
    if (!sessionIds.has(session.id)) {
      throw new SharePackageError('inconsistent', `the manifest indexes session ${session.id}, which no snapshot tree holds`)
    }
  }
  const paths = new Set(snapshot.forest.map(tree => tree.root.path))
  for (const document of manifest.documents) {
    if (!paths.has(document.path)) {
      throw new SharePackageError('inconsistent', `the manifest indexes document ${document.path}, which no snapshot tree is rooted at`)
    }
  }
}

/** Validate one snapshot tree as the bridge reader needs it. */
function documentTree(value: unknown): LineageDocumentTree {
  if (!isRecord(value) || !isRecord(value['root'])) throw new SharePackageError('snapshot', 'a snapshot tree has no root')
  const root = value['root']
  if (root['kind'] !== 'document' || typeof root['path'] !== 'string') {
    throw new SharePackageError('snapshot', 'a snapshot tree root is not a document with a path')
  }
  if (root['contentHash'] !== undefined && typeof root['contentHash'] !== 'string') {
    throw new SharePackageError('snapshot', 'a snapshot tree root has a non-string contentHash')
  }
  if (!Array.isArray(value['nodes']) || !Array.isArray(value['edges'])) {
    throw new SharePackageError('snapshot', 'a snapshot tree carries no nodes or edges')
  }
  return {
    root: {
      kind: 'document',
      path: root['path'],
      ...(root['contentHash'] === undefined ? {} : { contentHash: root['contentHash'] }),
    },
    nodes: value['nodes'].map((node: unknown) => documentNode(node)),
    edges: value['edges'].map((edge: unknown) => documentEdge(edge)),
  }
}

function documentNode(value: unknown): LineageDocumentTree['nodes'][number] {
  if (!isRecord(value)) throw new SharePackageError('snapshot', 'a snapshot node is an object')
  if (typeof value['id'] !== 'string') throw new SharePackageError('snapshot', 'a snapshot node has no string id')
  const kind = value['kind']
  if (kind !== 'document' && kind !== 'session') throw new SharePackageError('snapshot', 'a snapshot node has no known kind')
  if (value['title'] !== undefined && typeof value['title'] !== 'string') {
    throw new SharePackageError('snapshot', 'a snapshot node has a non-string title')
  }
  if (value['tombstone'] !== undefined && typeof value['tombstone'] !== 'boolean') {
    throw new SharePackageError('snapshot', 'a snapshot node has a non-boolean tombstone')
  }
  return {
    id: value['id'],
    kind,
    ...(value['title'] === undefined ? {} : { title: value['title'] }),
    ...(value['tombstone'] === undefined ? {} : { tombstone: value['tombstone'] }),
  }
}

function documentEdge(value: unknown): LineageDocumentTree['edges'][number] {
  if (!isRecord(value)) throw new SharePackageError('snapshot', 'a snapshot edge is an object')
  if (typeof value['from'] !== 'string' || typeof value['to'] !== 'string' || typeof value['quote'] !== 'string') {
    throw new SharePackageError('snapshot', 'a snapshot edge has no string from, to, or quote')
  }
  if (!isLineageAnchor(value['anchor'])) throw new SharePackageError('snapshot', 'a snapshot edge carries no readable anchor')
  if (value['stale'] !== undefined && typeof value['stale'] !== 'boolean') {
    throw new SharePackageError('snapshot', 'a snapshot edge has a non-boolean stale')
  }
  return {
    from: value['from'],
    to: value['to'],
    quote: value['quote'],
    anchor: value['anchor'],
    ...(value['stale'] === undefined ? {} : { stale: value['stale'] }),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}
