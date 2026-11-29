/**
 * Translation index reader: catalog → index → on-demand unit bodies, with a missing file an
 * answer, a too-large accumulation a named report, and a broken refresh never flattening the last
 * ready value into an empty translation.
 *
 * The page reader fakes the workspace-file Remote over one mutable file map, shaped as the
 * `WorkspaceFileText` pages the Host serves.
 */
import { describe, expect, it } from 'vitest'
import type { WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  readTranslationCatalog,
  readTranslationIndex,
  readTranslationUnit,
  TranslationReadError,
  type TranslationFileRead,
} from '../src/client/reading/translation-index.ts'
import {
  translationCatalogPath,
  translationIndexPath,
  translationTextHash,
  translationIdOf,
  translationUnitPath,
  type TranslationCatalog,
  type TranslationIndex,
  type TranslationUnitBody,
} from '../src/lineage/translation.ts'

const sessionId = SessionId('session-reader')
const ROOT = '/docs/book.pdf'
const TRANSLATION_ID = String(translationIdOf(ROOT, 'hash-1', 'zh'))
const UPDATED_AT = '2026-03-04T05:06:07.000Z'

const CATALOG: TranslationCatalog = {
  version: 2,
  rootDocumentId: ROOT,
  translations: [{
    translationId: TRANSLATION_ID,
    language: 'zh',
    languageLabel: '中文',
    provider: 'deepseek',
    model: 'deepseek-chat',
    modelName: 'DeepSeek Chat',
    engineSessionId: 'engine-1',
    state: 'translating',
    ready: 2,
    total: 3,
    updatedAt: UPDATED_AT,
  }],
  updatedAt: UPDATED_AT,
}

const INDEX: TranslationIndex = {
  version: 2,
  translationId: TRANSLATION_ID,
  documentPath: ROOT,
  rootDocumentId: ROOT,
  contentHash: 'hash-1',
  language: 'zh',
  languageLabel: '中文',
  provider: 'deepseek',
  model: 'deepseek-chat',
  modelName: 'DeepSeek Chat',
  engineSessionId: 'engine-1',
  state: 'translating',
  units: [
    {
      id: 'page-1',
      sourceHash: 'source-1',
      kind: 'page',
      page: 1,
      sourceOffset: 0,
      sourceLength: 100,
      status: 'ready',
      textHash: translationTextHash('第一页的译文'),
      engineSeq: 3,
      engineMessageId: 'assistant-3',
      updatedAt: UPDATED_AT,
    },
    {
      id: 'page-2',
      sourceHash: 'source-2',
      kind: 'page',
      page: 2,
      sourceOffset: 100,
      sourceLength: 120,
      status: 'ready',
      textHash: translationTextHash('第二页的译文'),
      engineSeq: 5,
      engineMessageId: 'assistant-5',
      updatedAt: UPDATED_AT,
    },
    {
      id: 'page-3',
      sourceHash: 'source-3',
      kind: 'page',
      page: 3,
      sourceOffset: 220,
      sourceLength: 90,
      status: 'missing',
      updatedAt: UPDATED_AT,
    },
  ],
  updatedAt: UPDATED_AT,
}

const BODY_1: TranslationUnitBody = {
  text: '第一页的译文',
  textHash: translationTextHash('第一页的译文'),
  engineSeq: 3,
  engineMessageId: 'assistant-3',
  updatedAt: UPDATED_AT,
}

const BODY_2: TranslationUnitBody = {
  text: '第二页的译文',
  textHash: translationTextHash('第二页的译文'),
  engineSeq: 5,
  engineMessageId: 'assistant-5',
  updatedAt: UPDATED_AT,
}

function unitPath(unitId: string): string {
  return translationUnitPath(TRANSLATION_ID, unitId)
}

/** The readable projection of one translated document: catalog, index, and both ready bodies. */
function projectionFiles(): Map<string, string> {
  const files = new Map<string, string>()
  const put = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`
  files.set(translationCatalogPath(ROOT), put(CATALOG))
  files.set(translationIndexPath(TRANSLATION_ID), put(INDEX))
  files.set(unitPath('page-1'), put(BODY_1))
  files.set(unitPath('page-2'), put(BODY_2))
  return files
}

/** One page as the workspace-file Remote reports it. */
function pageOf(version: string, offset: number, text: string, lines: number, eof: boolean): WorkspaceFileText {
  return { absolutePath: '/workspace/translation', version, offset, text, lines, eof }
}

interface ReadCall {
  readonly path: string
  readonly offset: number
}

/** Page reader over one mutable file map, cut into `pageSize`-line pages the way the Host reads. */
function pageReader(files: Map<string, string>, pageSize = 200): { read: TranslationFileRead; calls: ReadCall[] } {
  const calls: ReadCall[] = []
  const read: TranslationFileRead = async (_sessionId, path, range) => {
    const offset = range.offset ?? 1
    calls.push({ path, offset })
    const text = files.get(path)
    if (text === undefined) {
      return { ok: false, error: { code: 'workspace-file/not-found', message: `no entry at "${path}"` } }
    }
    const lines = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n')
    const start = offset - 1
    const slice = lines.slice(start, start + pageSize)
    return {
      ok: true,
      value: pageOf('version-1', offset, slice.join('\n'), slice.length, start + slice.length >= lines.length),
    }
  }
  return { read, calls }
}

async function failureOf(operation: Promise<unknown>): Promise<TranslationReadError> {
  try {
    await operation
  } catch (cause) {
    if (cause instanceof TranslationReadError) return cause
    throw cause
  }
  throw new Error('expected the translation read to fail')
}

describe('translation index reader', () => {
  it('reports an index the engine has not written yet as nothing', async () => {
    const empty = pageReader(new Map())
    expect(await readTranslationIndex(empty.read, sessionId, TRANSLATION_ID)).toBeUndefined()
    expect(empty.calls.map(call => call.path)).toEqual([translationIndexPath(TRANSLATION_ID)])
  })

  it('reads an index and its unit files', async () => {
    const files = projectionFiles()
    const { read } = pageReader(files)

    expect(await readTranslationCatalog(read, sessionId, ROOT)).toEqual(CATALOG)
    expect(await readTranslationIndex(read, sessionId, TRANSLATION_ID)).toEqual(INDEX)
    expect(await readTranslationUnit(read, sessionId, TRANSLATION_ID, 'page-1')).toEqual(BODY_1)
    expect(await readTranslationUnit(read, sessionId, TRANSLATION_ID, 'page-2')).toEqual(BODY_2)
    // A unit with no body file is the placeholder the reader shows, not a failure.
    expect(await readTranslationUnit(read, sessionId, TRANSLATION_ID, 'page-3')).toBeUndefined()
    // A document with no catalog has no translation node yet.
    expect(await readTranslationCatalog(read, sessionId, '/docs/other.pdf')).toBeUndefined()
  })

  it('reports too-large instead of an empty translation', async () => {
    const oversized = projectionFiles()
    oversized.set(translationIndexPath(TRANSLATION_ID), 'x'.repeat(1024 * 1024 + 1))
    const single = await failureOf(readTranslationIndex(pageReader(oversized).read, sessionId, TRANSLATION_ID))
    expect(single.code).toBe('too-large')
    expect(single.message).toContain(translationIndexPath(TRANSLATION_ID))

    // The same bound holds over an accumulation of pages, not only one oversized page.
    const paged = projectionFiles()
    // Two 600k lines, one page per line: each page stays small, the accumulation crosses the bound.
    paged.set(translationCatalogPath(ROOT), `${'x'.repeat(600_000)}\n${'x'.repeat(600_000)}`)
    const reader = pageReader(paged, 1)
    const accumulated = await failureOf(readTranslationCatalog(reader.read, sessionId, ROOT))
    expect(accumulated.code).toBe('too-large')
    expect(reader.calls.length).toBeGreaterThan(1)
  })

  it('loads only the units a change names', async () => {
    const files = projectionFiles()
    const { read, calls } = pageReader(files)

    expect(await readTranslationUnit(read, sessionId, TRANSLATION_ID, 'page-1')).toEqual(BODY_1)
    expect(await readTranslationUnit(read, sessionId, TRANSLATION_ID, 'page-2')).toEqual(BODY_2)

    // A change that names pages 1 and 2 never asks for the units it does not name.
    expect(calls.map(call => call.path)).toContain(unitPath('page-1'))
    expect(calls.map(call => call.path)).toContain(unitPath('page-2'))
    expect(calls.map(call => call.path)).not.toContain(unitPath('page-3'))
  })

  it('keeps the last ready unit when a watch refresh fails', async () => {
    const files = projectionFiles()
    const { read } = pageReader(files)

    const first = await readTranslationUnit(read, sessionId, TRANSLATION_ID, 'page-1')
    expect(first).toEqual(BODY_1)

    // The watch fires and the refresh finds a body file that is no longer parseable JSON.
    files.set(unitPath('page-1'), 'not json')
    const failure = await failureOf(readTranslationUnit(read, sessionId, TRANSLATION_ID, 'page-1'))
    expect(failure.code).toBe('unreadable')

    // The already-read value stays what it was, instead of being flattened into empty or missing.
    expect(first?.text).toBe('第一页的译文')
    // A missing body is still undefined, so the reader can tell it apart from a broken refresh.
    expect(await readTranslationUnit(read, sessionId, TRANSLATION_ID, 'page-3')).toBeUndefined()
  })
})
