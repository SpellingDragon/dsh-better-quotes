/**
 * Content addresses: what a reader can ask the reading view to show, and the identity a web address
 * carries.
 *
 * One address names one content source. A local path is the shipped case; an `http(s)` URL names a web
 * page. The discrimination is the only thing this module decides — reachability belongs to the source's
 * `load`, so an address is never probed here.
 *
 * An address that spells another scheme is refused rather than read as a path: `file:`/`ftp:`/
 * `javascript:` would otherwise be handed to the workspace-file read as a relative path, and a silent
 * read of the wrong thing is worse than a reported refusal. A Windows drive letter (`C:\…`) is the one
 * scheme-shaped spelling that is a path, so it is tested before the scheme.
 * @module src/client/content-source/content-address
 */
import { documentRootId } from '../../lineage/anchor.ts'
import { RootDocumentId } from '../../lineage/types.ts'

/** Where reading content comes from. */
export type ContentAddress =
  | { readonly kind: 'document'; readonly path: string }
  | { readonly kind: 'web'; readonly url: string }

/** Why a spelling is not a content address. */
export type ContentAddressFailure = 'empty' | 'unsupported-scheme' | 'invalid-url'

/** A spelling the reading view cannot address; the reader is told instead of shown an empty view. */
export class ContentAddressError extends Error {
  readonly code: ContentAddressFailure

  /**
   * @param code - which failure this is.
   * @param message - diagnostic naming the spelling that was refused.
   */
  constructor(code: ContentAddressFailure, message: string) {
    super(message)
    this.name = 'ContentAddressError'
    this.code = code
  }
}

/** A leading URI scheme, as RFC 3986 spells one. */
const SCHEME = /^([A-Za-z][A-Za-z0-9+.-]*):/u

/** A Windows drive-qualified path: a scheme-shaped spelling that addresses a local file. */
const WINDOWS_DRIVE = /^[A-Za-z]:[\\/]/u

/**
 * Decide which content source a reader's spelling addresses.
 * @param raw - what the reader typed, pasted, or an entry supplied.
 * @returns the web address for an `http(s)` URL, or the local path every other spelling names.
 * @throws {ContentAddressError} when the spelling is empty or carries another scheme.
 */
export function parseContentAddress(raw: string): ContentAddress {
  const text = raw.trim()
  if (text === '') throw new ContentAddressError('empty', 'a content address needs a path or a URL')
  if (WINDOWS_DRIVE.test(text)) return { kind: 'document', path: text }
  const scheme = SCHEME.exec(text)?.[1]?.toLowerCase()
  if (scheme === undefined) return { kind: 'document', path: text }
  if (scheme === 'http' || scheme === 'https') return { kind: 'web', url: text }
  throw new ContentAddressError('unsupported-scheme', `the reading view cannot open a "${scheme}:" address`)
}

/**
 * The canonical spelling of a web address, which is also its identity.
 *
 * Built with the standard `URL` API rather than parsed by hand: the scheme and host are lowercased, a
 * default port disappears, and the fragment is dropped because it names no separate page. The query is
 * kept verbatim and order-preserving — the query is part of the page's identity, so two query strings
 * are two web documents.
 * @param raw - a URL in any spelling.
 * @returns the normalized URL.
 * @throws {ContentAddressError} when the spelling is not a URL or is not `http(s)`.
 */
export function normalizeUrl(raw: string): string {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new ContentAddressError('invalid-url', `${raw} is not a URL`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ContentAddressError('unsupported-scheme', `the reading view cannot open a "${url.protocol}" address`)
  }
  url.hash = ''
  return url.href
}

/**
 * Identity of the lineage tree an address belongs to.
 *
 * A local file is keyed by its normalized path; a web page is keyed by its normalized URL. A different
 * URL is a different web document, exactly as a renamed file is a different local document.
 * @param address - the content address.
 * @returns the root document id of that address's tree.
 * @throws {ContentAddressError} when a web address is not a URL.
 */
export function contentRootId(address: ContentAddress): RootDocumentId {
  return address.kind === 'document' ? documentRootId(address.path) : RootDocumentId(normalizeUrl(address.url))
}

/**
 * The address as a reader sees it.
 * @param address - the content address.
 * @returns the local path, or the URL as it was spelled.
 */
export function contentAddressText(address: ContentAddress): string {
  return address.kind === 'document' ? address.path : address.url
}
