/**
 * The short name a document is known by in chrome: a file's name, or a URL's host.
 * @module src/client/document-title
 */

/**
 * Read the short display name of one document address.
 * @param path - local path or http(s) URL, as an entry spelled it.
 * @returns the file name, the URL host, or the whole spelling when neither applies.
 */
export function documentName(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    try { return new URL(path).host } catch { return path }
  }
  const trimmed = path.replace(/[\\/]+$/, '')
  const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  return cut < 0 ? trimmed : trimmed.slice(cut + 1)
}
