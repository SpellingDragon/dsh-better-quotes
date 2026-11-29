/**
 * Content sources: what the reading view asks for content, and the one implementation it ships with.
 *
 * A source is a strategy over the parts that vary by origin — acquisition (`load`), identity
 * (`identity`), the format it produces, and whether a quote must persist a snapshot beside it. What does
 * not vary stays outside the strategy: an anchor is a TextQuoteSelector over the rendered projection
 * (D7), a quote-fork is an empty session plus one first message (D6/D12), and a selection is measured by
 * the reading view's own DOM walk. A second source exists — a web page — so this seam is not speculative;
 * it is what makes a web adapter a registration rather than a second reading view.
 *
 * The format a source produces is answered by the load, not declared separately: a local document's
 * format is settled by the file itself (a `%PDF` header is a PDF whatever the name says), and reporting
 * it twice would let a declaration disagree with the bytes that were read.
 * @module src/client/content-source/content-source
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { contentHash as hashSourceText } from '../../lineage/anchor.ts'
import type { RootDocumentId } from '../../lineage/types.ts'
import type { PdfContentPage } from '../pdf/pdf-content.ts'
import { loadReadingContent, type DocumentByteRead } from '../reading/load-content.ts'
import { DocumentReadError, type DocumentPageRead } from '../reading/load-document.ts'
import { contentRootId, type ContentAddress } from './content-address.ts'

/** How a source's content is rendered; the reading view picks its renderer from this. */
export type ContentFormat = 'markdown' | 'text' | 'html' | 'pdf'

/** One loaded content, in the two bases the reading view keeps apart (D7/A1). */
export interface LoadedContent {
  /** Source text: the file's lines, a PDF's extracted page text, or a snapshot's text. */
  readonly text: string
  /** Version the acquisition agreed on; `''` when the origin carries none. */
  readonly version: string
  /** Format to render; the source settles it from what it actually read. */
  readonly format: ContentFormat
  /** `contentHash` of `text`, never of the rendered projection. */
  readonly contentHash: string
  /** Host-resolved absolute path for a local document; absent for origins with no host path (a web URL). */
  readonly absolutePath?: string
  /** PDF pages, present only for a PDF. */
  readonly pages?: readonly PdfContentPage[]
}

/** Which origins one reading view can draw content from. */
export interface ContentSource {
  /** Address kind this source answers for. */
  readonly kind: ContentAddress['kind']
  /**
   * Whether a quote from this source must persist a content snapshot beside it. A local file is
   * durable where it is; a web page can change or disappear, so its quote keeps what it quoted.
   */
  readonly snapshotPolicy: 'none' | 'persist'
  /**
   * Identity of the lineage tree the address belongs to.
   * @param address - an address of this source's kind.
   * @returns the tree key.
   */
  identity(address: ContentAddress): RootDocumentId
  /**
   * Acquire one content.
   * @param address - an address of this source's kind.
   * @param signal - caller cancellation; a cancelled acquisition returns nothing.
   * @returns the loaded content with its format and source hash.
   */
  load(address: ContentAddress, signal?: AbortSignal): Promise<LoadedContent>
}

/** A content address no registered source answers for. */
export class ContentSourceUnavailableError extends Error {
  readonly code = 'content-source-unavailable'

  /**
   * @param kind - the address kind nothing was registered for.
   */
  constructor(readonly kind: ContentAddress['kind']) {
    super(`no content source is registered for a ${kind} address`)
    this.name = 'ContentSourceUnavailableError'
  }
}

/** Extensions the reading view renders as markdown rather than as plain text. */
const MARKDOWN_EXTENSIONS = ['.md', '.markdown', '.mdx']

/**
 * The format a local document's name claims.
 *
 * Only the name can answer before the file is read; the load refines it when the bytes say PDF.
 * @param path - the document's path.
 * @returns `'markdown'` for a markdown extension, `'text'` otherwise.
 */
export function formatOfPath(path: string): 'markdown' | 'text' {
  const lowered = path.toLowerCase()
  return MARKDOWN_EXTENSIONS.some(extension => lowered.endsWith(extension)) ? 'markdown' : 'text'
}

/** What a local source acquires through: the reading view's readers and its current session. */
export interface LocalFileReads {
  /** Paged text reader, normally `ctx.remote.workspaceFiles.read` bound. */
  readonly readPage: DocumentPageRead
  /** Windowed byte reader, normally `ctx.remote.workspaceFiles.readBytes` bound. */
  readonly readBytes: DocumentByteRead
  /** Session whose workspace root resolves a relative path; resolved per load, not at construction. */
  sessionId(): SessionId | undefined
}

/**
 * Build the local file source: the first content source, and the only one that ships.
 *
 * Acquisition is the shipped document read unchanged — paged text to eof, PDF by header, version
 * agreement, size caps, cancellation, and transport failures passed through. What the strategy adds is
 * that the reading view reaches it through `ContentSource` instead of calling the workspace-file Remote
 * itself, so a second origin can join without touching the reading view.
 * @param reads - readers and the session resolving relative paths.
 * @returns the local file content source.
 */
export function createLocalFileContentSource(reads: LocalFileReads): ContentSource {
  return {
    kind: 'document',
    snapshotPolicy: 'none',
    identity: address => contentRootId(address),
    async load(address, signal) {
      if (address.kind !== 'document') {
        throw new DocumentReadError('read-failed', `a local file source cannot load a ${address.kind} address`)
      }
      const sessionId = reads.sessionId()
      if (sessionId === undefined) {
        throw new DocumentReadError('read-failed', 'reading a local file needs a session identity')
      }
      const document = await loadReadingContent(
        { readPage: reads.readPage, readBytes: reads.readBytes },
        { sessionId, path: address.path },
        signal,
      )
      return {
        text: document.text,
        version: document.version,
        format: document.pages === undefined ? formatOfPath(address.path) : 'pdf',
        contentHash: await hashSourceText(document.text),
        absolutePath: document.absolutePath,
        ...(document.pages === undefined ? {} : { pages: document.pages }),
      }
    },
  }
}

/**
 * Resolve the source one address is loaded through.
 *
 * A missing source fails loud: the reading view reports that the origin is unavailable rather than
 * reading the address some other way or rendering an empty document.
 * @param sources - every registered source.
 * @param address - the address to load.
 * @returns the source answering for that address kind.
 * @throws {ContentSourceUnavailableError} when nothing is registered for the kind.
 */
export function sourceFor(sources: readonly ContentSource[], address: ContentAddress): ContentSource {
  const source = sources.find(candidate => candidate.kind === address.kind)
  if (source === undefined) throw new ContentSourceUnavailableError(address.kind)
  return source
}
