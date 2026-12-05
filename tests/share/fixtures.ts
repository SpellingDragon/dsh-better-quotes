/**
 * Share-package fixtures: a lineage forest, the Host services one export reads, and ZIP readers.
 *
 * Only the dsh boundary is stubbed — persistence handles, the attachment store, the filesystem, and the
 * live-session store — while the lineage snapshot generator, the session-log-export helpers, the package
 * assembler, and the client parse pipeline all run for real. The services are cast to the exported types
 * because the real ones are abstract classes: a stub records what one export asked for, and nothing else
 * about them is used.
 * @module tests/share/fixtures
 */
import { AttachmentId, type FileAttachmentRef, type ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { SessionPersistenceNotFoundError } from '@deepseek-ai/dsh-session-persistence'
import { serializeSessionLog } from '@deepseek-ai/dsh-session-log-export'
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate'
import type { ShareDocumentReadHost, ShareExportHost, ShareForestSource } from '../../src/share/export.ts'
import { formatLineageMetadata } from '../../src/lineage/metadata.ts'
import { RootDocumentId, NodeId, type LineageMetadata, type LineageTree } from '../../src/lineage/types.ts'

/** Root document of the first fixture tree. */
export const NOTES_PATH = '/docs/notes.md'

/** Root document of the second fixture tree. */
export const OTHER_PATH = '/docs/other.md'

/** Session the first tree forks from its document root. */
export const FIRST_SESSION = 'child-1'

/** Second session of the first tree, deleted: it lists as a tombstone and is not indexed. */
export const TOMBSTONE_SESSION = 'child-2'

/** Session of the second tree. */
export const SECOND_SESSION = 'child-9'

/** Source-machine facts the exported transcript header must keep verbatim. */
export const SOURCE_HEADER = { cwd: '/source/machine/workspace', agentPreset: 'codewright' }

/** One shareable image: content addressed, so the same id always maps to the same pool path. */
export const IMAGE_ID = 'a'.repeat(64)

/** One document-backed lineage metadata, as a quote-fork's first message carries it. */
export function documentMetadata(path: string, quote: string): LineageMetadata {
  return {
    source: { kind: 'document', documentPath: path, contentHash: 'captured-hash' },
    anchor: { exact: quote, prefix: '', suffix: '', offsetHint: 0 },
    parentChain: [{ kind: 'document', id: path }],
    quote,
  }
}

/**
 * Build the fixture forest: two trees, one tombstoned session, and one quote-fork per tree.
 * @returns the trees as a registry holds them.
 */
export function createForest(): LineageTree[] {
  const notes = RootDocumentId(NOTES_PATH)
  const other = RootDocumentId(OTHER_PATH)
  const edge = (child: string, parent: string, root: RootDocumentId, quote: string, createdAt: string) => ({
    childSessionId: child,
    rootDocumentId: root,
    parentNode: { kind: 'document' as const, id: NodeId(parent) },
    quote,
    anchor: { exact: quote, prefix: '', suffix: '', offsetHint: 0 },
    createdAt,
  })
  return [
    {
      root: { kind: 'document', id: notes, path: NOTES_PATH, contentHash: 'captured-hash' },
      nodes: [
        { id: NodeId(NOTES_PATH), kind: 'document' },
        { id: NodeId(FIRST_SESSION), kind: 'session', title: 'First child' },
        { id: NodeId(TOMBSTONE_SESSION), kind: 'session', tombstone: true },
      ],
      edges: [edge(FIRST_SESSION, NOTES_PATH, notes, 'first quote', '2026-01-01T00:00:00.000Z')],
    },
    {
      root: { kind: 'document', id: other, path: OTHER_PATH },
      nodes: [
        { id: NodeId(OTHER_PATH), kind: 'document' },
        { id: NodeId(SECOND_SESSION), kind: 'session' },
      ],
      edges: [edge(SECOND_SESSION, OTHER_PATH, other, 'other quote', '2026-01-02T00:00:00.000Z')],
    },
  ]
}

/** The document texts the fixture filesystem serves. */
export const DOCUMENT_TEXTS: Readonly<Record<string, string>> = {
  [NOTES_PATH]: '# Notes\n\nThe first quote lives here.\n',
  [OTHER_PATH]: '# Other\n\nThe other quote lives here.\n',
}

/** One persisted session log the fixture persistence serves. */
export interface FixtureLog {
  readonly header: Record<string, unknown>
  readonly events: readonly Record<string, unknown>[]
}

/**
 * Build the persisted log of one fixture session.
 * @param id - session id.
 * @param options - header overrides and the events the log holds.
 * @returns the log the persistence stub serves.
 */
export function fixtureLog(id: string, options: {
  readonly events?: readonly Record<string, unknown>[]
  readonly header?: Record<string, unknown>
} = {}): FixtureLog {
  return {
    header: {
      version: 4,
      id,
      createdAt: '2026-01-01T00:00:00.000Z',
      isSeeded: false,
      delegationDepth: 0,
      ...SOURCE_HEADER,
      ...options.header,
    },
    events: options.events ?? [userMessage(documentMetadata(NOTES_PATH, 'first quote'))],
  }
}

/**
 * One `user/message` event carrying a lineage envelope, as a quote-fork child's log holds it.
 * @param metadata - the lineage metadata the message carries.
 * @returns the logged event.
 */
export function userMessage(metadata: LineageMetadata): Record<string, unknown> {
  return {
    type: 'user/message',
    seq: 0,
    time: 1_767_225_600_000,
    data: {
      id: 'message-1',
      role: 'user',
      content: [{ type: 'text', text: formatLineageMetadata(metadata) }],
      source: { kind: 'user' },
    },
  }
}

/**
 * One `user/message` event referencing a packaged image.
 * @param attachmentId - content-addressed image id.
 * @returns the logged event.
 */
export function imageMessage(attachmentId: string): Record<string, unknown> {
  return {
    type: 'user/message',
    seq: 1,
    time: 1_767_225_601_000,
    data: {
      id: 'message-2',
      role: 'user',
      content: [{
        type: 'image',
        attachment: {
          attachmentId: AttachmentId(attachmentId),
          mediaType: 'image/png',
          bytes: 3,
          width: 1,
          height: 1,
        },
      }],
      source: { kind: 'user' },
    },
  }
}

/** What the stub Host services recorded while an export ran. */
export interface ExportRecordings {
  /** Session ids whose log was opened, with the access mode asked for. */
  readonly opens: { readonly id: string; readonly access: string }[]
  /** Session ids the flush barrier was asked about. */
  readonly flushes: string[]
  /** Attachment ids whose image was read. */
  readonly images: string[]
  /** Attachment ids whose file stream was opened. */
  readonly files: string[]
  /** Document paths the filesystem resolved. */
  readonly documents: string[]
  /** How many times a session log was appended to; an export must keep this at zero. */
  readonly appends: { count: number }
}

/** Stubbed export host plus the recordings a case asserts on. */
export interface ExportHostStub {
  readonly host: ShareExportHost
  readonly recordings: ExportRecordings
}

/** Controls for the failure paths an export can meet. */
export interface ExportHostOptions {
  /** Sessions whose stored log is absent, as a deleted or never-persisted session is. */
  readonly missingSessions?: readonly string[]
  /**
   * Sessions whose open throws a not-found error from another module graph.
   *
   * The Host and this package can each hold a copy of the persistence package, so a thrown not-found is not
   * an instance of the class this side imports; the export must read the error's name instead.
   */
  readonly foreignMissingSessions?: readonly string[]
  /** Sessions whose stored log is present but fails to read. */
  readonly corruptSessions?: readonly string[]
  /** Document paths the filesystem reports as absent. */
  readonly missingDocuments?: readonly string[]
  /** Document paths whose bytes exceed the export's per-document cap. */
  readonly oversizedDocuments?: readonly string[]
  /** Document paths whose read fails. */
  readonly unreadableDocuments?: readonly string[]
  /** Attachment ids the store cannot read (the reference is gone). */
  readonly missingAttachments?: readonly string[]
  /** Serve two different byte strings for one content-addressed image, as a broken store does. */
  readonly divergentMedia?: boolean
  /** Logs the persistence serves, by session id; defaults to one log per fixture session. */
  readonly logs?: Readonly<Record<string, FixtureLog>>
}

/** The image bytes one attachment id maps to. */
function imageBytes(attachmentId: string, round: number): Uint8Array {
  return new Uint8Array([1 + round, 2, 3, Number.parseInt(attachmentId.slice(0, 1), 16) || 0])
}

/**
 * Build the Host services one export reads.
 * @param options - failure controls; defaults to a complete, readable export.
 * @returns the host and what it recorded.
 */
export function createExportHost(options: ExportHostOptions = {}): ExportHostStub {
  const recordings: ExportRecordings = { opens: [], flushes: [], images: [], files: [], documents: [], appends: { count: 0 } }
  const logs = new Map<string, FixtureLog>(Object.entries(options.logs ?? {
    [FIRST_SESSION]: fixtureLog(FIRST_SESSION),
    [SECOND_SESSION]: fixtureLog(SECOND_SESSION, { events: [userMessage(documentMetadata(OTHER_PATH, 'other quote'))] }),
  }))
  let imageReads = 0

  const persistence = {
    open: async (id: string, access: string) => {
      recordings.opens.push({ id, access })
      if (options.missingSessions?.includes(id) === true) {
        throw new SessionPersistenceNotFoundError(SessionId(id))
      }
      if (options.foreignMissingSessions?.includes(id) === true) {
        throw Object.assign(new Error(`session "${id}" not found`), { name: 'SessionPersistenceNotFoundError' })
      }
      if (options.corruptSessions?.includes(id) === true) throw new Error(`corrupt log for ${id}`)
      const log = logs.get(id)
      if (log === undefined) throw new SessionPersistenceNotFoundError(SessionId(id))
      return {
        header: log.header,
        read: async () => ({ events: log.events }),
        close: async () => undefined,
        append: async () => {
          recordings.appends.count += 1
        },
      }
    },
  }

  const attachments = {
    readImage: async (ref: ImageAttachmentRef) => {
      recordings.images.push(String(ref.attachmentId))
      if (options.missingAttachments?.includes(String(ref.attachmentId)) === true) {
        throw Object.assign(new Error(`attachment ${String(ref.attachmentId)} is gone`), { code: 'ATTACHMENT_NOT_FOUND' })
      }
      const round = options.divergentMedia === true ? imageReads : 0
      imageReads += 1
      return { ref, data: imageBytes(String(ref.attachmentId), round) }
    },
    readFileStream: async function* (ref: FileAttachmentRef) {
      recordings.files.push(String(ref.attachmentId))
      if (options.missingAttachments?.includes(String(ref.attachmentId)) === true) {
        throw Object.assign(new Error(`attachment ${String(ref.attachmentId)} is gone`), { code: 'ATTACHMENT_NOT_FOUND' })
      }
      yield new Uint8Array([7, 7, 7])
    },
  }

  const fs: ShareDocumentReadHost = {
    resolve: async (path: string) => {
      recordings.documents.push(path)
      return { targetKey: path }
    },
    stat: async (target: { readonly targetKey: string }) => {
      if (options.missingDocuments?.includes(target.targetKey) === true) return undefined
      if (options.oversizedDocuments?.includes(target.targetKey) === true) return { type: 'file' as const, size: 64 * 1024 * 1024 }
      return { type: 'file' as const, size: DOCUMENT_TEXTS[target.targetKey]?.length ?? 0 }
    },
    readText: async (target: { readonly targetKey: string }) => {
      if (options.unreadableDocuments?.includes(target.targetKey) === true) throw new Error(`cannot decode ${target.targetKey}`)
      return DOCUMENT_TEXTS[target.targetKey] ?? ''
    },
  }

  const sessions = {
    get: () => undefined,
    flush: async (session: { readonly id: string }) => {
      recordings.flushes.push(String(session.id))
    },
  }

  const host = {
    sessionQuery: { listSessions: async () => [], readSession: async () => ({ events: [] }), traceSession: async () => ({ descendants: [] }) },
    sessionPersistence: persistence,
    attachments,
    sessions,
    fs,
    clock: () => new Date('2026-05-06T07:08:09.000Z'),
  } as unknown as ShareExportHost

  return { host, recordings }
}

/** A forest source that records the captures an export made. */
export interface ForestSourceStub extends ShareForestSource {
  /** Number of `forest()` calls, which one export must keep at one. */
  readonly captures: number[]
}

/**
 * Wrap a forest in the source one export reads.
 * @param forest - the trees to serve.
 * @returns the source, counting its captures.
 */
export function createForestSource(forest: readonly LineageTree[]): ForestSourceStub {
  const captures: number[] = []
  return {
    captures,
    forest: () => {
      captures.push(captures.length + 1)
      return [...forest]
    },
  }
}

/** One ZIP read back into its entries, in archive order. */
export interface UnpackedPackage {
  /** Entry paths in archive order. */
  readonly order: string[]
  /** Entry text by path; binary entries decode as UTF-8 for the assertions that need them. */
  readonly text: (path: string) => string
  /** Entry bytes by path. */
  readonly bytes: (path: string) => Uint8Array
  /** Whether the archive holds an entry. */
  readonly has: (path: string) => boolean
}

/**
 * Read a ZIP back into its entries.
 * @param zip - archive bytes.
 * @returns the entries, with helpers the cases assert through.
 */
export function unpack(zip: Uint8Array): UnpackedPackage {
  const entries = unzipSync(zip)
  const order = Object.keys(entries)
  return {
    order,
    text: (path: string) => {
      const entry = entries[path]
      if (entry === undefined) throw new Error(`the package carries no ${path}`)
      return strFromU8(entry)
    },
    bytes: (path: string) => {
      const entry = entries[path]
      if (entry === undefined) throw new Error(`the package carries no ${path}`)
      return entry
    },
    has: (path: string) => entries[path] !== undefined,
  }
}

/**
 * Build a ZIP from text entries, as the viewer's cases need a hand-made package.
 * @param entries - package path to text.
 * @returns the archive bytes.
 */
export function zipText(entries: Readonly<Record<string, string>>): Uint8Array {
  // `zipSync` recognizes a leaf through its own realm's `Uint8Array`; under jsdom the bytes `strToU8`
  // returns come from another realm, so each entry is copied into this one to stay a file rather than
  // being walked as a folder tree.
  return zipSync(Object.fromEntries(Object.entries(entries).map(([path, text]) => [
    path,
    new Uint8Array(strToU8(text)),
  ])))
}

/**
 * Serialize one fixture log as the canonical JSONL a package carries.
 * @param log - the header and events the session holds.
 * @returns the JSONL text the session-log helper serializes.
 */
export function transcriptText(log: FixtureLog): string {
  // The helper takes the dsh header and event types; the fixture states the same fields without importing
  // the whole session type surface, so one cast bridges the two.
  return serializeSessionLog(
    log.header as unknown as Parameters<typeof serializeSessionLog>[0],
    log.events as unknown as Parameters<typeof serializeSessionLog>[1],
  )
}

/** The session id of the fixture's first indexed session, branded for the helpers. */
export const FIRST_SESSION_ID = SessionId(FIRST_SESSION)
