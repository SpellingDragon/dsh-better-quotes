/**
 * The share manifest: the version 1 index a package carries, its guard, and its determinism.
 *
 * Everything here is pure — a manifest is built from the index one export derived, and parsed from the
 * JSON a viewer reads — so these cases state the contract without a Host, a registry, or a ZIP.
 */
import { describe, expect, it } from 'vitest'
import { buildShareManifest, parseShareManifest, ShareManifestError } from '../../src/share/manifest.ts'
import { SHARE_PACKAGE_KIND, SHARE_SNAPSHOT_FILENAME } from '../../src/share/transport.ts'

const GENERATOR = { name: 'dsh-better-quotes', version: '0.5.6' }
const GENERATED_AT = '2026-04-05T06:07:08.000Z'

const SESSIONS = [
  { id: 'session-1', log: 'sessions/session-1/session.v4.jsonl', status: 'included' as const },
  { id: 'session-2', log: 'sessions/session-2/session.v4.jsonl', status: 'included' as const },
]

const DOCUMENTS = [
  {
    rootDocumentId: '/docs/notes.md',
    path: '/docs/notes.md',
    contentHash: 'captured-hash',
    file: 'documents/000-notes.md',
    exportedContentHash: 'exported-hash',
    status: 'included' as const,
  },
]

describe('share manifest', () => {
  it('builds a version one share manifest indexing sessions and documents', () => {
    const manifest = buildShareManifest({ generatedAt: GENERATED_AT, generator: GENERATOR, sessions: SESSIONS, documents: DOCUMENTS })

    expect(manifest.version).toBe(1)
    expect(manifest.kind).toBe(SHARE_PACKAGE_KIND)
    expect(manifest.viewOnly).toBe(true)
    expect(manifest.snapshot).toBe(SHARE_SNAPSHOT_FILENAME)
    expect(manifest.generatedAt).toBe(GENERATED_AT)
    expect(manifest.generator).toEqual(GENERATOR)
    expect(manifest.sessions).toEqual(SESSIONS)
    expect(manifest.documents).toEqual(DOCUMENTS)
    // The snapshot owns titles, tombstones, quotes, and anchors; the index repeats none of them.
    expect(Object.keys(manifest.documents[0] ?? {}).sort()).toEqual([
      'contentHash', 'exportedContentHash', 'file', 'path', 'rootDocumentId', 'status',
    ])
  })

  it('rejects a manifest whose kind or version is not the share contract', () => {
    const manifest = buildShareManifest({ generatedAt: GENERATED_AT, generator: GENERATOR, sessions: SESSIONS, documents: DOCUMENTS })

    expect(() => parseShareManifest({ ...manifest, version: 2 }))
      .toThrow(expect.objectContaining({ code: 'version' }))
    expect(() => parseShareManifest({ ...manifest, kind: 'dsh-session-export' }))
      .toThrow(expect.objectContaining({ code: 'kind' }))
    expect(() => parseShareManifest({ ...manifest, viewOnly: false }))
      .toThrow(expect.objectContaining({ code: 'field' }))
    expect(() => parseShareManifest({ ...manifest, snapshot: 'other.yaml' }))
      .toThrow(expect.objectContaining({ code: 'entry' }))
    expect(() => parseShareManifest(JSON.parse('"not a manifest"')))
      .toThrow(ShareManifestError)
  })

  it('rejects an index path that leaves the package root', () => {
    const manifest = buildShareManifest({ generatedAt: GENERATED_AT, generator: GENERATOR, sessions: SESSIONS, documents: DOCUMENTS })

    for (const log of ['../outside.jsonl', '/absolute.jsonl', 'sessions/../../outside.jsonl', 'C:/outside.jsonl']) {
      expect(() => parseShareManifest({
        ...manifest,
        sessions: [{ id: 'session-1', log, status: 'included' }],
      })).toThrow(expect.objectContaining({ code: 'path' }))
    }
  })

  it('marks missing sessions and unreadable documents in the manifest', () => {
    const manifest = buildShareManifest({
      generatedAt: GENERATED_AT,
      generator: GENERATOR,
      sessions: [{ id: 'session-3', log: 'sessions/session-3/session.v4.jsonl', status: 'missing' }],
      documents: [{
        rootDocumentId: '/docs/huge.md',
        path: '/docs/huge.md',
        status: 'unreadable',
      }],
    })

    const parsed = parseShareManifest(JSON.parse(JSON.stringify(manifest)))
    // Both entries survive with their status: a viewer reports absence instead of guessing at it.
    expect(parsed.sessions).toEqual([{ id: 'session-3', log: 'sessions/session-3/session.v4.jsonl', status: 'missing' }])
    expect(parsed.documents).toEqual([{ rootDocumentId: '/docs/huge.md', path: '/docs/huge.md', status: 'unreadable' }])
  })

  it('requires the content entry of an included document', () => {
    const manifest = buildShareManifest({ generatedAt: GENERATED_AT, generator: GENERATOR, sessions: [], documents: DOCUMENTS })

    expect(() => parseShareManifest({
      ...manifest,
      documents: [{ ...DOCUMENTS[0], file: undefined }],
    })).toThrow(expect.objectContaining({ code: 'field' }))
  })

  it('manifest generation is deterministic under a fixed clock', () => {
    const first = buildShareManifest({ generatedAt: GENERATED_AT, generator: GENERATOR, sessions: SESSIONS, documents: DOCUMENTS })
    const second = buildShareManifest({ generatedAt: GENERATED_AT, generator: GENERATOR, sessions: SESSIONS, documents: DOCUMENTS })

    expect(JSON.stringify(first)).toBe(JSON.stringify(second))
  })
})
