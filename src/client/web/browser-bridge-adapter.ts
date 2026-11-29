/**
 * The browser-bridge web adapter: a web content source that acquires a page through a browser the reader
 * already has open.
 *
 * The route this plugin ships is the bridge, not a public fetch, because the pages worth quoting are the
 * ones behind a sign-in: the reader's own browser already holds that session, and a fetch from the Host
 * would arrive as an anonymous request. The bridge therefore belongs to the shell that can reach that
 * browser — Chrome started with `--remote-debugging-port` and a dedicated `--user-data-dir`, because a
 * Chrome already running under the reader's normal profile cannot be attached to — and this module takes
 * the bridge as a driver instead of opening a connection: it imports no CDP client, adds no dependency,
 * and cannot reach a browser nobody configured. An entry that has a bridge registers the source it gets
 * back from {@link createBrowserBridgeContentSource} beside the local file source; until one does, a URL
 * is refused at acquisition (`ContentSourceUnavailableError`), which is the shipped state.
 *
 * Acquired content is the page's HTML, and its hash is the hash of that source text, exactly as a local
 * file's hash covers what was read. The rendered projection an anchor is captured over is the reading
 * view's business: a source answers what it acquired, never how it is drawn.
 * @module src/client/web/browser-bridge-adapter
 */
import { contentHash as hashSourceText } from '../../lineage/anchor.ts'
import { normalizeUrl, type ContentAddress } from '../content-source/content-address.ts'
import { webSourceIdentity, type LoadedWebContent, type WebContentSource } from '../content-source/web-content-source.ts'

/** One page as the bridge read it from the reader's browser. */
export interface BrowserBridgePage {
  /** The page's HTML source, as the browser reports the document it has loaded. */
  readonly html: string
}

/** How the adapter reaches the reader's browser. */
export interface BrowserBridgeDriver {
  /**
   * Read the page the browser shows at one address.
   * @param url - the normalized address to open.
   * @param options - caller cancellation; a cancelled read must not resolve a page.
   * @returns the page's HTML.
   */
  read(url: string, options: { readonly signal?: AbortSignal | undefined }): Promise<BrowserBridgePage>
}

/**
 * Build the browser-bridge content source over one driver.
 *
 * `snapshotPolicy: 'persist'` comes from the web contract, not from this adapter: a quote of a page keeps
 * the text it quoted, because the page it came from is free to change or disappear.
 * @param driver - the bridge to the reader's browser.
 * @returns a web content source an entry can register.
 */
export function createBrowserBridgeContentSource(driver: BrowserBridgeDriver): WebContentSource {
  return {
    kind: 'web',
    snapshotPolicy: 'persist',
    identity: address => webSourceIdentity(address),
    async load(address: ContentAddress, signal?: AbortSignal): Promise<LoadedWebContent> {
      if (address.kind !== 'web') {
        throw new TypeError(`a web content source cannot load a ${address.kind} address`)
      }
      // The page is addressed by its normalized URL: the fragment names no separate page, and the query
      // does. A bridge failure propagates as it came — the reader is told which read failed, not handed
      // an empty page.
      const page = await driver.read(normalizeUrl(address.url), { signal })
      return {
        text: page.html,
        version: '',
        format: 'html',
        contentHash: await hashSourceText(page.html),
      }
    },
  }
}
