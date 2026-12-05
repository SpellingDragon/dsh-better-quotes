/**
 * Host-side assembly of one share package: the read-only ZIP a recipient can view but never continue.
 *
 * One export derives everything from a single forest capture, so the snapshot and the index it carries
 * can never describe different trees: the snapshot YAML is the registry's own `generateSnapshot` text,
 * each indexed session's transcript is the canonical JSONL the session-log-export helpers serialize, and
 * each root document is the bytes the filesystem returned. Nothing is written back — no registry record,
 * no session mutation, no file on the Host — and every absence (a session with no stored log, an
 * unreadable document, an attachment the session references but the store cannot read) is stated in the
 * manifest or in a session's own notice instead of being dropped.
 * @module src/share/export
 */
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionLogExportReady, SessionLogZipEntry } from '@deepseek-ai/dsh-session-log-export'
import {
  flushLiveSessionLog,
  readSessionLogText,
  SESSION_LOG_FILENAME,
  sessionLogZipEntries,
} from '@deepseek-ai/dsh-session-log-export'
import { Zip, ZipDeflate } from 'fflate'
import { contentHash } from '../lineage/anchor.ts'
import { generateSnapshot, toDocumentForest, type Clock } from '../lineage/snapshot.ts'
import type { LineageTree, LineageDocumentTree } from '../lineage/types.ts'
import { buildShareManifest, type ShareManifest, type ShareManifestDocument, type ShareManifestSession } from './manifest.ts'
import {
  isShareEntryPath,
  safeFileName,
  SHARE_DOCUMENT_MAX_BYTES,
  SHARE_DOCUMENTS_DIRECTORY,
  SHARE_MANIFEST_FILENAME,
  SHARE_SNAPSHOT_FILENAME,
  shareMissingAttachmentsPath,
  shareSessionLogPath,
} from './transport.ts'

/** Largest compressed entry count one export writes; a guard against an unbounded pool. */
const SHARE_MAX_ENTRIES = 100_000

/** DEFLATE level of every entry, the balanced default session-log export also ships. */
const COMPRESSION_LEVEL = 6

/** The session-log helper's own name for a session's missing-attachment notice. */
const UPSTREAM_MISSING_ATTACHMENTS = 'attachments-missing.txt'

/** The read face of the filesystem a document's bytes come from. */
export interface ShareDocumentReadHost {
  /**
   * Resolve a document path into the stable target its reads use.
   * @param path - absolute document path recorded by the lineage tree.
   * @returns the resolved target.
   */
  resolve(path: string): Promise<{ readonly targetKey: string }>
  /**
   * Read target metadata, absent when the file is gone.
   * @param target - resolved target.
   * @returns the metadata, or undefined for an absent file.
   */
  stat(target: { readonly targetKey: string }): Promise<
    { readonly type?: 'file' | 'directory' | 'other'; readonly size?: number } | undefined
  >
  /**
   * Read the complete text of one target.
   * @param target - resolved target.
   * @returns the decoded text.
   */
  readText(target: { readonly targetKey: string }): Promise<string>
}

/**
 * The Host services one export reads.
 *
 * The session-log half is the exported services `session-log-export` already declares, so the canonical
 * JSONL and the attachment collection come from that package instead of a second serializer here.
 */
export type ShareExportHost = SessionLogExportReady & {
  /** Document read face. */
  readonly fs: ShareDocumentReadHost
  /** Injected clock; the only source of the export's instant. */
  readonly clock?: Clock | undefined
}

/** The forest an export reads; the lineage registry satisfies it. */
export interface ShareForestSource {
  /**
   * Read every tree.
   * @returns the trees as the registry holds them.
   */
  forest(): LineageTree[]
}

/** What the caller may vary about one export. */
export interface ShareExportOptions {
  /** Cancellation observed between steps; an aborted export returns no package. */
  readonly signal?: AbortSignal | undefined
  /** Generator stamped into the manifest: the plugin's own name and version. */
  readonly generator: { readonly name: string; readonly version: string }
}

/** One entry a package carries, already encoded. */
export interface SharePackageEntry {
  readonly path: string
  readonly bytes: Uint8Array
}

/** Why an export refused to produce a package. */
export type ShareExportFailureCode = 'divergent-content' | 'archive' | 'too-many-entries'

/** Rejection of an export the package cannot honestly represent. */
export class ShareExportError extends Error {
  readonly code: ShareExportFailureCode

  /**
   * @param code - which invariant the export hit.
   * @param message - the path and what the export saw.
   */
  constructor(code: ShareExportFailureCode, message: string) {
    super(message)
    this.name = 'ShareExportError'
    this.code = code
  }
}

/**
 * Assemble one share package.
 *
 * The forest is captured once: the snapshot text and the session/document index both come from that
 * capture, so a registry change during the export cannot leave the two disagreeing. Entries are ordered
 * deterministically — manifest, snapshot, documents by root document, sessions by id, then the shared
 * media and file pool by path — so two exports of one forest under one clock carry the same entries in
 * the same order.
 * @param host - session-log services, the document read face, and the clock.
 * @param source - the forest to export.
 * @param options - cancellation and generator metadata.
 * @returns the ZIP bytes; never a partial package.
 * @throws {ShareExportError} when one content-addressed path receives different bytes or compression fails.
 */
export async function buildSharePackage(
  host: ShareExportHost,
  source: ShareForestSource,
  options: ShareExportOptions,
): Promise<Uint8Array> {
  const entries = await buildSharePackageEntries(host, source, options)
  return archive(entries, options.signal)
}

/**
 * Build the ordered entries of one share package, without compressing them.
 *
 * Exposed separately because the route streams the same entries through the archive writer, and because
 * a test can state what a package carries without reading a ZIP.
 * @param host - session-log services, the document read face, and the clock.
 * @param source - the forest to export.
 * @param options - cancellation and generator metadata.
 * @returns the entries in package order.
 * @throws {ShareExportError} when one content-addressed path receives different bytes.
 */
export async function buildSharePackageEntries(
  host: ShareExportHost,
  source: ShareForestSource,
  options: ShareExportOptions,
): Promise<SharePackageEntry[]> {
  const { signal } = options
  const instant = (host.clock ?? (() => new Date()))()
  const forest = source.forest()
  const snapshotText = generateSnapshot(forest, () => instant)
  // The index is derived from the same capture the snapshot was, so the two never describe different
  // trees even if the registry changes while the transcripts are read.
  const documentTrees = toDocumentForest(forest)
  const sessionIds = indexedSessions(forest)

  const documentEntries: SharePackageEntry[] = []
  const documents: ShareManifestDocument[] = []
  for (const [index, tree] of documentTrees.entries()) {
    signal?.throwIfAborted()
    const document = await readDocument(host, tree, index)
    documents.push(document.index)
    if (document.entry !== undefined) documentEntries.push(document.entry)
  }

  const sessionEntries: SharePackageEntry[] = []
  const sessions: ShareManifestSession[] = []
  const pool = new EntryPool()
  for (const id of sessionIds) {
    signal?.throwIfAborted()
    const entryPath = shareSessionLogPath(id)
    await flushLiveSessionLog(host, SessionId(id), signal)
    let text: string | undefined
    try {
      text = await readSessionLogText(host.sessionPersistence, SessionId(id), signal)
    } catch (error) {
      // The persistence backend runs in the Host's module graph, so its not-found error is an instance of
      // that copy's class; the error's name is what both copies agree on.
      if (!(error instanceof Error) || error.name !== 'SessionPersistenceNotFoundError') throw error
      text = undefined
    }
    if (text === undefined) {
      sessions.push({ id, log: entryPath, status: 'missing' })
      continue
    }
    sessions.push({ id, log: entryPath, status: 'included' })
    for await (const entry of sessionLogZipEntries(host, text, SessionId(id), false, signal)) {
      signal?.throwIfAborted()
      const remapped = remapSessionEntry(entry, id)
      if (remapped.pool) {
        await pool.add(remapped.path, await bytesOf(entry))
      } else {
        sessionEntries.push({ path: remapped.path, bytes: await bytesOf(entry) })
      }
    }
  }

  const manifest = buildShareManifest({
    generatedAt: instant.toISOString(),
    generator: options.generator,
    sessions,
    documents,
  })

  return [
    encode(SHARE_MANIFEST_FILENAME, `${JSON.stringify(manifest, null, 2)}\n`),
    encode(SHARE_SNAPSHOT_FILENAME, snapshotText),
    ...documentEntries,
    ...sortByPath(sessionEntries),
    ...pool.sorted(),
  ]
}

/**
 * Read one root document into its manifest record and content entry.
 * @param host - export services.
 * @param tree - the snapshot tree whose root is packaged.
 * @param index - the tree's position in root document order, which keeps names distinct.
 * @returns the manifest record and, when the content was read, its entry.
 */
async function readDocument(
  host: ShareExportHost,
  tree: LineageDocumentTree,
  index: number,
): Promise<{ readonly index: ShareManifestDocument; readonly entry?: SharePackageEntry }> {
  const path = tree.root.path
  const rootDocumentId = path
  const shared = {
    rootDocumentId,
    path,
    ...(tree.root.contentHash === undefined ? {} : { contentHash: tree.root.contentHash }),
  }
  const base = `${String(index).padStart(3, '0')}-${safeFileName(basename(path))}`
  const file = `${SHARE_DOCUMENTS_DIRECTORY}/${base}`
  let target: { readonly targetKey: string }
  try {
    target = await host.fs.resolve(path)
  } catch {
    return { index: { ...shared, status: 'missing' } }
  }
  const info = await host.fs.stat(target)
  if (info === undefined || info.type === 'other' || info.type === 'directory') {
    return { index: { ...shared, status: 'missing' } }
  }
  if (info.size !== undefined && info.size > SHARE_DOCUMENT_MAX_BYTES) {
    return { index: { ...shared, status: 'unreadable' } }
  }
  let text: string
  try {
    text = await host.fs.readText(target)
  } catch {
    return { index: { ...shared, status: 'unreadable' } }
  }
  const exportedContentHash = await contentHash(text)
  return {
    index: { ...shared, file, exportedContentHash, status: 'included' },
    entry: encode(file, text),
  }
}

/**
 * Map one session-log entry into the package layout.
 * @param entry - an entry the session-log helpers produced for one session.
 * @param sessionId - the session the entry belongs to.
 * @returns the package path, and whether it belongs to the shared pool.
 */
function remapSessionEntry(entry: SessionLogZipEntry, sessionId: string): { readonly path: string; readonly pool: boolean } {
  if (entry.path === SESSION_LOG_FILENAME) return { path: shareSessionLogPath(sessionId), pool: false }
  if (entry.path === UPSTREAM_MISSING_ATTACHMENTS) {
    return { path: shareMissingAttachmentsPath(sessionId), pool: false }
  }
  return { path: entry.path, pool: true }
}

/** The session ids the snapshot forest indexes: every session node that is not a tombstone. */
function indexedSessions(forest: readonly LineageTree[]): string[] {
  const ids = new Set<string>()
  for (const tree of forest) {
    for (const node of tree.nodes) {
      if (node.kind !== 'session' || node.tombstone === true) continue
      ids.add(String(node.id))
    }
  }
  return [...ids].sort(compare)
}

/** One entry's bytes, materialized from whichever form the session-log helper produced. */
async function bytesOf(entry: SessionLogZipEntry): Promise<Uint8Array> {
  if ('content' in entry) return new TextEncoder().encode(entry.content)
  if ('data' in entry) return entry.data
  const chunks: Uint8Array[] = []
  for await (const chunk of entry.chunks) chunks.push(chunk)
  return concat(chunks)
}

/** The shared content-addressed pool, which refuses two byte strings for one path. */
class EntryPool {
  private readonly entries = new Map<string, Uint8Array>()

  /**
   * Add one pooled entry.
   * @param path - content-addressed package path.
   * @param bytes - the entry's bytes.
   * @throws {ShareExportError} when that path already holds different bytes.
   */
  async add(path: string, bytes: Uint8Array): Promise<void> {
    if (!isShareEntryPath(path)) throw new ShareExportError('archive', `"${path}" is not a package path`)
    const existing = this.entries.get(path)
    if (existing === undefined) {
      if (this.entries.size >= SHARE_MAX_ENTRIES) {
        throw new ShareExportError('too-many-entries', `one package carries at most ${String(SHARE_MAX_ENTRIES)} entries`)
      }
      this.entries.set(path, bytes)
      return
    }
    if (!sameBytes(existing, bytes)) {
      throw new ShareExportError(
        'divergent-content',
        `content-addressed path "${path}" received two different byte strings`,
      )
    }
  }

  /** The pooled entries in path order. */
  sorted(): SharePackageEntry[] {
    return [...this.entries.entries()]
      .map(([path, bytes]) => ({ path, bytes }))
      .sort((left, right) => compare(left.path, right.path))
  }
}

/** Compress one package's entries into ZIP bytes. */
function archive(entries: readonly SharePackageEntry[], signal: AbortSignal | undefined): Uint8Array {
  const chunks: Uint8Array[] = []
  let failure: Error | undefined
  const zip = new Zip((error, chunk) => {
    if (error !== null) {
      failure = error
      return
    }
    chunks.push(chunk)
  })
  for (const entry of entries) {
    signal?.throwIfAborted()
    const file = new ZipDeflate(entry.path, { level: COMPRESSION_LEVEL })
    zip.add(file)
    file.push(entry.bytes, true)
  }
  zip.end()
  if (failure !== undefined) throw new ShareExportError('archive', `compressing the package failed: ${failure.message}`)
  return concat(chunks)
}

function encode(path: string, text: string): SharePackageEntry {
  return { path, bytes: new TextEncoder().encode(text) }
}

function sortByPath(entries: readonly SharePackageEntry[]): SharePackageEntry[] {
  return [...entries].sort((left, right) => compare(left.path, right.path))
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) return false
  for (const [index, byte] of left.entries()) {
    if (right[index] !== byte) return false
  }
  return true
}

function concat(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return merged
}

function basename(path: string): string {
  const separator = path.lastIndexOf('/')
  return separator === -1 ? path : path.slice(separator + 1)
}

function compare(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
