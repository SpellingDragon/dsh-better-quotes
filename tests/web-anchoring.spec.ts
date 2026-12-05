/**
 * Web fragment anchoring: the anchor over the page the reader saw, the snapshot the quote keeps, and the
 * refusal to guess when the page is gone.
 *
 * The anchor itself is the shipped document anchor — that is the point, and these cases pin that the web
 * path calls it rather than re-deriving a selector. What is web-specific is what gets hashed (the
 * quote-time snapshot, never the live page) and what happens when the page no longer answers (stale, with
 * the relationship intact).
 */
import { describe, expect, it } from 'vitest'
import { contentHash, reanchorDocument } from '../src/lineage/anchor.ts'
import type { ContentSource } from '../src/client/content-source/content-source.ts'
import type { WebContentSource } from '../src/client/content-source/web-content-source.ts'
import { webSourceIdentity } from '../src/client/content-source/web-content-source.ts'
import { captureWebFragment, reanchorWebFragment } from '../src/client/web/web-anchoring.ts'

/** A page as the reading view rendered it, and the source text it came from. */
const PAGE = {
  url: 'https://Example.COM:443/article?a=1#section',
  sourceText: '<article><p>Alpha beta gamma</p></article>',
  renderedText: 'Alpha beta gamma',
}

/** A web source as the adapter declares it: snapshots are part of the contract. */
const webSource: WebContentSource = {
  kind: 'web',
  snapshotPolicy: 'persist',
  identity: address => webSourceIdentity(address),
  load: async () => ({ text: PAGE.renderedText, version: '', format: 'html', contentHash: 'a'.repeat(64) }),
}

describe('web anchoring', () => {
  it('captures a web anchor over the rendered projection and hashes the quote time snapshot', async () => {
    const fragment = await captureWebFragment(webSource, {
      address: { kind: 'web', url: PAGE.url },
      sourceText: PAGE.sourceText,
      renderedText: PAGE.renderedText,
      start: 6,
      end: 10,
    })

    // Four fields, measured in the projection: `exact` is what the reader had selected on screen.
    expect(fragment.anchor).toEqual({ exact: 'beta', prefix: 'Alpha ', suffix: ' gamma', offsetHint: 6 })
    // The identity is the normalized URL plus the hash of the kept source text, not of the live page.
    expect(fragment.source.kind).toBe('web')
    expect(fragment.source.url).toBe('https://example.com/article?a=1')
    expect(fragment.source.contentHash).toBe(await contentHash(PAGE.sourceText))
    expect(fragment.source.contentHash).not.toBe(await contentHash(PAGE.renderedText))
  })

  it('persists the quote time snapshot as the web identity basis', async () => {
    const fragment = await captureWebFragment(webSource, {
      address: { kind: 'web', url: PAGE.url },
      sourceText: PAGE.sourceText,
      renderedText: PAGE.renderedText,
      start: 0,
      end: 5,
    })

    // The snapshot keeps the text that was quoted, so a page that changes cannot take it away.
    expect(fragment.snapshot.sourceText).toBe(PAGE.sourceText)
    expect(fragment.snapshot.url).toBe('https://example.com/article?a=1')
    expect(fragment.snapshot.snapshotRef).toBe(`web-snapshot:${fragment.snapshot.contentHash}`)
    // The reference the metadata carries is the snapshot's own, and it names the same hash.
    expect(fragment.source.snapshotRef).toBe(fragment.snapshot.snapshotRef)
  })

  it('marks a web anchor stale when re-fetch fails instead of guessing', async () => {
    const fragment = await captureWebFragment(webSource, {
      address: { kind: 'web', url: PAGE.url },
      sourceText: PAGE.sourceText,
      renderedText: PAGE.renderedText,
      start: 6,
      end: 10,
    })

    // The page is gone: the relationship survives with an unknown position, and no position is invented.
    const gone = await reanchorWebFragment(fragment.anchor, async () => { throw new Error('gateway/unreachable') })
    expect(gone).toEqual({ kind: 'stale', reason: 'no-match' })

    // The page answers but the quote is no longer in it: still stale, never a nearest guess.
    const rewritten = await reanchorWebFragment(
      fragment.anchor,
      async () => ({ renderedText: 'A different article entirely' }),
    )
    expect(rewritten).toEqual({ kind: 'stale', reason: 'no-match' })

    // The shipped re-anchor is what locates a quote in a re-rendered page — no second search here.
    const moved = 'Intro Alpha beta gamma'
    const reopened = await reanchorWebFragment(fragment.anchor, async () => ({ renderedText: moved }))
    expect(reopened).toEqual(reanchorDocument(fragment.anchor, moved))
    expect(reopened).toMatchObject({ kind: 'located', offsetHint: moved.indexOf('beta') })
  })

  it('refuses a source that keeps no snapshot, and a fragment that is not on a page', async () => {
    // A source registered as a web source that keeps no snapshot would lose the text it quoted.
    const noSnapshots: ContentSource = { ...webSource, snapshotPolicy: 'none' }

    await expect(captureWebFragment(noSnapshots, {
      address: { kind: 'web', url: PAGE.url },
      sourceText: PAGE.sourceText,
      renderedText: PAGE.renderedText,
      start: 6,
      end: 10,
    })).rejects.toThrow(/persists a snapshot/u)

    await expect(captureWebFragment({ ...webSource, kind: 'document' }, {
      address: { kind: 'web', url: PAGE.url },
      sourceText: PAGE.sourceText,
      renderedText: PAGE.renderedText,
      start: 6,
      end: 10,
    })).rejects.toThrow(/web content source/u)

    await expect(captureWebFragment(webSource, {
      address: { kind: 'document', path: '/notes.md' },
      sourceText: PAGE.sourceText,
      renderedText: PAGE.renderedText,
      start: 6,
      end: 10,
    })).rejects.toThrow(/web address/u)
  })
})
