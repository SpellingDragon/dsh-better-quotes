/**
 * Dropped-path resolution: which document address a drag-and-drop gesture carries.
 *
 * A drop advertises its payload by format. A file manager's drag offers `text/uri-list` with a `file:`
 * URI, and a path dragged out of another application offers it as plain text; those two name a document
 * this plugin can read. Anything else — bytes dragged out of a browser page, a text selection, an HTTP
 * link — names no address, so it resolves to nothing and the reader stays where they were: fetching a URL
 * is 04-web's acquisition path, and taking content with no path would mean inventing an address.
 *
 * Pure: the payload is read through the two methods a `DataTransfer` exposes, so no DOM is touched and no
 * event is consumed here.
 * @module src/client/reading/drop-path
 */

/** A drag payload, read through the two members a `DataTransfer` exposes. */
export interface DropPayload {
  /** Formats the drag advertises, in the browser's own spelling. */
  readonly types: readonly string[]
  /**
   * Read one advertised format.
   * @param format - format to read.
   * @returns the payload text, or `''` when the drag carries nothing in that format.
   */
  getData(format: string): string
}

/** Formats that can carry a document address. */
const PATH_FORMATS = ['text/uri-list', 'text/plain'] as const

/** Text that begins an absolute path: a POSIX root, a Windows drive, or a UNC share. */
const ABSOLUTE_PATH = /^(?:\/|\\\\|[A-Za-z]:[\\/])/

/** Control characters; no addressable document path contains one. */
const CONTROL_CHARACTER = /[\u0000-\u001f]/

/**
 * Whether a drag advertises something a path can be read from.
 *
 * Only the format list is consulted, because a `dragover` event runs in protected mode and withholds the
 * data itself. This decides whether the reading view accepts the gesture; {@link droppedPath} decides
 * what the accepted drop carries.
 * @param payload - the drag payload, or null when the event carries none.
 * @returns whether the view should accept this drag.
 */
export function dropsPath(payload: DropPayload | null): boolean {
  if (payload === null) return false
  return payload.types.some(type => PATH_FORMATS.some(format => type.toLowerCase() === format))
}

/**
 * The document path a drop carries.
 * @param payload - the drag payload, or null when the event carries none.
 * @returns the path to open, or undefined when the drop names no file.
 */
export function droppedPath(payload: DropPayload | null): string | undefined {
  if (payload === null) return undefined
  const listed = textOf(payload, 'text/uri-list')
  const fromUri = listed === undefined ? undefined : firstFileUri(listed)
  if (fromUri !== undefined) return fromUri
  const typed = textOf(payload, 'text/plain')
  if (typed === undefined) return undefined
  const text = typed.trim()
  if (!ABSOLUTE_PATH.test(text) || CONTROL_CHARACTER.test(text)) return undefined
  return text
}

/**
 * Read one advertised format's text.
 * @param payload - the drag payload.
 * @param format - format to read.
 * @returns the text, or undefined when the format is not advertised or carries nothing.
 */
function textOf(payload: DropPayload, format: string): string | undefined {
  if (!payload.types.some(type => type.toLowerCase() === format)) return undefined
  const text = payload.getData(format)
  return text === '' ? undefined : text
}

/**
 * The first `file:` URI of a URI list, as a path.
 *
 * A URI list is newline separated and permits `#` comment lines, so the entries are walked in order and
 * the first one naming a local file wins; a list of links alone names no document.
 * @param list - the `text/uri-list` payload.
 * @returns the path of the first local file, or undefined when the list holds none.
 */
function firstFileUri(list: string): string | undefined {
  for (const line of list.split(/\r?\n/)) {
    const entry = line.trim()
    if (entry === '' || entry.startsWith('#')) continue
    const path = fileUriPath(entry)
    if (path !== undefined) return path
  }
  return undefined
}

/**
 * The path one `file:` URI names.
 * @param uri - one URI list entry.
 * @returns the decoded path, or undefined when the entry is not a readable local file address.
 */
function fileUriPath(uri: string): string | undefined {
  let parsed: URL
  try {
    parsed = new URL(uri)
  } catch {
    return undefined
  }
  if (parsed.protocol !== 'file:') return undefined
  let path: string
  try {
    path = decodeURIComponent(parsed.pathname)
  } catch {
    // A malformed escape names no path: the URI is unreadable rather than merely unusual.
    return undefined
  }
  if (path === '' || CONTROL_CHARACTER.test(path)) return undefined
  // A file URI with a host names a network share: file://server/share/notes.md.
  if (parsed.hostname !== '') return `//${parsed.hostname}${path}`
  // A Windows file URI carries its drive as the first path segment: file:///C:/notes.md.
  return path.replace(/^\/(?=[A-Za-z]:[\\/])/, '')
}
