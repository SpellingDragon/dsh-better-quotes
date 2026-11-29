/**
 * Translation projection store: a submitted batch pairs with its session's next text-bearing answer,
 * every unit the reply names lands as one ready body and every unit it omits fails retryable, and a
 * `model/selection` event moves the model the node records without moving the node's identity.
 *
 * The events are the minimal shapes the append feed delivers: `user/message` with text blocks carrying
 * the engine manifest or a batch, `assistant/message` with a message whose text blocks hold the JSON
 * reply, and `model/selection` with the route it names. Only the write side is faked, with the same
 * in-memory Map the bridge suite uses.
 */
import { describe, expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  applyEngineEvent,
  createTranslationProjectionStore,
  observeTranslations,
  rebuildFromSessions,
  rebuildTranslationProjections,
  type TranslationEngineLogEvent,
  type TranslationSessionScan,
  type TranslationEngineSession,
  type TranslationProjectionDeps,
  type TranslationProjectionStore,
} from '../src/lineage/translation-store.ts'
import {
  TRANSLATION_ENGINE_CLOSE,
  TRANSLATION_ENGINE_OPEN,
  formatTranslationBatch,
  formatTranslationEnvelope,
  isTranslationCatalog,
  translationCatalogPath,
  translationIndexPath,
  translationTextHash,
  translationIdOf,
  translationUnitPath,
  type TranslationCatalog,
  type TranslationEngineManifest,
  type TranslationIndex,
  type TranslationUnitBody,
} from '../src/lineage/translation.ts'

const ENGINE_SESSION = SessionId('engine-1')
const ROOT = '/docs/book.pdf'
const TRANSLATION_ID = String(translationIdOf(ROOT, 'hash-1', 'zh'))
const WORKSPACE = '/ws/alpha'
const EVENT_TIME = Date.parse('2026-03-04T05:06:07.000Z')
const UPDATED_AT = '2026-03-04T05:06:07.000Z'

const MANIFEST: TranslationEngineManifest = {
  translationId: TRANSLATION_ID,
  documentPath: ROOT,
  rootDocumentId: ROOT,
  contentHash: 'hash-1',
  language: 'zh',
  languageLabel: '中文',
  provider: 'deepseek',
  model: 'deepseek-chat',
  modelName: 'DeepSeek Chat',
  units: [
    { id: 'page-1', sourceHash: 'source-1', kind: 'page', page: 1, sourceOffset: 0, sourceLength: 100 },
    { id: 'page-2', sourceHash: 'source-2', kind: 'page', page: 2, sourceOffset: 100, sourceLength: 120 },
  ],
}

type UnitId = 'page-1' | 'page-2'

/** Paths every assertion reads: the workspace root joined with each relative projection path. */
function pathsOf(workspace = WORKSPACE): { index: string; body1: string; body2: string; catalog: string } {
  return {
    index: [workspace, translationIndexPath(TRANSLATION_ID)].join('/'),
    body1: [workspace, translationUnitPath(TRANSLATION_ID, 'page-1')].join('/'),
    body2: [workspace, translationUnitPath(TRANSLATION_ID, 'page-2')].join('/'),
    catalog: [workspace, translationCatalogPath(ROOT)].join('/'),
  }
}

/** The manifest message an engine session's log opens with. */
function engineEvent(seq: number): TranslationEngineLogEvent {
  return userEvent(seq, formatTranslationEnvelope(TRANSLATION_ENGINE_OPEN, TRANSLATION_ENGINE_CLOSE, MANIFEST))
}

/** One submitted batch message: the units it asks for, formatted the way the apply world sends them. */
function batchEvent(seq: number, unitIds: readonly UnitId[]): TranslationEngineLogEvent {
  return userEvent(seq, formatTranslationBatch(TRANSLATION_ID, unitIds.map(unitId => ({
    id: unitId,
    kind: 'page' as const,
    page: unitId === 'page-1' ? 1 : 2,
    sourceText: `source of ${unitId}`,
  }))))
}

function userEvent(seq: number, text: string): TranslationEngineLogEvent {
  return {
    type: 'user/message',
    seq,
    time: EVENT_TIME,
    data: { id: `user-${String(seq)}`, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } },
  }
}

/** One assistant answer whose message holds the given content blocks. */
function assistantEvent(seq: number, blocks: readonly unknown[]): TranslationEngineLogEvent {
  return {
    type: 'assistant/message',
    seq,
    time: EVENT_TIME,
    data: {
      turn: 1,
      step: Math.ceil(seq / 2),
      message: { id: `assistant-${String(seq)}`, role: 'assistant', content: blocks, source: { kind: 'model' } },
      stream: [],
    },
  }
}

function answer(seq: number, text: string): TranslationEngineLogEvent {
  return assistantEvent(seq, [{ type: 'text', text }])
}

/** One structured batch reply: the JSON object the apply world asks the model for. */
function reply(seq: number, translations: Readonly<Record<string, string>>): TranslationEngineLogEvent {
  const units = Object.entries(translations).map(([id, translation]) => ({ id, translation }))
  return answer(seq, JSON.stringify({ units }))
}

/** One assistant answer that carries only a tool call and no visible text. */
function toolOnlyAnswer(seq: number): TranslationEngineLogEvent {
  return assistantEvent(seq, [{ type: 'tool-call', callId: 'call-1', name: 'read_file', arguments: '{}' }])
}

/** One observed model change: the route the engine session runs from the next model step. */
function selectionEvent(seq: number, provider: string, model: string): TranslationEngineLogEvent {
  return { type: 'model/selection', seq, time: EVENT_TIME, data: { provider, model } }
}

/** One attempt the engine ended with an error instead of an answer. */
function attemptFailure(seq: number, message: string, code?: string): TranslationEngineLogEvent {
  return {
    type: 'assistant/attempt',
    seq,
    time: EVENT_TIME,
    data: {
      turn: 1,
      step: 1,
      stream: [{
        type: 'chunk',
        chunk: { type: 'finish', reason: { kind: 'error', failure: { message, ...(code === undefined ? {} : { code }) } } },
      }],
    },
  }
}

/** One model step's actual route, as a restarted engine logs it. */
function requestHeader(seq: number, provider: string, model: string): TranslationEngineLogEvent {
  return {
    type: 'request/header',
    seq,
    time: EVENT_TIME,
    data: { header: { config: { provider, model } } },
  }
}

interface FakeFsOptions {
  readonly workspaces?: readonly string[]
  readonly fenced?: readonly string[]
}

interface FakeFs {
  readonly deps: TranslationProjectionDeps
  readonly files: Map<string, string>
  readonly logs: { readonly level: string; readonly message: string }[]
}

/** Write side of the bridge face: resolve joins the root, writeText lands bytes in the Map. */
function createFakeFs(options: FakeFsOptions = {}): FakeFs {
  const files = new Map<string, string>()
  const logs: { level: string; message: string }[] = []
  const workspaces = options.workspaces ?? [WORKSPACE]
  const deps: TranslationProjectionDeps = {
    fs: {
      resolve: async (path: string, resolveOptions?: { readonly cwd?: string }) => ({
        targetKey: [resolveOptions?.cwd ?? '', path].filter(part => part !== '').join('/'),
      }),
      readText: async (target: { readonly targetKey: string }) => {
        const content = files.get(target.targetKey)
        if (content === undefined) throw Object.assign(new Error('not found'), { code: 'workspace-file/not-found' })
        return content
      },
      writeText: async (target: { readonly targetKey: string }, content: string) => {
        if (options.fenced?.some(root => target.targetKey.startsWith(`${root}/`)) === true) {
          throw Object.assign(
            new Error(`cannot write "${target.targetKey}": file access denied under workspace-write mode`),
            { code: 'FS_SANDBOX_DENIED' },
          )
        }
        files.set(target.targetKey, content)
      },
    },
    workspaceRegistry: { list: () => workspaces.map(path => ({ path })) },
    sandboxPolicy: undefined,
    logger: () => ({
      debug: (format: unknown) => logs.push({ level: 'debug', message: String(format) }),
      warn: (format: unknown) => logs.push({ level: 'warn', message: String(format) }),
      error: (format: unknown) => logs.push({ level: 'error', message: String(format) }),
    }),
  }
  return { deps, files, logs }
}

function storeOf(fs: FakeFs): TranslationProjectionStore {
  return createTranslationProjectionStore(fs.deps)
}

function readJson(files: Map<string, string>, path: string): TranslationIndex | TranslationCatalog | TranslationUnitBody {
  return JSON.parse(files.get(path) ?? '{}') as TranslationIndex | TranslationCatalog | TranslationUnitBody
}

/** The index a previous Host process left on disk: every unit still missing. */
function indexFixture(): TranslationIndex {
  return {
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
    units: MANIFEST.units.map(unit => ({ ...unit, status: 'missing' as const })),
    updatedAt: UPDATED_AT,
  }
}

/** The happy-path log one engine session holds after both pages were answered in one batch. */
function fullLog(): readonly TranslationEngineLogEvent[] {
  return [
    engineEvent(1),
    batchEvent(2, ['page-1', 'page-2']),
    reply(3, { 'page-1': '第一页的译文', 'page-2': '第二页的译文' }),
  ]
}

describe('translation projection store', () => {
  it('rebuilds a fresh store from persisted engine sessions', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const scan: TranslationSessionScan = {
      listSessions: async () => [{ header: { id: 'engine-1' } }],
      readSession: async () => ({ events: fullLog() }),
    }

    await rebuildFromSessions(scan, store, store.deps.logger('dsh-better-quotes'))

    const index = readJson(fs.files, pathsOf().index) as TranslationIndex
    expect(index.units.slice(0, 2).map(unit => unit.status)).toEqual(['ready', 'ready'])
    const catalog = readJson(fs.files, pathsOf().catalog) as TranslationCatalog
    expect(catalog.translations[0]).toMatchObject({ ready: 2, total: index.units.length })
  })

  it('skips one unreadable engine session without dropping the others', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const scan: TranslationSessionScan = {
      listSessions: async () => [{ header: { id: 'broken' } }, { header: { id: 'engine-1' } }],
      readSession: async (sessionId: string) => {
        if (sessionId === 'broken') throw new Error('session log is unreadable')
        return { events: fullLog() }
      },
    }

    await rebuildFromSessions(scan, store, store.deps.logger('dsh-better-quotes'))

    const index = readJson(fs.files, pathsOf().index) as TranslationIndex
    expect(index.units[0]?.status).toBe('ready')
    expect(fs.logs.some(entry => entry.level === 'warn' && entry.message.includes('broken'))).toBe(true)
  })

  it('pairs a batch with the next assistant message', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()
    const other = { id: SessionId('engine-other') }

    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(1))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(2, ['page-1']))
    // Another session's answer never consumes this session's waiting batch.
    await applyEngineEvent(store, other, reply(9, { 'page-1': '别的会话的回复' }))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(3, { 'page-1': '第一页的译文' }))

    const index = readJson(fs.files, paths.index) as TranslationIndex
    expect(index.units[0]).toMatchObject({
      id: 'page-1',
      status: 'ready',
      textHash: translationTextHash('第一页的译文'),
      engineSeq: 3,
      engineMessageId: 'assistant-3',
    })
    expect(index.units[1]).toMatchObject({ id: 'page-2', status: 'missing' })
  })

  it('does not pair an assistant message that has no batch', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(1))
    const seeded = new Map(fs.files)
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(2, { 'page-1': '没有批次请求的回答' }))
    // No waiting batch means no write at all: the index and catalog stay as the manifest left them.
    expect(fs.files).toEqual(seeded)

    // The ignored answer does not consume anything: the next batch still pairs.
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(3, ['page-1']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(4, { 'page-1': '真正的译文' }))
    const index = readJson(fs.files, paths.index) as TranslationIndex
    expect(index.units[0]).toMatchObject({ status: 'ready', textHash: translationTextHash('真正的译文') })
  })

  it('writes one body per unit of a settled batch', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    for (const event of fullLog()) {
      await applyEngineEvent(store, { id: ENGINE_SESSION }, event)
    }

    const index = readJson(fs.files, paths.index) as TranslationIndex
    expect(index.version).toBe(2)
    expect(index.translationId).toBe(TRANSLATION_ID)
    expect(index.engineSessionId).toBe('engine-1')
    expect(index.units.map(unit => ({ id: unit.id, status: unit.status, textHash: unit.textHash }))).toEqual([
      { id: 'page-1', status: 'ready', textHash: translationTextHash('第一页的译文') },
      { id: 'page-2', status: 'ready', textHash: translationTextHash('第二页的译文') },
    ])

    const catalog = readJson(fs.files, paths.catalog) as TranslationCatalog
    expect(catalog.rootDocumentId).toBe(ROOT)
    expect(catalog.translations).toEqual([{
      translationId: TRANSLATION_ID,
      language: 'zh',
      languageLabel: '中文',
      provider: 'deepseek',
      model: 'deepseek-chat',
      modelName: 'DeepSeek Chat',
      engineSessionId: 'engine-1',
      state: 'complete',
      ready: 2,
      total: 2,
      unitHashes: {
        'page-1': translationTextHash('第一页的译文'),
        'page-2': translationTextHash('第二页的译文'),
      },
      updatedAt: UPDATED_AT,
    }])

    const body = readJson(fs.files, paths.body1) as TranslationUnitBody
    expect(body).toEqual({
      text: '第一页的译文',
      textHash: translationTextHash('第一页的译文'),
      provider: 'deepseek',
      model: 'deepseek-chat',
      engineSeq: 3,
      engineMessageId: 'assistant-3',
      updatedAt: UPDATED_AT,
    })
    // A projection file is one whole JSON document with a trailing newline.
    expect(fs.files.get(paths.body1)?.endsWith('}\n')).toBe(true)

    // A partly answered batch reports one ready body and a still-translating state.
    const partial = createFakeFs()
    const partialStore = createTranslationProjectionStore(partial.deps)
    await applyEngineEvent(partialStore, { id: ENGINE_SESSION }, engineEvent(1))
    await applyEngineEvent(partialStore, { id: ENGINE_SESSION }, batchEvent(2, ['page-1', 'page-2']))
    await applyEngineEvent(partialStore, { id: ENGINE_SESSION }, reply(3, { 'page-1': '第一页的译文' }))
    const midwayCatalog = readJson(partial.files, pathsOf().catalog) as TranslationCatalog
    expect(midwayCatalog.translations[0]).toMatchObject({ state: 'translating', ready: 1, total: 2 })
  })

  it('carries the ready units\' text hashes in the catalog', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(1))
    // Nothing is translated yet: the catalog states no hash at all rather than inventing one.
    const empty = readJson(fs.files, paths.catalog) as TranslationCatalog
    expect(empty.translations[0]?.unitHashes).toEqual({})

    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(2, ['page-1', 'page-2']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(3, { 'page-1': '第一页的译文' }))

    // Only the ready unit carries a hash: a failed or missing unit has no translated text to compare.
    const partial = readJson(fs.files, paths.catalog) as TranslationCatalog
    expect(partial.translations[0]).toMatchObject({
      ready: 1,
      unitHashes: { 'page-1': translationTextHash('第一页的译文') },
    })
    expect(partial.translations[0]?.unitHashes).not.toHaveProperty('page-2')

    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(4, ['page-2']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(5, { 'page-2': '第二页的译文' }))
    const complete = readJson(fs.files, paths.catalog) as TranslationCatalog
    expect(complete.translations[0]?.unitHashes).toEqual({
      'page-1': translationTextHash('第一页的译文'),
      'page-2': translationTextHash('第二页的译文'),
    })

    // A re-translation moves the hash with the body, which is what a quote's staleness reads.
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(6, ['page-1']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(7, { 'page-1': '重译后的第一页' }))
    const retranslated = readJson(fs.files, paths.catalog) as TranslationCatalog
    expect(retranslated.translations[0]?.unitHashes).toEqual({
      'page-1': translationTextHash('重译后的第一页'),
      'page-2': translationTextHash('第二页的译文'),
    })

    // The catalog guard accepts the hash map and refuses anything that is not unit id → string.
    expect(isTranslationCatalog(complete)).toBe(true)
    const entry = complete.translations[0]
    if (entry === undefined) throw new Error('the catalog lists no translation')
    expect(isTranslationCatalog({
      ...complete,
      translations: [{ ...entry, unitHashes: { 'page-1': 1 } }],
    })).toBe(false)
    expect(isTranslationCatalog({
      ...complete,
      translations: [{ ...entry, unitHashes: undefined }],
    })).toBe(true)
  })

  it('stamps each body with the model the engine ran, and follows a model change', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(1))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(2, ['page-1']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(3, { 'page-1': '第一页的译文' }))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, selectionEvent(4, 'zai', 'glm-5.3'))

    // The node keeps its identity; only the route it records moves, and the catalog follows.
    const switched = readJson(fs.files, paths.index) as TranslationIndex
    expect(switched.translationId).toBe(TRANSLATION_ID)
    expect(switched).toMatchObject({ provider: 'zai', model: 'glm-5.3', modelName: 'glm-5.3' })
    const switchedCatalog = readJson(fs.files, paths.catalog) as TranslationCatalog
    expect(switchedCatalog.translations[0]).toMatchObject({ model: 'glm-5.3', modelName: 'glm-5.3' })

    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(5, ['page-2']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(6, { 'page-2': '第二页的译文' }))

    // A new body carries the new model; the body settled before the switch keeps the old one.
    expect(readJson(fs.files, paths.body2)).toMatchObject({ model: 'glm-5.3', provider: 'zai' })
    expect(readJson(fs.files, paths.body1)).toMatchObject({ model: 'deepseek-chat', provider: 'deepseek' })
  })

  it('fails only the unit a reply omits, leaving the answered one ready', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(1))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(2, ['page-1', 'page-2']))
    // The reply names one asked-for unit and one the batch never sent; the latter is ignored.
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(3, { 'page-1': '第一页的译文', 'page-99': '多出来的' }))

    const index = readJson(fs.files, paths.index) as TranslationIndex
    expect(index.units[0]).toMatchObject({ status: 'ready', textHash: translationTextHash('第一页的译文') })
    expect(index.units[1]).toMatchObject({ status: 'failed' })
    expect(fs.logs.some(entry => entry.level === 'debug' && entry.message.includes('page-99'))).toBe(true)
    expect(index.units[1]?.textHash).toBeUndefined()
    expect(fs.files.has(paths.body2)).toBe(false)
    const catalog = readJson(fs.files, paths.catalog) as TranslationCatalog
    expect(catalog.translations[0]).toMatchObject({ state: 'translating', ready: 1 })

    // The failed unit stays retryable: a later batch and reply settle it as ready.
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(4, ['page-2']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(5, { 'page-2': '重试后的译文' }))
    const retried = readJson(fs.files, paths.index) as TranslationIndex
    expect(retried.units[1]).toMatchObject({ status: 'ready', textHash: translationTextHash('重试后的译文') })
    expect(readJson(fs.files, paths.body2)).toMatchObject({ text: '重试后的译文' })
  })

  it('fails the whole batch when the answer is not a batch reply', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(1))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(2, ['page-1', 'page-2']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, answer(3, '这两段我不翻译了。'))

    const index = readJson(fs.files, paths.index) as TranslationIndex
    expect(index.units.map(unit => unit.status)).toEqual(['failed', 'failed'])
    expect(fs.files.has(paths.body1)).toBe(false)
    expect(fs.files.has(paths.body2)).toBe(false)
    expect(fs.logs.some(entry => entry.level === 'warn' && entry.message.includes('not a batch reply'))).toBe(true)
  })

  it('waits through a textless tool round for the final answer', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(1))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(2, ['page-1']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, toolOnlyAnswer(3))

    // A tool round is not the batch's answer: the unit stays pending, not failed.
    const waiting = readJson(fs.files, paths.index) as TranslationIndex
    expect(waiting.units[0]).toMatchObject({ id: 'page-1', status: 'missing' })
    expect(fs.files.has(paths.body1)).toBe(false)

    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(4, { 'page-1': '最终译文' }))
    const settled = readJson(fs.files, paths.index) as TranslationIndex
    expect(settled.units[0]).toMatchObject({ status: 'ready', textHash: translationTextHash('最终译文') })
  })

  it('keeps an earlier batch waiting when another batch joins the queue', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(1))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(2, ['page-1']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, toolOnlyAnswer(3))
    // Two batches may wait at once; the later request does not fail the earlier one.
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(4, ['page-2']))

    const queued = readJson(fs.files, paths.index) as TranslationIndex
    expect(queued.units.map(unit => unit.status)).toEqual(['missing', 'missing'])

    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(5, { 'page-1': '第一页' }))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(6, { 'page-2': '第二页' }))
    const settled = readJson(fs.files, paths.index) as TranslationIndex
    expect(settled.units.map(unit => unit.status)).toEqual(['ready', 'ready'])
  })

  it('fails every waiting batch when a foreign user message arrives', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(1))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(2, ['page-1']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(3, ['page-2']))
    // The engine moved on to a request this protocol did not send: both batches failed.
    await applyEngineEvent(store, { id: ENGINE_SESSION }, userEvent(4, '先停一下。'))

    const failed = readJson(fs.files, paths.index) as TranslationIndex
    expect(failed.units.map(unit => unit.status)).toEqual(['failed', 'failed'])
    expect(fs.files.has(paths.body1)).toBe(false)
    expect(fs.files.has(paths.body2)).toBe(false)
  })

  it('keeps a selection made before the first batch when the manifest arrives later', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    await applyEngineEvent(store, { id: ENGINE_SESSION }, selectionEvent(1, 'zai', 'glm-5.3'))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(2))

    const index = readJson(fs.files, paths.index) as TranslationIndex
    expect(index.engineSessionId).toBe(String(ENGINE_SESSION))
    expect(index).toMatchObject({ provider: 'zai', model: 'glm-5.3', modelName: 'glm-5.3' })
    const catalog = readJson(fs.files, paths.catalog) as TranslationCatalog
    expect(catalog.translations[0]).toMatchObject({ provider: 'zai', model: 'glm-5.3' })
  })

  it('records the route the restarted engine actually ran with', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(1))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(2, ['page-1']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, requestHeader(3, 'deepseek-account', 'deepseek-flash'))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(4, { 'page-1': '恢复后的译文' }))

    const index = readJson(fs.files, paths.index) as TranslationIndex
    expect(index).toMatchObject({ provider: 'deepseek-account', model: 'deepseek-flash', modelName: 'deepseek-flash' })
    const body = readJson(fs.files, paths.body1) as TranslationUnitBody
    expect(body).toMatchObject({ provider: 'deepseek-account', model: 'deepseek-flash' })
  })

  it('records the engine failure of a batch and clears it after an answer', async () => {    const fs = createFakeFs()
    const store = storeOf(fs)
    const paths = pathsOf()

    await applyEngineEvent(store, { id: ENGINE_SESSION }, engineEvent(1))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(2, ['page-1']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, attemptFailure(3, '429: Usage limit reached for 5 hour.', 'QUOTA'))

    const failed = readJson(fs.files, paths.index) as TranslationIndex
    expect(failed.units[0]).toMatchObject({ id: 'page-1', status: 'failed' })
    expect(failed.lastError).toMatchObject({ code: 'QUOTA', message: expect.stringContaining('Usage limit') })
    expect(fs.files.has(paths.body1)).toBe(false)

    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(4, ['page-1']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(5, { 'page-1': '恢复后的译文' }))
    const recovered = readJson(fs.files, paths.index) as TranslationIndex
    expect(recovered.units[0]).toMatchObject({ status: 'ready' })
    expect(recovered.lastError).toBeUndefined()
  })

  it('rebuilds the index from engine session messages', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    for (const event of fullLog()) {
      await applyEngineEvent(store, { id: ENGINE_SESSION }, event)
    }
    const paths = pathsOf()
    const durable = new Map(fs.files)
    expect(durable.has(paths.index)).toBe(true)
    expect(durable.has(paths.body1)).toBe(true)
    expect(durable.has(paths.body2)).toBe(true)
    expect(durable.has(paths.catalog)).toBe(true)

    // The projection is deleted wholesale; only the engine session's log remains.
    fs.files.clear()
    expect(fs.files.size).toBe(0)

    await rebuildTranslationProjections(fs.deps, [{ session: { id: ENGINE_SESSION }, events: fullLog() }])
    expect(fs.files).toEqual(durable)
  })

  it('adopts the on-disk index a restarted Host left behind', async () => {
    const fs = createFakeFs()
    const seeded = `${JSON.stringify(indexFixture(), null, 2)}\n`
    fs.files.set(pathsOf().index, seeded)
    const store = storeOf(fs)

    // No manifest replays after a restart: only the next batch arrives, and the index must still land.
    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(1, ['page-1']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(2, { 'page-1': '重启后的译文' }))

    const index = readJson(fs.files, pathsOf().index) as TranslationIndex
    expect(index.version).toBe(2)
    expect(index.units[0]).toMatchObject({ id: 'page-1', status: 'ready', textHash: translationTextHash('重启后的译文') })
    // The adopted index names the route the body falls back to when no selection was observed yet.
    expect(readJson(fs.files, pathsOf().body1)).toMatchObject({ text: '重启后的译文', provider: 'deepseek', model: 'deepseek-chat' })
  })

  it('ignores an unreadable v1 index instead of crashing', async () => {
    const fs = createFakeFs()
    const legacy = `${JSON.stringify({ ...indexFixture(), version: 1 }, null, 2)}\n`
    fs.files.set(pathsOf().index, legacy)
    const store = storeOf(fs)

    await applyEngineEvent(store, { id: ENGINE_SESSION }, batchEvent(1, ['page-1']))
    await applyEngineEvent(store, { id: ENGINE_SESSION }, reply(2, { 'page-1': '无人接收的译文' }))

    // The v1 file is left untouched and the pairing continued without an index rather than throwing.
    expect(fs.files.get(pathsOf().index)).toBe(legacy)
    expect(fs.logs.some(entry => entry.level === 'debug' && entry.message.includes('no readable projection index'))).toBe(true)
    expect(fs.logs.some(entry => entry.level === 'warn' && entry.message.includes('unregistered translation'))).toBe(true)
  })

  it('skips a sandbox-fenced workspace root and writes the writable one', async () => {
    const fs = createFakeFs({ workspaces: ['/ws/active', '/ws/fenced'], fenced: ['/ws/fenced'] })
    const store = storeOf(fs)

    for (const event of fullLog()) {
      await applyEngineEvent(store, { id: ENGINE_SESSION }, event)
    }

    const active = pathsOf('/ws/active')
    expect(fs.files.has(active.index)).toBe(true)
    expect(fs.files.has(active.body1)).toBe(true)
    const fenced = pathsOf('/ws/fenced')
    expect(fs.files.has(fenced.index)).toBe(false)
    expect(fs.files.has(fenced.catalog)).toBe(false)
    // A fence is the expected state of another session's root, not a projection failure.
    expect(fs.logs.filter(entry => entry.level === 'error')).toEqual([])
    expect(fs.logs.some(entry => entry.level === 'debug' && entry.message.includes('/ws/fenced'))).toBe(true)
  })

  it('observes engine events through the session feed and stops on dispose', async () => {
    const fs = createFakeFs()
    const store = storeOf(fs)
    const listeners: { listener: (session: TranslationEngineSession, event: TranslationEngineLogEvent) => unknown }[] = []
    const errors: string[] = []
    const ctx = {
      on: (_type: 'session/event', listener: (session: TranslationEngineSession, event: TranslationEngineLogEvent) => unknown) => {
        listeners.push({ listener })
        return () => {
          const index = listeners.findIndex(entry => entry.listener === listener)
          if (index !== -1) listeners.splice(index, 1)
        }
      },
      logger: () => ({ error: (format: unknown) => errors.push(String(format)) }),
    }
    const session: TranslationEngineSession = { id: ENGINE_SESSION }

    const dispose = observeTranslations(ctx, store)
    for (const event of fullLog()) {
      const emit = listeners[0]?.listener
      if (emit === undefined) throw new Error('the observer registered no listener')
      await emit(session, event)
    }
    const paths = pathsOf()
    expect(fs.files.has(paths.index)).toBe(true)
    expect(fs.files.has(paths.body1)).toBe(true)

    dispose()
    for (const event of fullLog()) {
      const emit = listeners[0]?.listener
      if (emit !== undefined) await emit(session, event)
    }
    expect(listeners).toHaveLength(0)
    expect(errors).toEqual([])
  })
})
