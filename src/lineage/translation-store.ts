/**
 * Translation projection store: the Host-side pairing engine that derives the files under
 * `.better-quotes/translations/` from the engine session's log.
 *
 * The engine session (an ordinary dsh Session) is the only durable record of the model calls; the
 * catalog, the per-translation index, and the unit bodies this module writes are projections a
 * replay of that log rebuilds. One `user/message` carrying the `<translation_engine>` manifest
 * seeds every planned unit as `missing`; each later `<translation_batch>` message waits for the
 * next text-bearing `assistant/message` of the same session, whose JSON reply settles every unit the
 * batch named as one `ready` body or one `failed` retryable unit. An assistant message with no
 * waiting batch changes nothing, and a `model/selection` event updates the model the node records.
 *
 * Writes follow the lineage bridge: whole-file JSON with a trailing newline, every workspace root
 * attempted, a sandbox-fenced root skipped with a debug line, any other refusal reported by error
 * without reaching the session.
 * @module src/lineage/translation-store
 */
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { SessionId as brandSessionId } from '@deepseek-ai/dsh-session/types'
import { isTranslationIndex } from './translation.ts'
import {
  TRANSLATION_ENGINE_CLOSE,
  TRANSLATION_ENGINE_OPEN,
  parseTranslationBatch,
  parseTranslationEnvelope,
  parseTranslationReply,
  translationCatalogPath,
  translationIndexPath,
  translationTextHash,
  translationUnitPath,
  type TranslationCatalog,
  type TranslationCatalogEntry,
  type TranslationEngineManifest,
  type TranslationFailure,
  type TranslationIndex,
  type TranslationUnitBody,
  type TranslationUnitMeta,
  type TranslationUnitPlanEntry,
  type TranslationState,
} from './translation.ts'

/** Persisted-session scan the projection rebuilds through; the same `ctx.sessionQuery` face the registry uses. */
export interface TranslationSessionScan {
  listSessions(signal?: AbortSignal): Promise<readonly { readonly header: { readonly id: string } }[]>
  readSession(sessionId: string): Promise<{ readonly events: readonly TranslationEngineLogEvent[] }>
}

/**
 * Replay every persisted engine session into one store.
 *
 * A restart loses the observer's in-memory pairing and index; the engine logs still hold the manifest,
 * the unit envelopes, and the assistant answers, so replaying them rebuilds the same projections and
 * warms the pairing state the next live unit needs. A session whose read fails is logged and skipped;
 * it must not block the other engines.
 * @param scan - persisted-session reader, normally `ctx.sessionQuery`.
 * @param store - projection store the replay folds into.
 * @param logger - named log facade for a refused read.
 * @returns resolution after every session is attempted.
 */
export async function rebuildFromSessions(
  scan: TranslationSessionScan,
  store: TranslationProjectionStore,
  logger: TranslationProjectionLogger,
): Promise<void> {
  let sessions: readonly { readonly header: { readonly id: string } }[]
  try {
    sessions = await scan.listSessions()
  } catch (error: unknown) {
    logger.warn(`cannot list sessions to rebuild translation projections: ${errorText(error)}`)
    return
  }
  for (const session of sessions) {
    try {
      const { events } = await scan.readSession(session.header.id)
      const id = brandSessionId(session.header.id)
      for (const event of events) await applyEngineEvent(store, { id }, event)
    } catch (error: unknown) {
      logger.warn(`cannot rebuild translation projections of ${session.header.id}: ${errorText(error)}`)
    }
  }
}

/** Host services the projection store consumes, mirroring the lineage bridge's injected face. */
export interface TranslationProjectionDeps {
  /**
   * Filesystem face, narrowed the way the bridge host narrows it: `writeText` takes only the target
   * key the resolver returns, so the filesystem's own wider target type still satisfies this face.
   */
  readonly fs: {
    /**
     * Write one projection file whole. The optional sandbox policy is the caller-resolved session
     * policy the bridge writes under; omitting it leaves the filesystem's own fallback in force.
     */
    writeText(
      target: { readonly targetKey: string },
      content: string,
      expected?: undefined,
      signal?: undefined,
      sandboxPolicy?: Parameters<FileSystem['writeText']>[4],
    ): Promise<unknown>
    resolve(path: string, options?: { readonly cwd?: string }): Promise<{ readonly targetKey: string }>
    /** Read one projection file back; used to adopt an index a previous Host process wrote. */
    readText(target: { readonly targetKey: string }, signal?: AbortSignal): Promise<string>
  }
  /** Workspace roots to write every projection under. */
  readonly workspaceRegistry: { list(): readonly { readonly path: string }[] }
  /** Session file policy the projection writes run under, resolved where the bridge resolves it. */
  readonly sandboxPolicy?: (() => Parameters<FileSystem['writeText']>[4]) | undefined
  /** Named log facade the write passes report through. */
  readonly logger: (name: string) => TranslationProjectionLogger
}

/** Log levels the projection store emits. */
export interface TranslationProjectionLogger {
  debug(format: unknown, ...rest: unknown[]): void
  warn(format: unknown, ...rest: unknown[]): void
  error(format: unknown, ...rest: unknown[]): void
}

/** The session one engine event was appended to. */
export interface TranslationEngineSession {
  readonly id: SessionId
}

/**
 * One logged engine-session event as the append feed or a rebuild scan delivers it. `data` stays
 * `unknown` exactly as the log carries it; the user and assistant shapes are narrowed here.
 */
export interface TranslationEngineLogEvent {
  readonly type: string
  /** Log position of the event; kept on a settled unit as `engineSeq`. */
  readonly seq?: number
  /** Unix epoch milliseconds the event was committed. */
  readonly time?: number
  readonly data: unknown
}

/** One session's events to replay, in log order. */
export interface TranslationEngineReplay {
  readonly session: TranslationEngineSession
  readonly events: readonly TranslationEngineLogEvent[]
}

/** One submitted batch waiting for the assistant answer of its engine session, in arrival order. */
interface PendingBatch {
  readonly translationId: string
  readonly unitIds: readonly string[]
}

/** One provider/model route an engine session was selected to run, observed from `model/selection`. */
export interface TranslationModelSelection {
  readonly provider: string
  readonly model: string
}

/** How one unit settled: `ready` carries the translation, `failed` stays retryable. */
interface UnitSettlement {
  readonly status: 'ready' | 'failed'
  readonly textHash?: string | undefined
  readonly engineSeq?: number | undefined
  readonly engineMessageId?: string | undefined
  readonly updatedAt: string
}

/**
 * Mutable projection state one store owns; every field is driven only by {@link applyEngineEvent}.
 *
 * A fresh instance holds no memory of earlier sessions, so the observer and the rebuild replay can
 * run the same events through it with the same result.
 */
export interface TranslationProjectionStore {
  readonly deps: TranslationProjectionDeps
  /** Per-engine-session FIFO of submitted batches awaiting their assistant answer. */
  readonly pairings: Map<string, PendingBatch[]>
  /** In-memory projection of each translation's index file, keyed by translation id. */
  readonly indexes: Map<string, TranslationIndex>
  /** In-memory projection of each root document's catalog file, keyed by root document id. */
  readonly catalogs: Map<string, TranslationCatalog>
  /** Latest observed model selection of each engine session, keyed by session id. */
  readonly models: Map<string, TranslationModelSelection>
  /** Translation each engine session projects, recorded when its manifest registers. */
  readonly engines: Map<string, string>
}

/**
 * Build one projection store.
 * @param deps - the write, resolve, workspace, and logger services the store writes through.
 * @returns the store {@link applyEngineEvent} drives; a fresh instance has no pairings or files.
 */
export function createTranslationProjectionStore(deps: TranslationProjectionDeps): TranslationProjectionStore {
  return { deps, pairings: new Map(), indexes: new Map(), catalogs: new Map(), models: new Map(), engines: new Map() }
}

/**
 * Fold one engine-session event into the projections: register an engine manifest, queue a batch,
 * settle the session's earliest waiting batch against an assistant answer, or record a model change.
 * @param store - the store the event folds into.
 * @param session - the session the event was appended to.
 * @param event - the logged event, in its append-feed shape.
 * @returns resolution after every file this event touched is written; a malformed manifest or batch
 *   is ignored with a warning and writes nothing.
 */
export async function applyEngineEvent(
  store: TranslationProjectionStore,
  session: TranslationEngineSession,
  event: TranslationEngineLogEvent,
): Promise<void> {
  const sessionId = String(session.id)
  if (event.type === 'user/message') {
    await applyUserMessage(store, sessionId, event)
    return
  }
  if (event.type === 'assistant/message') {
    await applyAssistantMessage(store, sessionId, event)
    return
  }
  if (event.type === 'assistant/attempt') {
    await applyAssistantAttempt(store, sessionId, event)
    return
  }
  if (event.type === 'request/header') {
    await applyRequestHeader(store, sessionId, event)
    return
  }
  if (event.type === 'model/selection') {
    await applyModelSelection(store, sessionId, event)
  }
}

/** Host services the translation observer consumes: the append feed and its error log. */
export interface TranslationObserveHost {
  on(
    event: 'session/event',
    listener: (session: TranslationEngineSession, event: TranslationEngineLogEvent) => void,
  ): () => void
  logger(name: string): { error(format: unknown, ...rest: unknown[]): void }
}

/**
 * Observe `session/event` appends and fold every engine event into the store.
 *
 * The listener returns its folding promise: the append feed ignores it in production, where a
 * failure is logged and contained, while a caller that drains the feed can await the fold.
 * @param ctx - Host services providing the append feed.
 * @param store - the projection store every observed engine event folds into.
 * @returns the disposer that stops observing; the fiber unload calls it.
 */
export function observeTranslations(ctx: TranslationObserveHost, store: TranslationProjectionStore): () => void {
  return ctx.on('session/event', (session, event) => (
    applyEngineEvent(store, session, event).catch((error: unknown) => {
      ctx.logger('dsh-better-quotes').error(`cannot fold the translation engine event of ${String(session.id)}: ${errorText(error)}`)
    })
  ))
}

/**
 * Rebuild every translation projection by replaying whole engine session logs through a fresh store.
 * @param deps - the write services the rebuilt projections land through.
 * @param sessions - each engine session with its events in log order.
 * @returns resolution after the last event of the last session is folded and written.
 */
export async function rebuildTranslationProjections(
  deps: TranslationProjectionDeps,
  sessions: readonly TranslationEngineReplay[],
): Promise<void> {
  const store = createTranslationProjectionStore(deps)
  for (const { session, events } of sessions) {
    for (const event of events) {
      await applyEngineEvent(store, session, event)
    }
  }
}

async function applyUserMessage(
  store: TranslationProjectionStore,
  sessionId: string,
  event: TranslationEngineLogEvent,
): Promise<void> {
  const log = store.deps.logger('dsh-better-quotes')
  const text = messageText(event.data)
  const batch = parseTranslationBatch(text)
  const waiting = store.pairings.get(sessionId) ?? []
  // A batch request joins the in-flight queue, so two batches may wait for answers at once. Any other
  // user message (or a batch for another translation) is the deadline of the waiting batches: the
  // engine moved on, so their units failed instead of pairing with the next request's answer.
  if (batch === undefined || waiting.some(entry => entry.translationId !== batch.translationId)) {
    store.pairings.set(sessionId, [])
    for (const stale of waiting) {
      for (const unitId of stale.unitIds) {
        await settleUnit(store, stale.translationId, unitId, { status: 'failed', updatedAt: instantOf(event) })
      }
    }
  }
  const engine = parseTranslationEnvelope(TRANSLATION_ENGINE_OPEN, TRANSLATION_ENGINE_CLOSE, text)
  if (engine !== undefined) {
    const manifest = manifestOf(engine)
    if (manifest === undefined) {
      log.warn(`the translation engine manifest of session ${sessionId} misses required fields; ignored`)
    } else {
      await registerEngine(store, sessionId, manifest, instantOf(event))
    }
  }
  if (batch === undefined) return
  if (!store.indexes.has(batch.translationId)) await adoptIndex(store, batch.translationId, log)
  store.engines.set(sessionId, batch.translationId)
  await writeModelToIndex(store, sessionId, instantOf(event))
  const queue = store.pairings.get(sessionId) ?? []
  queue.push({ translationId: batch.translationId, unitIds: batch.unitIds })
  store.pairings.set(sessionId, queue)
}

/**
 * Settle a batch the engine abandoned with an error instead of an answer.
 *
 * A quota or provider failure never produces a text-bearing assistant message, so the waiting batch
 * would otherwise sit until the next request and lose the reason. The earliest batch is failed and the
 * engine's own message and code are recorded on the index, where the reader can tell a quota stop from
 * a transient glitch.
 */
async function applyAssistantAttempt(
  store: TranslationProjectionStore,
  sessionId: string,
  event: TranslationEngineLogEvent,
): Promise<void> {
  const failure = attemptFailureOf(event.data)
  if (failure === undefined) return
  const pending = store.pairings.get(sessionId)?.shift()
  if (pending === undefined) return
  const log = store.deps.logger('dsh-better-quotes')
  const updatedAt = instantOf(event)
  for (const unitId of pending.unitIds) {
    await settleUnit(store, pending.translationId, unitId, { status: 'failed', updatedAt })
  }
  const index = store.indexes.get(pending.translationId)
  if (index === undefined) {
    log.warn(`session ${sessionId} failed a batch of the unregistered translation ${pending.translationId}; the reason cannot land`)
    return
  }
  const lastError: TranslationFailure = {
    message: failure.message,
    ...(failure.code === undefined ? {} : { code: failure.code }),
    updatedAt,
  }
  const next: TranslationIndex = { ...index, lastError, updatedAt }
  store.indexes.set(next.translationId, next)
  await writeProjectionFile(store, translationIndexPath(next.translationId), next)
  await refreshCatalog(store, next.rootDocumentId, updatedAt)
}

/** The engine failure one `assistant/attempt` event ended with, when it ended with an error. */
function attemptFailureOf(data: unknown): { message: string; code?: string } | undefined {
  const stream = (data as { readonly stream?: unknown } | undefined)?.stream
  if (!Array.isArray(stream)) return undefined
  for (const entry of stream) {
    const chunk = (entry as { readonly chunk?: unknown } | undefined)?.chunk
    if (!isRecord(chunk) || chunk.type !== 'finish') continue
    const reason = chunk.reason
    if (!isRecord(reason) || reason.kind !== 'error') continue
    const failure = reason.failure
    if (!isRecord(failure) || typeof failure.message !== 'string' || failure.message === '') continue
    return typeof failure.code === 'string'
      ? { message: failure.message, code: failure.code }
      : { message: failure.message }
  }
  return undefined
}

async function applyAssistantMessage(
  store: TranslationProjectionStore,
  sessionId: string,
  event: TranslationEngineLogEvent,
): Promise<void> {
  const pending = store.pairings.get(sessionId)?.shift()
  if (pending === undefined) return
  const log = store.deps.logger('dsh-better-quotes')
  const text = assistantText(event.data)
  if (text.trim() === '') {
    // A step that delivered no text (a tool round) is not the batch's answer; the batch keeps waiting
    // for the next text-bearing step, and only a later user message fails it.
    const queue = store.pairings.get(sessionId) ?? []
    queue.unshift(pending)
    store.pairings.set(sessionId, queue)
    return
  }
  const engineSeq = typeof event.seq === 'number' ? event.seq : undefined
  const engineMessageId = assistantMessageId(event.data)
  const updatedAt = instantOf(event)
  const index = store.indexes.get(pending.translationId)
  if (index === undefined) {
    log.warn(`session ${sessionId} answered a batch of the unregistered translation ${pending.translationId}; the answer cannot land`)
    return
  }
  const reply = parseTranslationReply(text)
  if (reply === undefined) {
    // An answer this module cannot attribute to units fails the whole batch instead of guessing.
    log.warn(`the answer of session ${sessionId} is not a batch reply; every unit of the batch failed`)
    for (const unitId of pending.unitIds) {
      await settleUnit(store, pending.translationId, unitId, { status: 'failed', updatedAt })
    }
    return
  }
  const selection = store.models.get(sessionId)
  const provider = selection?.provider ?? index.provider
  const model = selection?.model ?? index.model
  const extras: string[] = []
  for (const unitId of pending.unitIds) {
    if (!index.units.some(unit => unit.id === unitId)) {
      log.warn(`the plan of ${pending.translationId} does not name the unit ${unitId}; the answer cannot land`)
      continue
    }
    const translated = reply.get(unitId)
    if (translated === undefined) {
      await settleUnit(store, pending.translationId, unitId, { status: 'failed', updatedAt })
      continue
    }
    const textHash = translationTextHash(translated)
    const body: TranslationUnitBody = { text: translated, textHash, provider, model, engineSeq, engineMessageId, updatedAt }
    await writeProjectionFile(store, translationUnitPath(pending.translationId, unitId), body)
    await settleUnit(store, pending.translationId, unitId, { status: 'ready', textHash, engineSeq, engineMessageId, updatedAt })
  }
  const landed = store.indexes.get(pending.translationId)
  if (landed !== undefined && landed.lastError !== undefined) {
    // The engine answered, so the recorded failure no longer describes the translation's state.
    const { lastError: _lastError, ...rest } = landed
    const clean: TranslationIndex = { ...rest, updatedAt }
    store.indexes.set(pending.translationId, clean)
    await writeProjectionFile(store, translationIndexPath(pending.translationId), clean)
    await refreshCatalog(store, clean.rootDocumentId, updatedAt)
  }
  for (const unitId of reply.keys()) {
    if (!pending.unitIds.includes(unitId)) extras.push(unitId)
  }
  if (extras.length > 0) {
    log.debug(`the answer of session ${sessionId} names units this batch did not ask for: ${extras.join(', ')}`)
  }
}

/** Record one observed model selection; a registered engine's index follows the route from now on. */
/**
 * Record the route a model step actually ran with.
 *
 * A restarted Host restores the session's selected route without replaying its `model/selection` event.
 * Every model step still logs `request/header`, so the projection learns the live route there and the
 * index, the header, and every later body agree with the call that actually ran.
 */
async function applyRequestHeader(
  store: TranslationProjectionStore,
  sessionId: string,
  event: TranslationEngineLogEvent,
): Promise<void> {
  const route = requestRouteOf(event.data)
  if (route === undefined) return
  const current = store.models.get(sessionId)
  if (current?.provider === route.provider && current.model === route.model) return
  store.models.set(sessionId, route)
  await writeModelToIndex(store, sessionId, instantOf(event))
}

/** Provider and model of one `request/header` event's model step, when it names them. */
function requestRouteOf(data: unknown): { provider: string; model: string } | undefined {
  const header = (data as { readonly header?: unknown } | undefined)?.header
  if (!isRecord(header)) return undefined
  const config = header.config
  if (!isRecord(config)) return undefined
  const { provider, model } = config
  if (typeof provider !== 'string' || provider === '' || typeof model !== 'string' || model === '') return undefined
  return { provider, model }
}

async function applyModelSelection(
  store: TranslationProjectionStore,
  sessionId: string,
  event: TranslationEngineLogEvent,
): Promise<void> {
  const selection = modelSelectionOf(event.data)
  if (selection === undefined) return
  store.models.set(sessionId, selection)
  await writeModelToIndex(store, sessionId, instantOf(event))
}

/**
 * Make the index record the session's current route.
 *
 * A selection can arrive before the first batch of this Host process, while the engine mapping and even
 * the index are still unseen. The route is kept on the store either way and written as soon as a batch
 * adopts or registers the index, so the header and the audit never disagree with the bodies.
 */
async function writeModelToIndex(
  store: TranslationProjectionStore,
  sessionId: string,
  updatedAt: string,
): Promise<void> {
  const selection = store.models.get(sessionId)
  if (selection === undefined) return
  let translationId = store.engines.get(sessionId)
  if (translationId === undefined) {
    const found = [...store.indexes.values()].find(index => index.engineSessionId === sessionId)
    if (found === undefined) return
    translationId = found.translationId
    store.engines.set(sessionId, translationId)
  }
  const index = store.indexes.get(translationId)
  if (index === undefined) return
  if (index.provider === selection.provider && index.model === selection.model) return
  const next: TranslationIndex = {
    ...index,
    provider: selection.provider,
    model: selection.model,
    modelName: selection.model,
    updatedAt,
  }
  store.indexes.set(translationId, next)
  await writeProjectionFile(store, translationIndexPath(translationId), next)
  await refreshCatalog(store, index.rootDocumentId, updatedAt)
}

/** Adopt the on-disk index of a translation this store has not seen since it started. */
async function adoptIndex(
  store: TranslationProjectionStore,
  translationId: string,
  log: TranslationProjectionLogger,
): Promise<void> {
  for (const workspace of [...store.deps.workspaceRegistry.list()].sort((left, right) => compare(left.path, right.path))) {
    try {
      const target = await store.deps.fs.resolve(translationIndexPath(translationId), { cwd: workspace.path })
      const parsed: unknown = JSON.parse(await store.deps.fs.readText(target))
      if (isTranslationIndex(parsed)) {
        store.indexes.set(translationId, parsed)
        await refreshCatalog(store, parsed.rootDocumentId, parsed.updatedAt)
        return
      }
    } catch {
      // No readable index under this root; try the next one, then pair without one and warn later.
    }
  }
  log.debug(`no readable projection index for ${translationId}; pairing continues without it`)
}

/** Seed a translation's index from its manifest: every planned unit starts `missing`. */
async function registerEngine(
  store: TranslationProjectionStore,
  sessionId: string,
  manifest: TranslationEngineManifest,
  updatedAt: string,
): Promise<void> {
  // A manifest may arrive again for a translation this store already knows (a replayed or re-sent
  // manifest). Merge instead of resetting: a unit whose sourceHash is unchanged keeps its readiness;
  // a changed or new unit starts missing.
  const existing = store.indexes.get(manifest.translationId)
  const units = manifest.units.map((unit): TranslationUnitMeta => {
    const previous = existing?.units.find(candidate => candidate.id === unit.id)
    if (previous !== undefined && previous.sourceHash === unit.sourceHash) return previous
    return { ...unit, status: 'missing', updatedAt }
  })
  const index: TranslationIndex = {
    version: 2,
    translationId: manifest.translationId,
    documentPath: manifest.documentPath,
    rootDocumentId: manifest.rootDocumentId,
    contentHash: manifest.contentHash,
    language: manifest.language,
    languageLabel: manifest.languageLabel,
    provider: manifest.provider,
    model: manifest.model,
    modelName: manifest.modelName,
    engineSessionId: sessionId,
    state: deriveState(units),
    units,
    ...(existing?.lastError === undefined ? {} : { lastError: existing.lastError }),
    updatedAt,
  }
  store.indexes.set(manifest.translationId, index)
  store.engines.set(sessionId, manifest.translationId)
  await writeProjectionFile(store, translationIndexPath(manifest.translationId), index)
  await writeModelToIndex(store, sessionId, updatedAt)
  await refreshCatalog(store, manifest.rootDocumentId, updatedAt)
}

/** Settle one unit in its index and refresh the catalog the settlement moved. */
async function settleUnit(
  store: TranslationProjectionStore,
  translationId: string,
  unitId: string,
  settlement: UnitSettlement,
): Promise<void> {
  const index = store.indexes.get(translationId)
  if (index === undefined) return
  const units = index.units.map(unit => unit.id === unitId
    ? {
        ...unit,
        status: settlement.status,
        textHash: settlement.textHash,
        engineSeq: settlement.engineSeq,
        engineMessageId: settlement.engineMessageId,
        updatedAt: settlement.updatedAt,
      }
    : unit)
  const next: TranslationIndex = { ...index, units, state: deriveState(units), updatedAt: settlement.updatedAt }
  store.indexes.set(translationId, next)
  await writeProjectionFile(store, translationIndexPath(translationId), next)
  await refreshCatalog(store, index.rootDocumentId, settlement.updatedAt)
}

/** Rewrite one root document's catalog from every registered index under that root. */
async function refreshCatalog(store: TranslationProjectionStore, rootDocumentId: string, updatedAt: string): Promise<void> {
  const translations = [...store.indexes.values()]
    .filter(index => index.rootDocumentId === rootDocumentId)
    .sort((left, right) => compare(left.translationId, right.translationId))
    .map((index): TranslationCatalogEntry => ({
      translationId: index.translationId,
      language: index.language,
      languageLabel: index.languageLabel,
      provider: index.provider,
      model: index.model,
      modelName: index.modelName,
      engineSessionId: index.engineSessionId,
      state: index.state,
      ready: index.units.filter(unit => unit.status === 'ready').length,
      total: index.units.length,
      unitHashes: unitHashesOf(index.units),
      updatedAt: index.updatedAt,
    }))
  const catalog: TranslationCatalog = { version: 2, rootDocumentId, translations, updatedAt }
  store.catalogs.set(rootDocumentId, catalog)
  await writeProjectionFile(store, translationCatalogPath(rootDocumentId), catalog)
}

/**
 * Hash of every ready unit's translated text, by unit id.
 *
 * A quote records the hash of the body it was captured in; the catalog is where the current hash is read
 * back, so a re-translated unit can mark quotes of the old text stale.
 * @param units - the plan the index holds.
 * @returns the ready units' hashes; empty while nothing is translated.
 */
function unitHashesOf(units: readonly TranslationUnitMeta[]): Readonly<Record<string, string>> {
  const hashes: Record<string, string> = {}
  for (const unit of units) {
    if (unit.status !== 'ready' || unit.textHash === undefined) continue
    hashes[unit.id] = unit.textHash
  }
  return hashes
}

/** Write one projection file to every workspace root the sandbox allows. */
async function writeProjectionFile(store: TranslationProjectionStore, path: string, value: unknown): Promise<void> {
  const bytes = `${JSON.stringify(value, null, 2)}\n`
  const log = store.deps.logger('dsh-better-quotes')
  for (const workspace of [...store.deps.workspaceRegistry.list()].sort((left, right) => compare(left.path, right.path))) {
    try {
      const target = await store.deps.fs.resolve(path, { cwd: workspace.path })
      await store.deps.fs.writeText(target, bytes, undefined, undefined, store.deps.sandboxPolicy?.())
    } catch (cause) {
      if (isSandboxDenial(cause)) {
        log.debug(`workspace not writable, translation projection skipped: ${workspace.path}`)
        continue
      }
      log.error(`cannot write the translation projection ${path} under ${workspace.path}: ${errorText(cause)}`)
    }
  }
}

/** Narrow a parsed engine envelope to a manifest, or undefined when a required field is missing. */
function manifestOf(value: unknown): TranslationEngineManifest | undefined {
  if (!isRecord(value)) return undefined
  if (typeof value.translationId !== 'string' || value.translationId === ''
    || typeof value.documentPath !== 'string'
    || typeof value.rootDocumentId !== 'string' || value.rootDocumentId === ''
    || typeof value.contentHash !== 'string'
    || (value.language !== 'zh' && value.language !== 'en')
    || typeof value.languageLabel !== 'string'
    || typeof value.provider !== 'string'
    || typeof value.model !== 'string'
    || typeof value.modelName !== 'string'
    || !Array.isArray(value.units)) return undefined
  const units: TranslationUnitPlanEntry[] = []
  for (const entry of value.units) {
    const unit = planEntryOf(entry)
    if (unit === undefined) return undefined
    units.push(unit)
  }
  return {
    translationId: value.translationId,
    documentPath: value.documentPath,
    rootDocumentId: value.rootDocumentId,
    contentHash: value.contentHash,
    language: value.language,
    languageLabel: value.languageLabel,
    provider: value.provider,
    model: value.model,
    modelName: value.modelName,
    units,
  }
}

/** Narrow one manifest plan entry. */
function planEntryOf(value: unknown): TranslationUnitPlanEntry | undefined {
  if (!isRecord(value)) return undefined
  if (typeof value.id !== 'string' || value.id === ''
    || typeof value.sourceHash !== 'string'
    || (value.kind !== 'page' && value.kind !== 'block')
    || typeof value.sourceOffset !== 'number'
    || typeof value.sourceLength !== 'number') return undefined
  return typeof value.page === 'number'
    ? { id: value.id, sourceHash: value.sourceHash, kind: value.kind, page: value.page, sourceOffset: value.sourceOffset, sourceLength: value.sourceLength }
    : { id: value.id, sourceHash: value.sourceHash, kind: value.kind, sourceOffset: value.sourceOffset, sourceLength: value.sourceLength }
}

/** Narrow a `model/selection` payload to the route it names, or undefined when it names none. */
function modelSelectionOf(value: unknown): TranslationModelSelection | undefined {
  if (!isRecord(value)) return undefined
  const { provider, model } = value
  if (typeof provider !== 'string' || provider === '' || typeof model !== 'string' || model === '') return undefined
  return { provider, model }
}

/**
 * A translation's state as its plan derives it: complete only when every unit is ready.
 *
 * A failed unit is unfinished, so a batch that settles one unit ready and another failed keeps the
 * node translating rather than reporting a complete translation with a missing page.
 */
function deriveState(units: readonly { readonly status: TranslationUnitMeta['status'] }[]): TranslationState {
  return units.every(unit => unit.status === 'ready') ? 'complete' : 'translating'
}

/** Text of one logged user message: its text blocks joined in order. */
function messageText(data: unknown): string {
  const content = messageContent(data)
  if (content === undefined) return ''
  return content.map(block => typeof block.text === 'string' ? block.text : '').join('\n')
}

/** Text of one logged assistant answer: its text blocks joined in order; tool calls stay out. */
function assistantText(data: unknown): string {
  const content = messageContent(messageOf(data))
  return content === undefined ? '' : content.map(block => typeof block.text === 'string' ? block.text : '').join('\n')
}

/** Message id of one logged assistant answer, when the message carries one. */
function assistantMessageId(data: unknown): string | undefined {
  const message = messageOf(data)
  if (message === undefined) return undefined
  const id = (message as { readonly id?: unknown }).id
  return typeof id === 'string' ? id : undefined
}

/** The `content` block array of a message-shaped value, narrowed to text-bearing blocks. */
function messageContent(data: unknown): readonly { readonly text?: unknown }[] | undefined {
  const content = (data as { readonly content?: unknown } | undefined | null)?.content
  if (!Array.isArray(content)) return undefined
  return content.filter(block => (block as { readonly type?: unknown }).type === 'text') as readonly { readonly text?: unknown }[]
}

/** The `message` member of an `assistant/message` payload. */
function messageOf(data: unknown): unknown {
  return (data as { readonly message?: unknown } | undefined | null)?.message
}

/** ISO instant of one event: its committed time, or now when the log carried none. */
function instantOf(event: TranslationEngineLogEvent): string {
  return new Date(typeof event.time === 'number' && Number.isFinite(event.time) ? event.time : Date.now()).toISOString()
}

/**
 * Whether a write failed because the fs sandbox fenced the target.
 *
 * The code is read instead of the error class because the fs provider need not share this module's
 * instance, and the cause chain is walked because a provider may wrap the original failure.
 */
function isSandboxDenial(error: unknown): boolean {
  let current: unknown = error
  for (let depth = 0; depth < 8 && typeof current === 'object' && current !== null; depth += 1) {
    if ((current as { code?: unknown }).code === SANDBOX_DENIED_CODE) return true
    current = (current as { cause?: unknown }).cause
  }
  return false
}

/** Failure code the fs sandbox reports for a target outside the caller's writable roots. */
const SANDBOX_DENIED_CODE = 'FS_SANDBOX_DENIED'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function compare(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
