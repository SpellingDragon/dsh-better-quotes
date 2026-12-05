/**
 * The browser-bridge adapter: a page acquired through a bridge to the reader's own browser.
 *
 * The bridge is a driver here rather than a connection, because attaching to Chrome needs the reader's
 * machine to have started it with a debugging port and a dedicated profile. That setup is not a test's
 * business, so these cases supply a driver and pin what the adapter does with it: it reads the normalized
 * address, hands back the page's HTML as the source text, hashes that text for the identity, and passes a
 * failed read through instead of inventing an empty page. The refusal of a URL with no bridge registered
 * is pinned beside them, because that is what this plugin ships today.
 */
import { describe, expect, it } from 'vitest'
import { contentHash } from '../src/lineage/anchor.ts'
import { ContentSourceUnavailableError, createLocalFileContentSource, sourceFor } from '../src/client/content-source/content-source.ts'
import { webSourceIdentity } from '../src/client/content-source/web-content-source.ts'
import type { DocumentByteRead } from '../src/client/reading/load-content.ts'
import type { DocumentPageRead } from '../src/client/reading/load-document.ts'
import { createBrowserBridgeContentSource, type BrowserBridgeDriver } from '../src/client/web/browser-bridge-adapter.ts'
import { captureWebFragment } from '../src/client/web/web-anchoring.ts'
import { SessionId } from '@deepseek-ai/dsh-session/types'

/** The page source a bridged browser reports for one article. */
const PAGE_HTML = '<article><h1>Title</h1><p>Alpha beta gamma</p></article>'

/** Readers the local source acquires through; a web case never reaches them. */
const readPage: DocumentPageRead = async () => ({ ok: false, error: { code: 'unexpected', message: 'no read expected' } })
const readBytes: DocumentByteRead = async () => ({
  ok: true,
  value: { absolutePath: '', version: 'v1', bytes: 0, offset: 0, data: new Uint8Array(), eof: true },
})

/**
 * A bridge that answers with one page and records every address it was asked for.
 * @param html - the page source the bridge reports.
 * @returns the driver and the addresses it read.
 */
function bridgeReturning(html: string): { driver: BrowserBridgeDriver; reads: string[] } {
  const reads: string[] = []
  return {
    driver: {
      async read(url) {
        reads.push(url)
        return { html }
      },
    },
    reads,
  }
}

describe('browser bridge adapter', () => {
  it('loads a page through the bridge and hashes the page source it read', async () => {
    const { driver, reads } = bridgeReturning(PAGE_HTML)
    const source = createBrowserBridgeContentSource(driver)

    const content = await source.load({ kind: 'web', url: 'https://Example.COM:443/article?x=1#section' })

    // The bridge was asked for the normalized address: the fragment names no page and the query does.
    expect(reads).toEqual(['https://example.com/article?x=1'])
    // What the source acquired is the page's HTML, and its identity hash covers exactly that text.
    expect(content.format).toBe('html')
    expect(content.text).toBe(PAGE_HTML)
    expect(content.contentHash).toBe(await contentHash(PAGE_HTML))
    // The tree key is the normalized URL, so the same page in another spelling is one tree.
    expect(String(source.identity({ kind: 'web', url: 'https://EXAMPLE.com:443/article?x=1' })))
      .toBe('https://example.com/article?x=1')
    expect(source.snapshotPolicy).toBe('persist')
  })

  it('fails loud when the bridge cannot read the page instead of yielding an empty page', async () => {
    const source = createBrowserBridgeContentSource({
      read: async () => { throw new Error('bridge-unavailable: no browser is listening on the debugging port') },
    })

    // The failure is the reader's to see: nothing is returned that could pass for a page.
    await expect(source.load({ kind: 'web', url: 'https://example.com/a' }))
      .rejects.toThrow(/bridge-unavailable/u)

    // And a local document is not something this source will read on the way past.
    await expect(source.load({ kind: 'document', path: '/notes.txt' })).rejects.toThrow(/cannot load a document address/u)
  })

  it('refuses a url until an entry registers a bridge, and dispatches to it once one is', async () => {
    const local = createLocalFileContentSource({ readPage, readBytes, sessionId: () => SessionId('session-1') })
    const address = { kind: 'web', url: 'https://example.com/a' } as const

    // The shipped state: the registration builds the local source alone, so a URL has no source to load it.
    expect(() => sourceFor([local], address)).toThrow(ContentSourceUnavailableError)

    const { driver } = bridgeReturning(PAGE_HTML)
    const bridged = createBrowserBridgeContentSource(driver)
    expect(sourceFor([local, bridged], address)).toBe(bridged)
    // The local kind keeps the local source; registering the bridge takes nothing away from it.
    expect(sourceFor([local, bridged], { kind: 'document', path: '/notes.md' })).toBe(local)
    expect(String(webSourceIdentity(address))).toBe('https://example.com/a')
  })

  it('quotes a bridged page over its rendered projection and keeps the quote time snapshot', async () => {
    const { driver } = bridgeReturning(PAGE_HTML)
    const source = createBrowserBridgeContentSource(driver)
    const content = await source.load({ kind: 'web', url: 'https://example.com/article' })
    const renderedText = 'Title Alpha beta gamma'

    const fragment = await captureWebFragment(source, {
      address: { kind: 'web', url: 'https://example.com/article' },
      sourceText: content.text,
      renderedText,
      start: 12,
      end: 16,
    })

    // The anchor is measured in the projection the reader saw; the identity hashes the acquired source.
    expect(fragment.anchor).toEqual({ exact: 'beta', prefix: 'Title Alpha ', suffix: ' gamma', offsetHint: 12 })
    expect(fragment.source).toMatchObject({ kind: 'web', url: 'https://example.com/article', contentHash: content.contentHash })
    expect(fragment.snapshot.sourceText).toBe(PAGE_HTML)
    expect(fragment.source.snapshotRef).toBe(fragment.snapshot.snapshotRef)
  })
})
