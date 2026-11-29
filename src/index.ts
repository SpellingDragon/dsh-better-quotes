/**
 * Host entry for dsh-better-quotes: the lineage data layer and the derived bridge the browser half
 * reads.
 *
 * The entry opens the lineage registry over its storageDomain unit and holds it through a
 * `ctx.effect`, so unloading the plugin releases the backend unit. Every registry mutation it exposes
 * is followed by a bridge write, and the entry writes the bridge again whenever a session becomes
 * live: a session entering the store is the first moment its workspace root is writable under that
 * session's own file policy, so the bridge exists for the active workspace even before any quote-fork.
 *
 * The bridge is derived, so no bridge write it triggers can fail the plugin: the registry still opens,
 * a quote-fork still records its edge, and a lost bridge costs one rewrite on the next change.
 *
 * Exposed helpers take the same context `apply` wired and resolve the host it opened, so a consumer
 * drives the real production path rather than a hand-built one.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-attachment'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-fs'
import type { Session } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-storage-domain'
import type {} from '@deepseek-ai/dsh-workspace'
import { registerLineageAnalysis } from './lineage/analysis.ts'
import { writeLineageBridge, type LineageBridgePolicy } from './lineage/bridge.ts'
import { createQuoteFork, type QuoteForkRequest, type QuoteForkResult } from './lineage/fork.ts'
import { observeQuoteForks } from './lineage/observe.ts'
import {
  createTranslationProjectionStore,
  observeTranslations,
  rebuildFromSessions,
} from './lineage/translation-store.ts'
import { openLineageRegistry, type LineageRegistry } from './lineage/registry.ts'

/** Host plugin name. */
export const name = 'dsh-better-quotes'

/**
 * Services the Host half consumes: the registry's medium and rebuild scan, the agent factory that owns
 * created sessions, the bridge's files, the append feed quote-forks are observed on, the analysis
 * command registry, and the snapshot's attachment store.
 */
export const inject = [
  'storageDomain',
  'sessionQuery',
  'agents',
  'fs',
  'workspaceRegistry',
  'commands',
  'attachments',
]

/** The wired lineage data layer one Host context owns. */
export interface LineageHost {
  /** The registry index: quote-fork navigation and snapshot export. */
  readonly registry: LineageRegistry
  /**
   * Create a quote-fork and refresh the bridge.
   * @param request - fragment source, anchor, quote, and optional question.
   * @returns the child session, its first message id, the metadata, and the stored edge.
   */
  createQuoteFork(request: QuoteForkRequest): Promise<QuoteForkResult>
  /**
   * Mark one session node as deleted, keeping its quote, and refresh the bridge.
   * @param sessionId - the deleted session.
   * @returns resolution after the record is durable and the bridge rewritten.
   */
  tombstone(sessionId: string): Promise<void>
  /**
   * Rebuild the index from persisted session messages and refresh the bridge.
   * @returns resolution after every scanned quote-fork is recorded and the bridge rewritten.
   */
  rebuild(): Promise<void>
  /**
   * Derive the lineage snapshot of the current forest.
   * @returns YAML text.
   */
  exportSnapshot(): string
  /**
   * Rewrite the bridge from the current forest.
   *
   * A workspace root the fs sandbox fences is skipped, and a refused write rejects here so a direct
   * caller learns of it; the registry mutations below use the contained path instead.
   * @returns resolution after every writable workspace root holds the new bytes.
   */
  writeBridge(): Promise<void>
}

const hosts = new WeakMap<Context, Promise<LineageHost>>()

/**
 * Register the lineage data layer on one Host context.
 * @param ctx - Host context owning every contribution.
 */
export function apply(ctx: Context): void {
  hosts.set(ctx, openLineageHost(ctx))
}

/**
 * Resolve the data layer `apply` wired for this context.
 * @param ctx - the same context passed to {@link apply}.
 * @returns the opened host; rejects when the registry cannot open.
 * @throws {TypeError} when `apply` never ran for this context.
 */
export function lineageHost(ctx: Context): Promise<LineageHost> {
  const pending = hosts.get(ctx)
  if (pending === undefined) {
    throw new TypeError('the lineage data layer is available only after apply(ctx)')
  }
  return pending
}

/**
 * The sandbox policy service this entry resolves one session's file policy from.
 *
 * Declared here because the service is optional: an unsandboxed composition mounts no policy and
 * every write runs under the filesystem's own fallback.
 */
interface SandboxPolicySource {
  resolve(request: { readonly session: Session }): LineageBridgePolicy
}

/**
 * Rewrite the bridge, containing a refused write.
 *
 * The registry is the truth and the bridge is derived, so a workspace that refuses the write must not
 * fail the registry mutation that produced the forest. A root the fs sandbox fences never rejects at
 * all: the writer skips it and that root receives the bridge from a session of its own later.
 * @param ctx - Host context holding the filesystem and the log.
 * @param registry - the index whose forest the bridge mirrors.
 * @param policy - the pass's file policy, absent before any session made a workspace writable.
 */
async function containBridgeWrite(
  ctx: Context,
  registry: LineageRegistry,
  policy?: LineageBridgePolicy,
): Promise<void> {
  try {
    await writeLineageBridge(ctx, registry, undefined, policy)
  } catch (error) {
    ctx.logger('dsh-better-quotes').warn(`cannot refresh the lineage bridge: ${String(error)}`)
  }
}

/**
 * Resolve the file policy the session's own workspace is writable under.
 * @param ctx - Host context that may carry a sandbox policy service.
 * @param session - the session whose workspace receives the bridge, if one is live.
 * @returns the resolved policy, or undefined before any session or without a sandbox.
 */
function policyOf(ctx: Context, session: Session | undefined): LineageBridgePolicy | undefined {
  if (session === undefined) return undefined
  const policy: SandboxPolicySource | undefined = ctx.get('sandboxPolicy')
  return policy?.resolve({ session })
}

/** Open the registry, wire observation and the analysis command, and write the initial bridge. */
async function openLineageHost(ctx: Context): Promise<LineageHost> {
  const registry = await openLineageRegistry(ctx)
  /** The session that last made a workspace writable, and so the root this entry writes for. */
  let activeSession: Session | undefined
  let writes: Promise<void> = Promise.resolve()
  /**
   * Run one bridge pass after every pass already queued, so the last requested pass is the last write
   * instead of an older forest overwriting a newer one.
   * @param pass - the pass to run; its own outcome reaches only its caller.
   * @returns completion of this pass.
   */
  const enqueue = (pass: () => Promise<void>): Promise<void> => {
    const queued = writes.then(pass)
    writes = queued.catch(() => undefined)
    return queued
  }
  const writeBridge = (): Promise<void> =>
    enqueue(() => writeLineageBridge(ctx, registry, undefined, policyOf(ctx, activeSession)))
  const refreshBridge = (): Promise<void> =>
    enqueue(() => containBridgeWrite(ctx, registry, policyOf(ctx, activeSession)))
  const host: LineageHost = {
    registry,
    async createQuoteFork(request) {
      const result = await createQuoteFork(ctx, { ...request, registry })
      await refreshBridge()
      return result
    },
    async tombstone(sessionId) {
      await registry.tombstone(sessionId)
      await refreshBridge()
    },
    async rebuild() {
      await registry.rebuild()
      await refreshBridge()
    },
    exportSnapshot: () => registry.exportSnapshot(),
    writeBridge,
  }
  observeQuoteForks(ctx, registry, () => refreshBridge())
  // The translation projection folds engine events live: the engine session's log stays the only
  // durable record, and the files under .better-quotes/translations/ are what it projects onto. The
  // observer belongs to this fiber, so unloading the plugin stops folding; a store created here holds
  // no cross-reload state beyond what the next engine events rebuild.
  const translationStore = createTranslationProjectionStore({
    fs: ctx.fs,
    workspaceRegistry: ctx.workspaceRegistry,
    logger: ctx.logger,
    // The projection writes under the same session policy the bridge writes under: a workspace root
    // the sandbox fences for that session is skipped exactly like a fenced bridge write.
    sandboxPolicy: () => policyOf(ctx, activeSession),
  })
  // Observing starts immediately. A restarted Host adopts a translation's on-disk index the first time
  // it sees that engine's next unit envelope, so no eager scan of every session log is needed.
  observeTranslations(ctx, translationStore)
  registerLineageAnalysis(ctx, registry)
  // A session entering the store makes its own workspace root writable, so the bridge is written for
  // that workspace before any quote-fork exists. The listener's disposer belongs to this plugin's
  // fiber, whose unload removes it.
  ctx.on('session/created', (session) => {
    activeSession = session
    return refreshBridge()
  })
  await refreshBridge()
  return host
}
