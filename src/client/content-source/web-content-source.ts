/**
 * The web content source: the contract a web adapter satisfies, and no adapter.
 *
 * A web page reaches the reading view the same way a local file does — one `ContentSource`, one
 * reading view, one selection and anchoring path — and differs in exactly three things: what it
 * acquires (a page rather than a file read), the format it produces (`html`), and the obligation to
 * keep a snapshot of what it quoted, because a page can change or disappear.
 *
 * No runtime adapter is registered here. Which client talks to the browser (a public fetch, or a bridge
 * to the reader's own Chrome) is a separate decision, and an adapter that guessed would be the second
 * reading-view path this seam exists to prevent. Until one is registered, a URL is refused by
 * acquisition: the entry, the address discrimination, and the web anchor contract are all usable, and the
 * adapter joins by being registered.
 * @module src/client/content-source/web-content-source
 */
import type { RootDocumentId } from '../../lineage/types.ts'
import { contentRootId, type ContentAddress } from './content-address.ts'
import type { ContentSource, LoadedContent } from './content-source.ts'

/** A web address, as a web source receives it. */
export type WebContentAddress = Extract<ContentAddress, { kind: 'web' }>

/** Content a web source acquires: rendered from HTML rather than from text. */
export interface LoadedWebContent extends LoadedContent {
  readonly format: 'html'
}

/**
 * A content source for web pages.
 *
 * `snapshotPolicy: 'persist'` is part of the contract rather than an option: a page that changed since
 * the quote would otherwise lose the quoted text, so a web quote always keeps the content it quoted.
 */
export interface WebContentSource extends ContentSource {
  readonly kind: 'web'
  readonly snapshotPolicy: 'persist'
  /**
   * Identity of the page's lineage tree: the normalized URL.
   * @param address - the page's address.
   * @returns the tree key.
   */
  identity(address: ContentAddress): RootDocumentId
  /**
   * Acquire one page.
   * @param address - the page's address.
   * @param signal - caller cancellation; a cancelled acquisition returns nothing.
   * @returns the page content, rendered from HTML.
   */
  load(address: ContentAddress, signal?: AbortSignal): Promise<LoadedWebContent>
}

/**
 * Identity of a web page: its normalized URL.
 * @param address - the page's address.
 * @returns the tree key.
 */
export function webSourceIdentity(address: ContentAddress): RootDocumentId {
  return contentRootId(address)
}
