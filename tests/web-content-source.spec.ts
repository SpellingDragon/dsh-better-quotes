/**
 * The web content source skeleton: the contract a web adapter satisfies, and the absence of an adapter.
 *
 * The route decision — which client talks to the browser — is a separate piece of work, so this package
 * ships the contract and registers nothing. These cases pin both halves: a web source is assignable to the
 * shared strategy interface, and no runtime web adapter exists, so a URL is refused at acquisition instead
 * of being loaded by something nobody decided on.
 */
import { describe, expect, it } from 'vitest'
import { ContentSourceUnavailableError, createLocalFileContentSource, sourceFor, type ContentSource } from '../src/client/content-source/content-source.ts'
import { webSourceIdentity, type WebContentSource } from '../src/client/content-source/web-content-source.ts'
import type { DocumentByteRead } from '../src/client/reading/load-content.ts'
import type { DocumentPageRead } from '../src/client/reading/load-document.ts'
import { SessionId } from '@deepseek-ai/dsh-session/types'

/** Readers the local source acquires through; a web case never reaches them. */
const readPage: DocumentPageRead = async () => ({ ok: false, error: { code: 'unexpected', message: 'no read expected' } })
const readBytes: DocumentByteRead = async () => ({
  ok: true,
  value: { absolutePath: '', version: 'v1', bytes: 0, offset: 0, data: new Uint8Array(), eof: true },
})

describe('web content source skeleton', () => {
  it('declares a web content source satisfying the shared content source contract', async () => {
    // A web source as an adapter would declare it: an HTML-producing source that keeps snapshots.
    const adapter: WebContentSource = {
      kind: 'web',
      snapshotPolicy: 'persist',
      identity: address => webSourceIdentity(address),
      load: async () => ({ text: '<p>article</p>', version: '', format: 'html', contentHash: 'a'.repeat(64) }),
    }
    const shared: ContentSource = adapter

    // One strategy interface, so the reading view needs no web-specific path.
    const content = await shared.load({ kind: 'web', url: 'https://example.com/a' })
    expect(content.format).toBe('html')
    expect(shared.snapshotPolicy).toBe('persist')
    expect(String(shared.identity({ kind: 'web', url: 'https://Example.com:443/a#frag' }))).toBe('https://example.com/a')
  })

  it('registers no runtime web adapter while the route is undecided', () => {
    // The registration this package ships builds exactly one source: the local file source.
    const local = createLocalFileContentSource({ readPage, readBytes, sessionId: () => SessionId('session-1') })

    expect(() => sourceFor([local], { kind: 'web', url: 'https://example.com/a' }))
      .toThrow(ContentSourceUnavailableError)
    // The local kind is unaffected by the missing web source.
    expect(sourceFor([local], { kind: 'document', path: '/notes.md' })).toBe(local)
  })
})
