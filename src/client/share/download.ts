/**
 * Browser download of the share package: one anchor at the frozen route, saved under the frozen name.
 *
 * The route streams the archive, so the browser's own download is the transport — no in-page buffer, no
 * second artifact on the Host. The href is document-relative, the same form the session-log export's client
 * uses for its own archive.
 * @module src/client/share/download
 */
import { LINEAGE_SHARE_ROUTE, SHARE_PACKAGE_FILENAME } from '../../share/transport.ts'

/**
 * Download the share package the Host route serves.
 * @param ownerDocument - document the anchor is created in; the browser's own by default.
 */
export function downloadSharePackage(ownerDocument: Document = document): void {
  const anchor = ownerDocument.createElement('a')
  anchor.href = LINEAGE_SHARE_ROUTE
  anchor.download = SHARE_PACKAGE_FILENAME
  anchor.rel = 'noopener'
  ownerDocument.body.append(anchor)
  anchor.click()
  anchor.remove()
}
