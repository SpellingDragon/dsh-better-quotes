/**
 * Web fragment anchoring: a TextQuoteSelector over the page the reader saw, plus the snapshot that keeps
 * it quotable.
 *
 * The anchor is the shipped document anchor, unchanged: `exact` / `prefix` / `suffix` / `offsetHint`
 * describe the **rendered projection** the reading view showed, and re-anchoring is exact-match first,
 * then surrounding context. None of that is web-specific, and re-deriving it here would be a second
 * anchor semantics beside the shipped one.
 *
 * What is web-specific is the snapshot obligation and the failure mode. A page that no longer answers, or
 * answers with text the quote is no longer in, is `stale`: the relationship survives with an unknown
 * position, and nothing is guessed. The snapshot is deliberately not a re-anchoring fallback — locating a
 * quote in a kept copy would point at a page that no longer exists, which is worse than reporting the
 * position unknown.
 * @module src/client/web/web-anchoring
 */
import {
  captureDocumentAnchor,
  reanchorDocument,
  type AnchorLocation,
} from '../../lineage/anchor.ts'
import type { DocumentAnchor, WebSource } from '../../lineage/types.ts'
import { normalizeUrl, type ContentAddress } from '../content-source/content-address.ts'
import type { ContentSource } from '../content-source/content-source.ts'
import { createWebSnapshot, type WebSnapshot } from './web-snapshot.ts'

/** One fragment the reader selected in a web page's rendered projection. */
export interface WebFragmentCapture {
  /** The page the fragment was selected in. */
  readonly address: ContentAddress
  /** Page source the projection was rendered from; hashed at quote time. */
  readonly sourceText: string
  /** The rendered projection the selection was measured in. */
  readonly renderedText: string
  /** Inclusive character offset of the fragment in `renderedText`. */
  readonly start: number
  /** Exclusive character offset of the fragment in `renderedText`. */
  readonly end: number
}

/** The lineage facts one web quote records. */
export interface CapturedWebFragment {
  /** Source identity carried in the quote's lineage metadata. */
  readonly source: WebSource
  /** Anchor over the rendered projection. */
  readonly anchor: DocumentAnchor
  /** The quote-time snapshot this quote keeps. */
  readonly snapshot: WebSnapshot
}

/**
 * Re-open a page for re-anchoring: fetch and render it again.
 * @returns the page's current rendered projection.
 * @throws when the page cannot be fetched or rendered; the caller reports `stale`.
 */
export type WebReopen = () => Promise<{ readonly renderedText: string }>

/**
 * Capture a web fragment quote: the anchor over the projection, and the snapshot the quote keeps.
 *
 * The source arrives as the registry holds it, so its kind and snapshot policy are checked rather than
 * assumed: a source that does not keep snapshots would produce a quote whose text is lost as soon as the
 * page changes, and a local file source would hash the wrong basis.
 * @param source - the content source the fragment came from.
 * @param capture - the page, its source text, and the selection in the rendered projection.
 * @returns the source identity, the anchor, and the snapshot.
 * @throws {TypeError} when the source is not a snapshot-keeping web source.
 * @throws {ContentAddressError} when the address is not a web address or its URL is not `http(s)`.
 * @throws {RangeError} when the selection is empty or outside the rendered projection.
 */
export async function captureWebFragment(
  source: ContentSource,
  capture: WebFragmentCapture,
): Promise<CapturedWebFragment> {
  if (source.kind !== 'web') throw new TypeError('a web quote needs a web content source')
  if (source.snapshotPolicy !== 'persist') {
    throw new TypeError('a web quote needs a content source that persists a snapshot')
  }
  if (capture.address.kind !== 'web') {
    throw new TypeError('a web fragment needs a web address')
  }
  const snapshot = await createWebSnapshot(capture.address.url, capture.sourceText)
  return {
    source: {
      kind: 'web',
      url: normalizeUrl(capture.address.url),
      contentHash: snapshot.contentHash,
      snapshotRef: snapshot.snapshotRef,
    },
    anchor: captureDocumentAnchor(capture.renderedText, capture.start, capture.end),
    snapshot,
  }
}

/**
 * Locate a web anchor in the page as it is now.
 *
 * Re-anchoring needs the page re-rendered, so it is live-first: a page that answers is searched with the
 * shipped document re-anchor, and a page that does not answer is `stale`. A page that answers with text
 * the quote is no longer in is `stale` too — never a nearest-guess position.
 * @param anchor - the anchor captured with the quote.
 * @param reopen - re-fetches and re-renders the page.
 * @returns the located offset, or the reason the position is unknown.
 */
export async function reanchorWebFragment(anchor: DocumentAnchor, reopen: WebReopen): Promise<AnchorLocation> {
  let reopened: { readonly renderedText: string }
  try {
    reopened = await reopen()
  } catch {
    return { kind: 'stale', reason: 'no-match' }
  }
  return reanchorDocument(anchor, reopened.renderedText)
}
