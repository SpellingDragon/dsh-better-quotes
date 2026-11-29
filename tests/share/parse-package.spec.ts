/**
 * The client side of a share package: unpacking, the contract each refusal states, and the cross-checks.
 *
 * Packages here are built by hand from the same manifest and snapshot builders the export uses, so a case
 * can break exactly one clause — a version, a path, an entry — and watch the unpack refuse that clause
 * alone.
 */
import { describe, expect, it } from 'vitest'
import { buildShareManifest } from '../../src/share/manifest.ts'
import { generateSnapshot } from '../../src/lineage/snapshot.ts'
import { parseSharePackage, SharePackageError, type SharePackage } from '../../src/client/share/parse-package.ts'
import {
  SHARE_MANIFEST_FILENAME,
  SHARE_MAX_COMPRESSED_BYTES,
  SHARE_SNAPSHOT_FILENAME,
} from '../../src/share/transport.ts'
import {
  createForest,
  FIRST_SESSION,
  NOTES_PATH,
  OTHER_PATH,
  SECOND_SESSION,
  transcriptText,
  fixtureLog,
  userMessage,
  documentMetadata,
  zipText,
} from './fixtures.ts'

const GENERATED_AT = '2026-05-06T07:08:09.000Z'
const NOTES_ENTRY = 'documents/000-notes.md'
const OTHER_ENTRY = 'documents/001-other.md'
const FIRST_LOG = `sessions/${FIRST_SESSION}/session.v4.jsonl`
const SECOND_LOG = `sessions/${SECOND_SESSION}/session.v4.jsonl`

/**
 * Build one valid package's entries, consistent with the fixture forest.
 * @param overrides - entries that replace or remove one fixture entry (a `null` value removes it).
 * @returns package path to entry text.
 */
function packageEntries(overrides: Readonly<Record<string, string | null>> = {}): Record<string, string> {
  const entries: Record<string, string> = {
    [SHARE_MANIFEST_FILENAME]: JSON.stringify(buildShareManifest({
      generatedAt: GENERATED_AT,
      generator: { name: 'dsh-better-quotes', version: '0.5.6' },
      sessions: [
        { id: FIRST_SESSION, log: FIRST_LOG, status: 'included' },
        { id: SECOND_SESSION, log: SECOND_LOG, status: 'included' },
      ],
      documents: [
        { rootDocumentId: NOTES_PATH, path: NOTES_PATH, file: NOTES_ENTRY, status: 'included' },
        { rootDocumentId: OTHER_PATH, path: OTHER_PATH, file: OTHER_ENTRY, status: 'included' },
      ],
    })),
    [SHARE_SNAPSHOT_FILENAME]: generateSnapshot(createForest(), () => new Date(GENERATED_AT)),
    [FIRST_LOG]: transcriptText(fixtureLog(FIRST_SESSION, { events: [userMessage(documentMetadata(NOTES_PATH, 'first quote'))] })),
    [SECOND_LOG]: transcriptText(fixtureLog(SECOND_SESSION, { events: [userMessage(documentMetadata(OTHER_PATH, 'other quote'))] })),
    [NOTES_ENTRY]: '# Notes\n',
    [OTHER_ENTRY]: '# Other\n',
  }
  for (const [path, value] of Object.entries(overrides)) {
    if (value === null) delete entries[path]
    else entries[path] = value
  }
  return entries
}

describe('share package unpacking', () => {
  it('parses a share package into manifest snapshot and entry index', () => {
    const package_ = parseSharePackage(zipText(packageEntries()))

    expect(package_.manifest.kind).toBe('better-quotes-lineage-share')
    expect(package_.manifest.viewOnly).toBe(true)
    expect(package_.snapshot.version).toBe(1)
    expect(package_.snapshot.generatedAt).toBe(GENERATED_AT)
    expect(package_.snapshot.forest.map(tree => tree.root.path)).toEqual([NOTES_PATH, OTHER_PATH])
    // The index and the archive agree: every path the manifest names is present in the entry index.
    expect([...package_.entries.keys()].sort()).toEqual(Object.keys(packageEntries()).sort())
    expect(package_.entries.has(FIRST_LOG)).toBe(true)
  })

  it('rejects a package whose manifest fails the share contract', () => {
    const broken = packageEntries({
      [SHARE_MANIFEST_FILENAME]: JSON.stringify({ version: 1, kind: 'another-package', viewOnly: true }),
    })

    expect(() => parseSharePackage(zipText(broken))).toThrow(expect.objectContaining({ code: 'manifest' }))
    expect(() => parseSharePackage(zipText(packageEntries({ [SHARE_MANIFEST_FILENAME]: null }))))
      .toThrow(expect.objectContaining({ code: 'manifest' }))
    expect(() => parseSharePackage(new Uint8Array([1, 2, 3, 4])))
      .toThrow(expect.objectContaining({ code: 'not-a-package' }))
  })

  it('publishes the package only after full validation', () => {
    // The manifest indexes a session the snapshot does not hold: the two disagree about the same package.
    const inconsistent = packageEntries({
      [SHARE_MANIFEST_FILENAME]: JSON.stringify(buildShareManifest({
        generatedAt: GENERATED_AT,
        generator: { name: 'dsh-better-quotes', version: '0.5.6' },
        sessions: [{ id: 'child-missing', log: `sessions/child-missing/session.v4.jsonl`, status: 'included' }],
        documents: [{ rootDocumentId: NOTES_PATH, path: NOTES_PATH, file: NOTES_ENTRY, status: 'included' }],
      })),
      [`sessions/child-missing/session.v4.jsonl`]: transcriptText(fixtureLog('child-missing')),
    })

    let published: SharePackage | undefined
    try {
      published = parseSharePackage(zipText(inconsistent))
    } catch (error) {
      expect(error).toBeInstanceOf(SharePackageError)
    }
    expect(published).toBeUndefined()
  })

  it('rejects a snapshot version mismatch without publishing a partial forest', () => {
    const mismatched = packageEntries({
      [SHARE_SNAPSHOT_FILENAME]: `version: 2\ngeneratedAt: ${GENERATED_AT}\nforest: []\n`,
    })

    expect(() => parseSharePackage(zipText(mismatched))).toThrow(expect.objectContaining({ code: 'snapshot' }))
  })

  it('reports too large instead of truncating the package', () => {
    const oversized = new Uint8Array(SHARE_MAX_COMPRESSED_BYTES + 1)

    expect(() => parseSharePackage(oversized)).toThrow(expect.objectContaining({ code: 'too-large' }))
  })

  it('rejects a manifest entry whose zip path is absent', () => {
    expect(() => parseSharePackage(zipText(packageEntries({ [FIRST_LOG]: null }))))
      .toThrow(expect.objectContaining({ code: 'entry-missing' }))
    expect(() => parseSharePackage(zipText(packageEntries({ [SHARE_SNAPSHOT_FILENAME]: null }))))
      .toThrow(expect.objectContaining({ code: 'entry-missing' }))
  })

  it('rejects a manifest entry path that escapes the package root', () => {
    const escaping = packageEntries({
      [SHARE_MANIFEST_FILENAME]: JSON.stringify(buildShareManifest({
        generatedAt: GENERATED_AT,
        generator: { name: 'dsh-better-quotes', version: '0.5.6' },
        sessions: [{ id: FIRST_SESSION, log: '../outside.jsonl', status: 'included' }],
        documents: [],
      })),
    })

    expect(() => parseSharePackage(zipText(escaping))).toThrow(expect.objectContaining({ code: 'path-escape' }))
  })
})
