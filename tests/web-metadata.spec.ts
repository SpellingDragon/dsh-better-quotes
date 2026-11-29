/**
 * Web source metadata: the `source.kind = 'web'` extension of the lineage envelope.
 *
 * The envelope is the truth a quote-fork is rebuilt from, so the extension is judged by two things: a web
 * quote round-trips through the same carrier as a document quote, and a kind nobody declared is refused
 * rather than narrowed into a branch that would then read fields it never checked.
 */
import { describe, expect, it } from 'vitest'
import { buildParentChain, formatLineageMetadata, parseLineageMetadata } from '../src/lineage/metadata.ts'
import { isLineageSource, type DocumentAnchor, type WebSource } from '../src/lineage/types.ts'

/** A web source as the web anchor contract mints one. */
const WEB_SOURCE: WebSource = {
  kind: 'web',
  url: 'https://example.com/article?a=1',
  contentHash: 'c'.repeat(64),
  snapshotRef: `web-snapshot:${'c'.repeat(64)}`,
}

const ANCHOR: DocumentAnchor = { exact: 'beta', prefix: 'Alpha ', suffix: ' gamma', offsetHint: 6 }

describe('web source lineage metadata', () => {
  it('round-trips a web source lineage metadata envelope', () => {
    const metadata = {
      source: WEB_SOURCE,
      anchor: ANCHOR,
      parentChain: buildParentChain({ source: WEB_SOURCE }),
      quote: ANCHOR.exact,
    }

    const reparsed = parseLineageMetadata(formatLineageMetadata(metadata))

    expect(reparsed).toEqual(metadata)
    // The guard narrows to the web branch, and the URL is the tree's root document id.
    expect(reparsed?.source.kind).toBe('web')
    expect(isLineageSource(reparsed?.source)).toBe(true)
    expect(reparsed?.parentChain).toEqual([{ kind: 'document', id: 'https://example.com/article?a=1' }])
  })

  it('rejects an unknown source kind in the lineage envelope', () => {
    const unknown = formatLineageMetadata({
      source: WEB_SOURCE,
      anchor: ANCHOR,
      parentChain: buildParentChain({ source: WEB_SOURCE }),
      quote: ANCHOR.exact,
    }).replace('"kind":"web"', '"kind":"rss"')

    expect(parseLineageMetadata(unknown)).toBeUndefined()
    // A web source missing its snapshot reference is not a web source either: the quote could not be read
    // back without the snapshot the reference names.
    expect(isLineageSource({ kind: 'web', url: 'https://example.com/a', contentHash: 'c'.repeat(64) })).toBe(false)
    expect(isLineageSource({ kind: 'web', url: 'https://example.com/a', snapshotRef: 'web-snapshot:c' })).toBe(false)
  })

  it('extends a session parent chain whose root is a web page', () => {
    const chain = buildParentChain({
      source: { kind: 'session', sessionId: 'parent-1', messageId: 'message-1', seq: 4 },
      parentChain: buildParentChain({ source: WEB_SOURCE }),
    })

    expect(chain).toEqual([
      { kind: 'document', id: 'https://example.com/article?a=1' },
      { kind: 'session', id: 'parent-1' },
    ])
  })
})
