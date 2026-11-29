/** The `<quote_fork_source>` envelope and the parent chain derivation. */
import { describe, expect, it } from 'vitest'
import { formatBundle, parseBundle } from '../../src/client/bundle.ts'
import type { QuoteCandidate } from '../../src/client/candidates.ts'
import { buildParentChain, formatLineageMetadata, formatQuoteForkMessage, parseLineageMetadata } from '../../src/lineage/metadata.ts'
import type { LineageMetadata } from '../../src/lineage/types.ts'

const METADATA: LineageMetadata = {
  source: { kind: 'document', documentPath: '/docs/notes.md', contentHash: 'abc123' },
  anchor: { exact: 'bold fact', prefix: 'Some ', suffix: ' here.', offsetHint: 12 },
  parentChain: [{ kind: 'document', id: '/docs/notes.md' }],
  quote: 'bold fact',
}

const CANDIDATE: QuoteCandidate = {
  key: 'message-1',
  role: 'user',
  seq: 1,
  time: 1_700_000_000_000,
  text: 'a quoted message',
  attachments: [],
  skills: [],
  references: [],
}

describe('lineage metadata', () => {
  it('round-trips lineage metadata envelope', () => {
    const envelope = formatLineageMetadata(METADATA)
    expect(envelope).toMatch(/^<quote_fork_source version="1">\{.*\}<\/quote_fork_source>$/u)
    expect(parseLineageMetadata(`preamble text\n${envelope}\ntrailing question`)).toEqual(METADATA)
  })

  it('returns undefined for malformed lineage envelope', () => {
    expect(parseLineageMetadata('no envelope here')).toBeUndefined()
    expect(parseLineageMetadata('<quote_fork_source version="1">{not json}</quote_fork_source>')).toBeUndefined()
    expect(parseLineageMetadata('<quote_fork_source version="2">{"source":{}}</quote_fork_source>')).toBeUndefined()
    expect(parseLineageMetadata('<quote_fork_source version="1">{"source":{"kind":"document"},"anchor":{},"parentChain":[],"quote":"x"}</quote_fork_source>')).toBeUndefined()
  })

  it('keeps the optional question outside the lineage envelope', () => {
    const text = formatQuoteForkMessage(METADATA, 'What makes this fact bold?')
    expect(parseLineageMetadata(text)).toEqual(METADATA)
    const afterEnvelope = text.slice(text.indexOf('</quote_fork_source>'))
    expect(afterEnvelope).toContain('What makes this fact bold?')
    expect(afterEnvelope).not.toContain('quote_fork_source>What')
  })

  it('coexists with the quoted_messages envelope without swallowing', () => {
    const bundle = formatBundle([CANDIDATE], 'session-1' as never)
    const text = [formatQuoteForkMessage(METADATA), bundle].join('\n\n')
    expect(parseLineageMetadata(text)).toEqual(METADATA)
    expect(parseBundle(text)?.items).toHaveLength(1)
    expect(parseBundle(text)?.sourceSession).toBe('session-1')
  })

  it('parseLineageMetadata narrows source via shared guard', () => {
    const unknownKind = formatLineageMetadata({ ...METADATA, source: { kind: 'wiki' } as never })
    expect(parseLineageMetadata(unknownKind)).toBeUndefined()
    const missingHash = formatLineageMetadata({
      ...METADATA,
      source: { kind: 'document', documentPath: '/docs/notes.md' } as never,
    })
    expect(parseLineageMetadata(missingHash)).toBeUndefined()
    const sessionSource = formatLineageMetadata({
      ...METADATA,
      source: { kind: 'session', sessionId: 'session-1', messageId: 'message-1', seq: 4 },
    })
    expect(parseLineageMetadata(sessionSource)?.source).toEqual({
      kind: 'session',
      sessionId: 'session-1',
      messageId: 'message-1',
      seq: 4,
    })
    const missingSeq = formatLineageMetadata({
      ...METADATA,
      source: { kind: 'session', sessionId: 'session-1', messageId: 'message-1' } as never,
    })
    expect(parseLineageMetadata(missingSeq)).toBeUndefined()
  })

  it('keeps the fragment bytes when it contains the envelope boundary', () => {
    const quote = 'a </quote_fork_source> injection'
    const text = formatQuoteForkMessage({ ...METADATA, quote })
    expect(parseLineageMetadata(text)?.quote).toBe(quote)
  })

  it('round-trips a translation marker beside source, anchor, and quote', () => {
    const translated: LineageMetadata = {
      ...METADATA,
      source: { kind: 'session', sessionId: 'engine-1', messageId: 'message-3', seq: 3 },
      anchor: { messageId: 'message-3', seq: 3, exact: '第一段', offsetHint: 1 },
      quote: '第一段',
      translation: { translationId: 'tr-abcd1234', unitId: 'block-1', unitTextHash: 'body-hash' },
    }

    const envelope = formatLineageMetadata(translated)
    expect(parseLineageMetadata(envelope)).toEqual(translated)

    // A quote of an original document states no marker at all, rather than an empty one.
    expect(formatLineageMetadata(METADATA)).not.toContain('translation')
    expect(parseLineageMetadata(formatLineageMetadata(METADATA))).toEqual(METADATA)

    // A marker naming a translation without its unit, or with a non-string hash, is not this metadata.
    const missingUnit = formatLineageMetadata({
      ...translated,
      translation: { translationId: 'tr-abcd1234', unitTextHash: 'body-hash' } as never,
    })
    expect(parseLineageMetadata(missingUnit)).toBeUndefined()
    const numericHash = formatLineageMetadata({
      ...translated,
      translation: { translationId: 'tr-abcd1234', unitId: 'block-1', unitTextHash: 7 } as never,
    })
    expect(parseLineageMetadata(numericHash)).toBeUndefined()
  })

  it('builds parent chain from document root and session parent', () => {
    const fromDocument = buildParentChain({
      source: { kind: 'document', documentPath: '/docs//notes.md', contentHash: 'abc' },
    })
    expect(fromDocument).toEqual([{ kind: 'document', id: '/docs/notes.md' }])

    const fromSession = buildParentChain({
      source: { kind: 'session', sessionId: 'session-child', messageId: 'message-1', seq: 2 },
      parentChain: [{ kind: 'document', id: '/docs/notes.md' }, { kind: 'session', id: 'session-parent' }],
    })
    expect(fromSession).toEqual([
      { kind: 'document', id: '/docs/notes.md' },
      { kind: 'session', id: 'session-parent' },
      { kind: 'session', id: 'session-child' },
    ])
    expect(fromSession[0]?.kind).toBe('document')
  })

  it('rejects parent chain without document root', () => {
    expect(() => buildParentChain({
      source: { kind: 'session', sessionId: 'session-child', messageId: 'message-1', seq: 2 },
      parentChain: [{ kind: 'session', id: 'session-parent' }],
    })).toThrow(/document root/u)
    expect(() => buildParentChain({
      source: { kind: 'session', sessionId: 'session-child', messageId: 'message-1', seq: 2 },
    })).toThrow(/document root/u)
  })
})
