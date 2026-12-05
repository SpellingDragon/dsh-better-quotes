/**
 * The content source strategy: the local file source it ships with, and the seam a second source uses.
 *
 * The local source is a收口 of the shipped document read, so what these cases pin is that the shipped
 * behavior survives the move — the same paged read, the same source hash, the same failure passed through
 * rather than degraded into an empty document — and that a web source satisfies the same interface.
 */
import type { WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { describe, expect, it } from 'vitest'
import { contentRootId } from '../src/client/content-source/content-address.ts'
import {
  ContentSourceUnavailableError,
  createLocalFileContentSource,
  sourceFor,
  type ContentSource,
  type LocalFileReads,
} from '../src/client/content-source/content-source.ts'
import { webSourceIdentity, type WebContentSource } from '../src/client/content-source/web-content-source.ts'
import type { DocumentByteRead } from '../src/client/reading/load-content.ts'
import { DocumentReadError, type DocumentPageRead } from '../src/client/reading/load-document.ts'
import { contentHash } from '../src/lineage/anchor.ts'

const SESSION = SessionId('session-1')

/** One text page, as the workspace-file Remote serves a document under one page. */
function textPage(path: string, text: string): WorkspaceFileText {
  return { absolutePath: path, version: 'v1', offset: 1, text, lines: text.split('\n').length, eof: true }
}

/**
 * Readers a local source acquires through.
 * @param page - page result the text read answers with, or the failure it reports.
 * @param sessionId - the session the source reads under; undefined stands for a composition with none.
 * @returns the readers and the session accessor.
 */
function localReads(
  page: (path: string) => Awaited<ReturnType<DocumentPageRead>>,
  sessionId: () => SessionId | undefined = () => SESSION,
): LocalFileReads & { readonly pageReads: string[] } {
  const pageReads: string[] = []
  const readPage: DocumentPageRead = async (_sessionId, path) => {
    pageReads.push(path)
    return await page(path)
  }
  // An empty first window is not a PDF header, so the source takes the text path.
  const readBytes: DocumentByteRead = async (_sessionId, path) => ({
    ok: true,
    value: { absolutePath: path, version: 'v1', bytes: 0, offset: 0, data: new Uint8Array(), eof: true },
  })
  return { readPage, readBytes, sessionId, pageReads }
}

/** A web content source standing in for the adapter this change does not ship. */
const WEB_PAGE_CALLS: string[] = []
const webSource: WebContentSource = {
  kind: 'web',
  snapshotPolicy: 'persist',
  identity: address => webSourceIdentity(address),
  async load(address) {
    WEB_PAGE_CALLS.push(String(address.kind === 'web' ? address.url : ''))
    return { text: 'article body', version: '', format: 'html', contentHash: 'w'.repeat(64) }
  },
}

describe('local file content source', () => {
  it('loads a local document through the content source and yields projection identity', async () => {
    const reads = localReads(path => ({ ok: true, value: textPage(path, '# Guide\n\nfirst paragraph') }))
    const source = createLocalFileContentSource(reads)

    const content = await source.load({ kind: 'document', path: '/docs/guide.md' })

    // The paged read happened through the source, and nothing bypassed it.
    expect(reads.pageReads).toEqual(['/docs/guide.md'])
    expect(content.text).toBe('# Guide\n\nfirst paragraph')
    expect(content.version).toBe('v1')
    // The name claims markdown; the hash covers the source text, never the rendered projection.
    expect(content.format).toBe('markdown')
    expect(content.contentHash).toBe(await contentHash('# Guide\n\nfirst paragraph'))
    expect(String(source.identity({ kind: 'document', path: '/docs/./guide.md' }))).toBe('/docs/guide.md')
    expect(content.pages).toBeUndefined()
  })

  it('passes a remote read failure through without yielding an empty projection', async () => {
    const reads = localReads(() => ({
      ok: false,
      error: { code: 'gateway/lookup-not-found', message: 'no such document' },
    }))
    const source = createLocalFileContentSource(reads)

    const load = source.load({ kind: 'document', path: '/docs/missing.md' })

    await expect(load).rejects.toBeInstanceOf(DocumentReadError)
    await expect(load).rejects.toMatchObject({
      code: 'read-failed',
      message: 'cannot read /docs/missing.md: no such document',
      remote: { code: 'gateway/lookup-not-found' },
    })
  })

  it('reads a text document as text and refuses a local read without a session', async () => {
    const plain = createLocalFileContentSource(localReads(path => ({ ok: true, value: textPage(path, 'plain body') })))
    expect((await plain.load({ kind: 'document', path: '/notes.txt' })).format).toBe('text')

    // A relative path is resolved by a session's workspace root, so a composition without one cannot read.
    const sessionless = createLocalFileContentSource(localReads(
      path => ({ ok: true, value: textPage(path, 'plain body') }),
      () => undefined,
    ))
    await expect(sessionless.load({ kind: 'document', path: 'notes.txt' })).rejects.toThrow(/session identity/u)
  })
})

describe('content source registry', () => {
  it('accepts a web content source through the same strategy interface', async () => {
    // The web source is assignable to the same strategy type the local source implements.
    const shared: ContentSource = webSource
    const local = createLocalFileContentSource(localReads(path => ({ ok: true, value: textPage(path, 'body') })))
    const sources: readonly ContentSource[] = [local, shared]

    expect(sourceFor(sources, { kind: 'document', path: '/notes.md' })).toBe(local)
    expect(sourceFor(sources, { kind: 'web', url: 'https://example.com/a' })).toBe(shared)
    // Its identity is the normalized URL, and its snapshot policy is part of the contract.
    expect(String(shared.identity({ kind: 'web', url: 'https://Example.COM:443/a#frag' }))).toBe('https://example.com/a')
    expect(shared.snapshotPolicy).toBe('persist')
    expect((await shared.load({ kind: 'web', url: 'https://example.com/a' })).format).toBe('html')
    expect(WEB_PAGE_CALLS).toEqual(['https://example.com/a'])
    expect(String(contentRootId({ kind: 'web', url: 'https://example.com/a#x' }))).toBe('https://example.com/a')
  })

  it('refuses an address no registered source answers for', () => {
    const local = createLocalFileContentSource(localReads(path => ({ ok: true, value: textPage(path, 'body') })))

    expect(() => sourceFor([local], { kind: 'web', url: 'https://example.com/a' }))
      .toThrow(ContentSourceUnavailableError)
    try {
      sourceFor([local], { kind: 'web', url: 'https://example.com/a' })
    } catch (cause) {
      expect((cause as ContentSourceUnavailableError).code).toBe('content-source-unavailable')
      expect((cause as ContentSourceUnavailableError).kind).toBe('web')
    }
  })
})
