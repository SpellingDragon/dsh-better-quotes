// @vitest-environment jsdom
/**
 * Browser stub context and package bytes for the share viewer's cases.
 *
 * The stub context is shaped like the browser root — a slot registry that removes an entry when its disposer
 * runs, a layout that records panel selections, and a locale registry — so the cases drive the real
 * `registerShare` and render the component it seated. The package is built from the same manifest and
 * snapshot builders the export uses, so a case reads a package the production pipeline can actually produce.
 * @module tests/share/client-stub
 */
import type { Context } from '@deepseek-ai/cordis'
import { buildShareManifest } from '../../src/share/manifest.ts'
import { toDocumentForest } from '../../src/lineage/snapshot.ts'
import {
  NodeId,
  RootDocumentId,
  type LineageSnapshot,
  type LineageTree,
} from '../../src/lineage/types.ts'
import { registerShare } from '../../src/client/share/registration.ts'
import type { SharePanelInjected } from '../../src/client/share/SharePanel.tsx'
import type { ShareStoreHandle } from '../../src/client/share/share-store.ts'
import { en, NS, zh } from '../../src/client/share/locales.ts'
import { SHARE_MANIFEST_FILENAME, SHARE_SNAPSHOT_FILENAME } from '../../src/share/transport.ts'
import { fixtureLog, transcriptText, userMessage, documentMetadata, zipText } from './fixtures.ts'

/** Root document of the packaged tree. */
export const NOTES_ROOT = '/docs/notes.md'

/** Root document of the second packaged tree. */
export const OTHER_ROOT = '/docs/other.md'

/** Packaged session that opens as a transcript. */
export const SHARE_SESSION = 'child-1'

/** Packaged session that is a tombstone and opens nothing. */
export const TOMBSTONE_SESSION = 'child-2'

const GENERATED_AT = '2026-05-06T07:08:09.000Z'
const NOTES_TEXT = '# Notes\n\nThe first quote lives here.\n'
const NOTES_LOG = `sessions/${SHARE_SESSION}/session.v4.jsonl`
const TOMBSTONE_LOG = `sessions/${TOMBSTONE_SESSION}/session.v4.jsonl`
const NOTES_ENTRY = 'documents/000-notes.md'
const OTHER_ENTRY = 'documents/001-other.md'

/** The snapshot forest the packaged trees carry. */
export function shareSnapshotForest(): LineageTree[] {
  return [
    {
      root: { kind: 'document', id: RootDocumentId(NOTES_ROOT), path: NOTES_ROOT, contentHash: 'captured-hash' },
      nodes: [
        { id: NodeId(NOTES_ROOT), kind: 'document' },
        { id: NodeId(SHARE_SESSION), kind: 'session', title: 'First child' },
        { id: NodeId(TOMBSTONE_SESSION), kind: 'session', tombstone: true },
      ],
      edges: [{
        childSessionId: SHARE_SESSION,
        rootDocumentId: RootDocumentId(NOTES_ROOT),
        parentNode: { kind: 'document', id: NodeId(NOTES_ROOT) },
        quote: 'first quote',
        anchor: { exact: 'first quote', prefix: '', suffix: '', offsetHint: 4 },
        createdAt: '2026-01-01T00:00:00.000Z',
      }],
    },
    {
      root: { kind: 'document', id: RootDocumentId(OTHER_ROOT), path: OTHER_ROOT },
      nodes: [
        { id: NodeId(OTHER_ROOT), kind: 'document' },
        { id: NodeId('child-9'), kind: 'session' },
      ],
      edges: [],
    },
  ]
}

/**
 * The snapshot a packaged build carries.
 * @returns a version 1 snapshot over the fixture forest.
 */
export function shareSnapshot(): LineageSnapshot {
  return { version: 1, generatedAt: GENERATED_AT, forest: toDocumentForest(shareSnapshotForest()) }
}

/**
 * Build one valid package's Zip bytes, with an override hook for the cases that break it.
 * @param overrides - entries that replace or remove one entry (a `null` value removes it).
 * @returns the package bytes.
 */
export function sharePackageBytes(overrides: Readonly<Record<string, string | null>> = {}): Uint8Array {
  const snapshot = shareSnapshot()
  const entries: Record<string, string> = {
    [SHARE_MANIFEST_FILENAME]: JSON.stringify(buildShareManifest({
      generatedAt: GENERATED_AT,
      generator: { name: 'dsh-better-quotes', version: '0.5.6' },
      sessions: [
        { id: SHARE_SESSION, log: NOTES_LOG, status: 'included' },
        { id: TOMBSTONE_SESSION, log: TOMBSTONE_LOG, status: 'included' },
      ],
      documents: [
        { rootDocumentId: NOTES_ROOT, path: NOTES_ROOT, file: NOTES_ENTRY, status: 'included' },
        { rootDocumentId: OTHER_ROOT, path: OTHER_ROOT, file: OTHER_ENTRY, status: 'included' },
      ],
    })),
    // JSON is valid YAML, so the generated forest travels into the snapshot entry verbatim.
    [SHARE_SNAPSHOT_FILENAME]: `version: 1\ngeneratedAt: ${GENERATED_AT}\nforest: ${JSON.stringify(snapshot.forest)}\n`,
    [NOTES_LOG]: transcriptText(fixtureLog(SHARE_SESSION, {
      events: [
        userMessage(documentMetadata(NOTES_ROOT, 'first quote')),
        {
          type: 'assistant/message',
          seq: 1,
          time: 1_767_225_602_000,
          data: { message: { id: 'answer-1', role: 'assistant', content: [{ type: 'text', text: 'The answer.' }] } },
        },
        { type: 'tool/call', seq: 2, time: 1_767_225_603_000, data: { id: 'call-1', name: 'read_file' } },
      ],
    })),
    [TOMBSTONE_LOG]: transcriptText(fixtureLog(TOMBSTONE_SESSION)),
    [NOTES_ENTRY]: NOTES_TEXT,
    [OTHER_ENTRY]: '# Other\n',
  }
  for (const [path, value] of Object.entries(overrides)) {
    if (value === null) delete entries[path]
    else entries[path] = value
  }
  return zipText(entries)
}

/** One registration seat the stub recorded. */
interface StubEntry {
  readonly options: Record<string, unknown>
  readonly component: unknown
}

/** A browser root context shaped like the one the plugin runs in. */
export interface ShareStub {
  readonly ctx: Context
  readonly entries: Record<string, StubEntry[]>
  /** Every panel selection the registration asked the frame for. */
  readonly selections: (string | null)[]
  /** Copy registrations the plugin made. */
  readonly locales: { readonly name: string; readonly dictionaries: unknown }[]
  entry(name: string): StubEntry
  /** The store handle the panel registration was seated with. */
  store(): ShareStoreHandle
  face(): SharePanelInjected
  dispose(): void
}

/** The translate function the stub locale service binds, mirroring the shipped dictionary. */
export function translate(key: string, params?: Record<string, unknown>): string {
  let text = (zh as Readonly<Record<string, string>>)[key] ?? key
  for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, String(value))
  return text
}

/**
 * Register the share viewer on a stub context.
 * @returns the started registration and what it contributed.
 */
export function createShareStub(): ShareStub {
  const entries: Record<string, StubEntry[]> = {}
  const selections: (string | null)[] = []
  const locales: { readonly name: string; readonly dictionaries: unknown }[] = []
  const register = (options: Record<string, unknown>, component: unknown): (() => void) => {
    const name = String(options['name'])
    const entry: StubEntry = { options, component }
    entries[name] = [...(entries[name] ?? []), entry]
    return () => {
      entries[name] = (entries[name] ?? []).filter(candidate => candidate !== entry)
    }
  }
  const ctx = {
    locale: {
      register: (name: string, dictionaries: unknown) => {
        locales.push({ name, dictionaries })
        return () => undefined
      },
      bind: () => translate,
    },
    slots: {
      inject: (_name: string, contribute: () => () => void) => contribute(),
      register,
    },
    layout: {
      selectPanel: (panelId: string | null) => { selections.push(panelId) },
    },
  } as unknown as Context
  const dispose = registerShare(ctx)
  const entry = (name: string): StubEntry => {
    const found = entries[name]?.[0]
    if (found === undefined) throw new Error(`no ${name} entry is registered`)
    return found
  }
  return {
    ctx,
    entries,
    selections,
    locales,
    entry,
    store: () => entry('main').options['store'] as ShareStoreHandle,
    face: () => (entry('main').options['inject'] as () => SharePanelInjected)(),
    dispose,
  }
}

export { en, NS, zh }
