/** A translation node's identity: the document, its content hash, and the language, never the model. */
import { describe, expect, it } from 'vitest'
import { translationIdOf } from '../src/lineage/translation.ts'

const ROOT = '/docs/book.pdf'

describe('translation identity', () => {
  it('hashes the document, its content hash, and the language only', () => {
    // The provider/model pair is not a parameter any more, so switching models cannot mint a second node
    // for the same document and language.
    expect(translationIdOf.length).toBe(3)
    expect(translationIdOf(ROOT, 'hash-1', 'zh')).toMatch(/^tr-[0-9a-f]{8}$/)
  })

  it('stays the same across calls, as a reopened node or a changed model recomputes it', () => {
    expect(translationIdOf(ROOT, 'hash-1', 'zh')).toBe(translationIdOf(ROOT, 'hash-1', 'zh'))
  })

  it('changes when the content hash, the language, or the document changes', () => {
    const base = translationIdOf(ROOT, 'hash-1', 'zh')

    expect(translationIdOf(ROOT, 'hash-2', 'zh')).not.toBe(base)
    expect(translationIdOf(ROOT, 'hash-1', 'en')).not.toBe(base)
    expect(translationIdOf('/docs/other.pdf', 'hash-1', 'zh')).not.toBe(base)
  })
})
