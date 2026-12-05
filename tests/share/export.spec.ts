/**
 * The Host share export: what one package carries, that it stays read-only, and where it refuses.
 *
 * The snapshot generator, the session-log-export helpers, the package assembler, and the ZIP writer all
 * run for real; only the dsh services they read are stubbed. Each case states one clause of the export
 * contract, so the package's content, its ordering, and its honesty about absence are all pinned here.
 */
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { buildSharePackage, buildSharePackageEntries, ShareExportError } from '../../src/share/export.ts'
import { parseShareManifest } from '../../src/share/manifest.ts'
import {
  SHARE_DOCUMENTS_DIRECTORY,
  SHARE_MANIFEST_FILENAME,
  SHARE_SNAPSHOT_FILENAME,
} from '../../src/share/transport.ts'
import { generateSnapshot } from '../../src/lineage/snapshot.ts'
import {
  createExportHost,
  createForest,
  createForestSource,
  DOCUMENT_TEXTS,
  FIRST_SESSION,
  IMAGE_ID,
  imageMessage,
  fixtureLog,
  NOTES_PATH,
  OTHER_PATH,
  SECOND_SESSION,
  SOURCE_HEADER,
  TOMBSTONE_SESSION,
  unpack,
  userMessage,
  documentMetadata,
  type ExportHostOptions,
} from './fixtures.ts'

const GENERATOR = { name: 'dsh-better-quotes', version: '0.5.6' }

/** One complete export over the fixture forest. */
async function exportFixture(options: ExportHostOptions = {}) {
  const { host, recordings } = createExportHost(options)
  const source = createForestSource(createForest())
  const zip = await buildSharePackage(host, source, { generator: GENERATOR })
  return { zip, package: unpack(zip), recordings, source }
}

describe('share package export', () => {
  it('share package carries the snapshot yaml byte identical to generateSnapshot', async () => {
    const { package: unpacked } = await exportFixture()

    // One forest capture, one instant: the package's snapshot is the registry export's own text.
    const expected = generateSnapshot(createForest(), () => new Date('2026-05-06T07:08:09.000Z'))
    expect(unpacked.text(SHARE_SNAPSHOT_FILENAME)).toBe(expected)
  })

  it('share package indexes every snapshot session and document in the manifest', async () => {
    const { package: unpacked } = await exportFixture()
    const manifest = parseShareManifest(JSON.parse(unpacked.text(SHARE_MANIFEST_FILENAME)))

    const snapshot = parseYaml(unpacked.text(SHARE_SNAPSHOT_FILENAME)) as {
      forest: { root: { path: string }; nodes: { id: string; kind: string; tombstone?: boolean }[] }[]
    }
    const snapshotSessions = snapshot.forest
      .flatMap(tree => tree.nodes)
      .filter(node => node.kind === 'session' && node.tombstone !== true)
      .map(node => node.id)
      .sort()
    const snapshotDocuments = snapshot.forest.map(tree => tree.root.path).sort()

    expect(manifest.sessions.map(session => session.id)).toEqual(snapshotSessions)
    expect(manifest.sessions.every(session => session.status === 'included')).toBe(true)
    expect(manifest.documents.map(document => document.path)).toEqual(snapshotDocuments)
    // Every indexed entry is really in the archive, and the tombstone is indexed by neither.
    for (const session of manifest.sessions) expect(unpacked.has(session.log)).toBe(true)
    for (const document of manifest.documents) expect(unpacked.has(document.file ?? '')).toBe(true)
    expect(unpacked.order.some(path => path.includes(TOMBSTONE_SESSION))).toBe(false)
    expect(unpacked.order.some(path => path.startsWith(`${SHARE_DOCUMENTS_DIRECTORY}/`))).toBe(true)
  })

  it('share package serializes each indexed session through session-log-export helpers', async () => {
    const { package: unpacked } = await exportFixture()
    const log = unpacked.text(`sessions/${FIRST_SESSION}/session.v4.jsonl`)

    const lines = log.split('\n')
    expect(lines.at(-1)).toBe('')
    const header = JSON.parse(lines[0] ?? '') as { type: string; id: string }
    expect(header).toMatchObject({ type: 'session', id: FIRST_SESSION })
    // The serializer's canonical shape: one header line, then one line per logged event.
    expect(JSON.parse(lines[1] ?? '')).toMatchObject({ type: 'user/message' })
    expect(lines.filter(line => line !== '')).toHaveLength(2)
  })

  it('share package export performs no registry write and no session mutation', async () => {
    const forest = createForest()
    const writes: string[] = []
    const source = {
      forest: () => [...forest],
      recordFork: () => { writes.push('recordFork') },
      tombstone: () => { writes.push('tombstone') },
      rebuild: () => { writes.push('rebuild') },
    }
    const { host, recordings } = createExportHost()

    await buildSharePackage(host, source, { generator: GENERATOR })

    expect(writes).toEqual([])
    expect(recordings.appends.count).toBe(0)
    // Reads only: each log is opened for reading, and nothing is written back to the source machine.
    expect(recordings.opens).toEqual([
      { id: FIRST_SESSION, access: 'read' },
      { id: SECOND_SESSION, access: 'read' },
    ])
  })

  it('share package keeps source machine header fields verbatim', async () => {
    const { package: unpacked } = await exportFixture()

    const header = JSON.parse(unpacked.text(`sessions/${FIRST_SESSION}/session.v4.jsonl`).split('\n')[0] ?? '') as Record<string, unknown>
    expect(header['cwd']).toBe(SOURCE_HEADER.cwd)
    expect(header['agentPreset']).toBe(SOURCE_HEADER.agentPreset)
  })

  it('share package reads a not-found error from another package copy by name', async () => {
    // The Host's persistence can come from a second copy of the package, so its not-found class is not the
    // class this side imports; the export still reports the log missing instead of failing the package.
    const { package: unpacked } = await exportFixture({ foreignMissingSessions: [SECOND_SESSION] })
    const manifest = parseShareManifest(JSON.parse(unpacked.text(SHARE_MANIFEST_FILENAME)))

    expect(manifest.sessions).toEqual([
      { id: FIRST_SESSION, log: `sessions/${FIRST_SESSION}/session.v4.jsonl`, status: 'included' },
      { id: SECOND_SESSION, log: `sessions/${SECOND_SESSION}/session.v4.jsonl`, status: 'missing' },
    ])
    expect(unpacked.has(`sessions/${SECOND_SESSION}/session.v4.jsonl`)).toBe(false)
  })

  it('share package reports a missing session log instead of dropping the node', async () => {
    const { package: unpacked } = await exportFixture({ missingSessions: [SECOND_SESSION] })
    const manifest = parseShareManifest(JSON.parse(unpacked.text(SHARE_MANIFEST_FILENAME)))

    expect(manifest.sessions).toEqual([
      { id: FIRST_SESSION, log: `sessions/${FIRST_SESSION}/session.v4.jsonl`, status: 'included' },
      { id: SECOND_SESSION, log: `sessions/${SECOND_SESSION}/session.v4.jsonl`, status: 'missing' },
    ])
    expect(unpacked.has(`sessions/${SECOND_SESSION}/session.v4.jsonl`)).toBe(false)
    // The tree still carries the node and its quote: only the transcript is absent.
    expect(unpacked.text(SHARE_SNAPSHOT_FILENAME)).toContain(SECOND_SESSION)
  })

  it('share package reports an unreadable document instead of skipping silently', async () => {
    const { package: unpacked } = await exportFixture({
      unreadableDocuments: [NOTES_PATH],
      oversizedDocuments: [OTHER_PATH],
    })
    const manifest = parseShareManifest(JSON.parse(unpacked.text(SHARE_MANIFEST_FILENAME)))

    expect(manifest.documents).toEqual([
      { rootDocumentId: NOTES_PATH, path: NOTES_PATH, contentHash: 'captured-hash', status: 'unreadable' },
      { rootDocumentId: OTHER_PATH, path: OTHER_PATH, status: 'unreadable' },
    ])
    // Neither document wrote a content entry, and the rest of the package still exported.
    expect(unpacked.order.filter(path => path.startsWith(`${SHARE_DOCUMENTS_DIRECTORY}/`))).toEqual([])
    expect(unpacked.has(`sessions/${FIRST_SESSION}/session.v4.jsonl`)).toBe(true)
  })

  it('share package includes an attachment missing notice for unreadable references', async () => {
    const { package: unpacked } = await exportFixture({
      missingAttachments: [IMAGE_ID],
      logs: {
        [FIRST_SESSION]: fixtureLog(FIRST_SESSION, { events: [userMessage(documentMetadata(NOTES_PATH, 'q')), imageMessage(IMAGE_ID)] }),
        [SECOND_SESSION]: fixtureLog(SECOND_SESSION, { events: [userMessage(documentMetadata(OTHER_PATH, 'o'))] }),
      },
    })

    const notice = unpacked.text(`sessions/${FIRST_SESSION}/attachments-missing.txt`)
    // The notice names the pool path the log referenced and why the store could not read it.
    expect(notice.split('\n')[0]?.split('\t')[0]).toBe(`media/${IMAGE_ID}.png`)
    expect(notice).toContain('is gone')
    // The transcript itself is still packaged.
    expect(unpacked.has(`sessions/${FIRST_SESSION}/session.v4.jsonl`)).toBe(true)
  })

  it('share package captures one forest for snapshot and index', async () => {
    const forest = createForest()
    const source = createForestSource(forest)
    const { host } = createExportHost()

    const entries = await buildSharePackageEntries(host, source, { generator: GENERATOR })

    expect(source.captures).toHaveLength(1)
    const manifest = parseShareManifest(JSON.parse(new TextDecoder().decode(entries.find(entry => entry.path === SHARE_MANIFEST_FILENAME)?.bytes)))
    const snapshot = parseYaml(new TextDecoder().decode(entries.find(entry => entry.path === SHARE_SNAPSHOT_FILENAME)?.bytes)) as {
      forest: { root: { path: string }; nodes: { id: string; kind: string; tombstone?: boolean }[] }[]
    }
    expect(manifest.documents.map(document => document.path).sort()).toEqual(snapshot.forest.map(tree => tree.root.path).sort())
    expect(manifest.sessions.map(session => session.id).sort()).toEqual(
      snapshot.forest
        .flatMap(tree => tree.nodes)
        .filter(node => node.kind === 'session' && node.tombstone !== true)
        .map(node => String(node.id))
        .sort(),
    )
  })

  it('share package entry order is deterministic', async () => {
    const { host } = createExportHost()
    const first = await buildSharePackageEntries(host, createForestSource(createForest()), { generator: GENERATOR })
    const second = await buildSharePackageEntries(host, createForestSource(createForest()), { generator: GENERATOR })

    expect(first.map(entry => entry.path)).toEqual(second.map(entry => entry.path))
    // manifest, snapshot, then documents by root document, sessions by id, and the pool by path.
    expect(first.map(entry => entry.path)).toEqual([
      SHARE_MANIFEST_FILENAME,
      SHARE_SNAPSHOT_FILENAME,
      `${SHARE_DOCUMENTS_DIRECTORY}/000-notes.md`,
      `${SHARE_DOCUMENTS_DIRECTORY}/001-other.md`,
      `sessions/${FIRST_SESSION}/session.v4.jsonl`,
      `sessions/${SECOND_SESSION}/session.v4.jsonl`,
    ])
    const snapshot = (entries: readonly { path: string; bytes: Uint8Array }[]) =>
      new TextDecoder().decode(entries.find(entry => entry.path === SHARE_SNAPSHOT_FILENAME)?.bytes)
    expect(snapshot(first)).toBe(snapshot(second))
  })

  it('share package deduplicates content addressed media across sessions', async () => {
    const { package: unpacked } = await exportFixture({
      logs: {
        [FIRST_SESSION]: fixtureLog(FIRST_SESSION, { events: [userMessage(documentMetadata(NOTES_PATH, 'q')), imageMessage(IMAGE_ID)] }),
        [SECOND_SESSION]: fixtureLog(SECOND_SESSION, { events: [userMessage(documentMetadata(OTHER_PATH, 'o')), imageMessage(IMAGE_ID)] }),
      },
    })

    const media = unpacked.order.filter(path => path.startsWith('media/'))
    expect(media).toEqual([`media/${IMAGE_ID}.png`])
  })

  it('share package rejects divergent bytes for one content addressed path', async () => {
    const { host } = createExportHost({
      divergentMedia: true,
      logs: {
        [FIRST_SESSION]: fixtureLog(FIRST_SESSION, { events: [userMessage(documentMetadata(NOTES_PATH, 'q')), imageMessage(IMAGE_ID)] }),
        [SECOND_SESSION]: fixtureLog(SECOND_SESSION, { events: [userMessage(documentMetadata(OTHER_PATH, 'o')), imageMessage(IMAGE_ID)] }),
      },
    })

    await expect(buildSharePackage(host, createForestSource(createForest()), { generator: GENERATOR }))
      .rejects.toThrow(expect.objectContaining({ code: 'divergent-content' }))
    await expect(buildSharePackage(host, createForestSource(createForest()), { generator: GENERATOR }))
      .rejects.toBeInstanceOf(ShareExportError)
  })

  it('share package export stops on abort', async () => {
    const { host } = createExportHost()
    const controller = new AbortController()
    controller.abort()

    await expect(buildSharePackage(host, createForestSource(createForest()), { generator: GENERATOR, signal: controller.signal }))
      .rejects.toThrow(/abort/iu)
  })

  it('share package carries each root document text untouched', async () => {
    const { package: unpacked } = await exportFixture()

    expect(unpacked.text(`${SHARE_DOCUMENTS_DIRECTORY}/000-notes.md`)).toBe(DOCUMENT_TEXTS[NOTES_PATH])
    expect(unpacked.text(`${SHARE_DOCUMENTS_DIRECTORY}/001-other.md`)).toBe(DOCUMENT_TEXTS[OTHER_PATH])
  })
})
