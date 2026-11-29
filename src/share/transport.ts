/**
 * Frozen transport and package constants of the share package.
 *
 * Browser-safe by design: the Host route and the browser viewer read the same numbers and names, so a
 * package written by one side is readable by the other without a second declaration. No runtime logic
 * lives here — only the values both faces have to agree on.
 * @module src/share/transport
 */

/** Absolute Host path the share route registers on the shared API channel. */
export const LINEAGE_SHARE_EXPORT_PATH = '/api/better-quotes.lineage-share'

/** Document-relative form of {@link LINEAGE_SHARE_EXPORT_PATH}, the href the browser anchor downloads. */
export const LINEAGE_SHARE_ROUTE = 'api/better-quotes.lineage-share'

/** Frozen download filename the route and the browser anchor agree on. */
export const SHARE_PACKAGE_FILENAME = 'better-quotes-lineage-share.zip'

/** Package-root entry carrying the version 1 index. */
export const SHARE_MANIFEST_FILENAME = 'manifest.json'

/** Package-root entry carrying the lineage snapshot YAML. */
export const SHARE_SNAPSHOT_FILENAME = 'lineage-snapshot.yaml'

/** Directory of packaged source documents. */
export const SHARE_DOCUMENTS_DIRECTORY = 'documents'

/** Directory of packaged session transcripts, one subdirectory per indexed session. */
export const SHARE_SESSIONS_DIRECTORY = 'sessions'

/** `kind` field every share manifest carries. */
export const SHARE_PACKAGE_KIND = 'better-quotes-lineage-share'

/** Manifest and snapshot generation this module reads and writes. */
export const SHARE_PACKAGE_VERSION = 1

/** Largest compressed package the viewer accepts; beyond it the package is `too-large`. */
export const SHARE_MAX_COMPRESSED_BYTES = 64 * 1024 * 1024

/** Largest total uncompressed byte count the viewer accepts across every entry. */
export const SHARE_MAX_EXTRACTED_BYTES = 256 * 1024 * 1024

/** Largest single source document the export packages; a bigger file is reported `unreadable`. */
export const SHARE_DOCUMENT_MAX_BYTES = 4 * 1024 * 1024

/** Archived name of a session's own log, re-mapped under {@link SHARE_SESSIONS_DIRECTORY}. */
export const SHARE_LOG_FILENAME = 'session.v4.jsonl'

/** Archived notice listing attachments one session log referenced but the package could not carry. */
export const SHARE_MISSING_ATTACHMENTS_FILENAME = 'attachments-missing.txt'

/** Media pool directory of the package root. */
export const SHARE_MEDIA_DIRECTORY = 'media'

/** File pool directory of the package root. */
export const SHARE_FILES_DIRECTORY = 'files'

/**
 * Whether a value is a package-relative entry path.
 *
 * Every manifest path is joined onto the package root by the viewer, so an absolute path, a drive
 * prefix, a backslash separator, or a `.`/`..` segment would leave the package: those are rejected
 * instead of normalized.
 * @param path - candidate entry path.
 * @returns whether the path stays inside the package root.
 */
export function isShareEntryPath(path: unknown): path is string {
  if (typeof path !== 'string' || path === '') return false
  if (path.startsWith('/') || path.includes('\\') || path.includes(':')) return false
  return path.split('/').every(segment => segment !== '' && segment !== '.' && segment !== '..')
}

/**
 * The package path of one session's transcript.
 * @param sessionId - source-machine session id, an opaque label in the package.
 * @returns the entry path under the sessions directory.
 */
export function shareSessionLogPath(sessionId: string): string {
  return `${SHARE_SESSIONS_DIRECTORY}/${safeSegment(sessionId)}/${SHARE_LOG_FILENAME}`
}

/**
 * The package path of one session's missing-attachment notice.
 * @param sessionId - source-machine session id.
 * @returns the entry path beside that session's transcript.
 */
export function shareMissingAttachmentsPath(sessionId: string): string {
  return `${SHARE_SESSIONS_DIRECTORY}/${safeSegment(sessionId)}/${SHARE_MISSING_ATTACHMENTS_FILENAME}`
}

/**
 * One filesystem-safe path segment from an untrusted id.
 * @param value - raw id or document name.
 * @returns the id with every character outside `[A-Za-z0-9_-]` replaced by `_`.
 */
export function safeSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/gu, '_')
}

/**
 * One safe entry filename, keeping the extension a reader recognizes.
 * @param name - raw document name.
 * @returns the name with path separators and control characters replaced, or `document` when nothing usable remains.
 */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]/gu, '_')
  return cleaned === '' || cleaned === '.' || cleaned === '..' ? 'document' : cleaned
}
