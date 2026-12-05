// @vitest-environment jsdom
/** The two text bases: anchors over the rendered projection, the fingerprint over the source text. */
import { describe, expect, it } from 'vitest'
import { captureDocumentAnchor, contentHash, reanchorDocumentOnEdit } from '../src/lineage/anchor.ts'

const SOURCE = '# Title\n\nSome **beta** gamma text\n'
const PROJECTED = 'Title\n\nSome beta gamma text\n'

describe('fragment anchor bases', () => {
  it('captures the anchor over rendered projection and hashes the source text', async () => {
    const anchor = captureDocumentAnchor(PROJECTED, 12, 16)

    expect(anchor.exact).toBe('beta')
    expect(PROJECTED.slice(anchor.offsetHint, anchor.offsetHint + anchor.exact.length)).toBe('beta')
    expect(SOURCE).not.toContain('beta gamma')
    expect(await contentHash(SOURCE)).not.toBe(await contentHash(PROJECTED))
  })

  it('reanchors by exact text when only the content hash drifted', async () => {
    const anchor = captureDocumentAnchor(PROJECTED, 12, 16)
    const location = reanchorDocumentOnEdit({
      anchor,
      capturedSourceHash: await contentHash(SOURCE),
      currentSourceHash: await contentHash(`${SOURCE}one more line\n`),
      renderedText: `${PROJECTED}one more line\n`,
    })

    expect(location).toEqual({ kind: 'located', offsetHint: 12, reanchored: true })
  })

  it('marks the anchor stale when neither exact nor context locates it', () => {
    const anchor = captureDocumentAnchor(PROJECTED, 12, 16)
    const location = reanchorDocumentOnEdit({
      anchor,
      capturedSourceHash: 'before',
      currentSourceHash: 'after',
      renderedText: 'Nothing from the original document survives here.',
    })

    expect(location).toEqual({ kind: 'stale', reason: 'no-match' })
  })
})
