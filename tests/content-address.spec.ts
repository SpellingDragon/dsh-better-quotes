/**
 * Content addresses: which source a spelling addresses, and the identity a web address has.
 *
 * The interesting cases are the ones where a spelling could be read two ways: a URL spelled with a
 * capital host or a default port is one web document, and a `file:`/`ftp:`/`javascript:` spelling is not
 * a path. A local path keeps the shipped behavior, including the Windows drive letter that looks like a
 * scheme.
 */
import { describe, expect, it } from 'vitest'
import {
  ContentAddressError,
  contentAddressText,
  contentRootId,
  normalizeUrl,
  parseContentAddress,
} from '../src/client/content-source/content-address.ts'

describe('content address discrimination', () => {
  it('normalizes a url into a stable web root document id', () => {
    // One article, spelled four ways: case, default port, fragment, and a redundant dot segment.
    const spellings = [
      'https://Example.COM:443/a/b?x=2&a=1#frag',
      'HTTPS://example.com/a/b?x=2&a=1',
      'https://example.com:443/a/./b?x=2&a=1#section-2',
      'https://example.com/a/b?x=2&a=1#',
    ]

    const ids = spellings.map(spelling => String(contentRootId(parseContentAddress(spelling))))

    expect(ids.every(id => id === 'https://example.com/a/b?x=2&a=1')).toBe(true)
    // The query is part of the page's identity, in its own order: a different query is a different page.
    expect(String(contentRootId(parseContentAddress('https://example.com/a/b?a=1&x=2'))))
      .toBe('https://example.com/a/b?a=1&x=2')
    expect(normalizeUrl('http://example.com:80/a')).toBe('http://example.com/a')
  })

  it('rejects a non http scheme address instead of treating it as a local path', () => {
    for (const spelling of ['file:///tmp/notes.md', 'ftp://example.com/a', 'javascript:alert(1)']) {
      expect(() => parseContentAddress(spelling)).toThrow(ContentAddressError)
      try {
        parseContentAddress(spelling)
      } catch (cause) {
        expect((cause as ContentAddressError).code).toBe('unsupported-scheme')
      }
    }
    // Nothing was read as a path: the refusal is the address's, not a load's.
    expect(() => parseContentAddress('   ')).toThrow(/needs a path or a URL/u)
  })

  it('reads a local path and a Windows drive path as documents', () => {
    expect(parseContentAddress('/notes.md')).toEqual({ kind: 'document', path: '/notes.md' })
    expect(parseContentAddress('  docs/notes.md  ')).toEqual({ kind: 'document', path: 'docs/notes.md' })
    expect(parseContentAddress('C:\\Users\\me\\notes.md')).toEqual({ kind: 'document', path: 'C:\\Users\\me\\notes.md' })
    expect(parseContentAddress('https://example.com/a')).toEqual({ kind: 'web', url: 'https://example.com/a' })
    expect(contentAddressText({ kind: 'web', url: 'https://example.com/a' })).toBe('https://example.com/a')
  })
})
