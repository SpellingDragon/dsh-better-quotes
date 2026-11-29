/**
 * The snapshot a web quote keeps: what was quoted, hashed at quote time.
 *
 * A page is not durable the way a file is. It is edited, it moves, it disappears, and a lineage edge
 * whose source is gone would lose the very text it is about. So a web quote keeps the source text it
 * quoted, and the identity basis is the hash of that kept text — never of the live page, which differs on
 * every load and could not serve as an identity at all.
 *
 * The snapshot is a derivative of the quote, not a second truth: the quote and its anchor live in the
 * child session's first message, and the snapshot only keeps the text that message refers to. Where the
 * bytes are stored is the lineage registry's storage domain, and its write channel belongs to the web
 * adapter: this module decides what a snapshot is and how it is addressed, not where it lands.
 * @module src/client/web/web-snapshot
 */
import { contentHash as hashSourceText } from '../../lineage/anchor.ts'
import { normalizeUrl } from '../content-source/content-address.ts'

/** One quote-time snapshot of a web page. */
export interface WebSnapshot {
  /** Normalized URL of the page that was quoted. */
  readonly url: string
  /** Source text captured at quote time: the page's rendered-projection source, not the live page. */
  readonly sourceText: string
  /** `contentHash` of {@link sourceText}; the identity basis a quote records. */
  readonly contentHash: string
  /** Reference the quote's lineage metadata carries, naming this snapshot in storage. */
  readonly snapshotRef: string
}

/** Reference prefix a stored web snapshot is addressed by. */
const SNAPSHOT_REF_PREFIX = 'web-snapshot:'

/**
 * Capture the snapshot a web quote keeps.
 * @param url - the page's URL, in any spelling.
 * @param sourceText - the page source the quote was captured from.
 * @returns the snapshot with its normalized URL, source hash, and storage reference.
 * @throws {ContentAddressError} when the URL is not an `http(s)` URL.
 * @throws when the runtime exposes no SubtleCrypto implementation.
 */
export async function createWebSnapshot(url: string, sourceText: string): Promise<WebSnapshot> {
  const normalized = normalizeUrl(url)
  const contentHash = await hashSourceText(sourceText)
  return { url: normalized, sourceText, contentHash, snapshotRef: `${SNAPSHOT_REF_PREFIX}${contentHash}` }
}
