/**
 * Lineage bridge: the derived JSON document the Host writes so the browser half can browse the
 * forest without a Host round trip per view.
 *
 * One pass generates one document, then writes the same bytes to every workspace root, because a
 * client knows only its session id and the frozen relative path. The bridge is a derivative: a
 * deleted copy is rewritten on the next registry change, and losing every copy loses no lineage.
 *
 * The fs sandbox bounds writes to the session workspace the caller resolved a policy for, so a root
 * it fences is skipped rather than reported: that root receives the bridge from a session of its own
 * later.
 * @module src/lineage/bridge
 */
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { LineageRegistry } from './registry.ts'
import { toDocumentForest, type Clock } from './snapshot.ts'
import { LINEAGE_BRIDGE_FILE } from './transport.ts'
import type { LineageBridge } from './types.ts'

/** Report of a bridge write that did not happen; the caller sees the failure instead of a stale file. */
export class LineageTransportError extends Error {
  readonly code = 'bridge-write-failed'

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'LineageTransportError'
  }
}

/**
 * The per-call file policy the fs sandbox enforces, derived from the filesystem's own write signature
 * so this writer follows whichever policy type the mounted backend declares.
 */
export type LineageBridgePolicy = NonNullable<Parameters<FileSystem['writeText']>[4]>

/**
 * Host services the bridge writer consumes: the workspace roots to write under, the filesystem that
 * writes them, and the log that reports a refusal.
 */
export interface LineageBridgeHost {
  readonly workspaceRegistry: { list(): readonly { readonly path: string }[] }
  readonly fs: {
    resolve(path: string, options?: { readonly cwd?: string }): Promise<{ readonly targetKey: string }>
    /**
     * Write the whole document. A bridge write guards no version and cancels nothing, so the two
     * arguments between the content and the policy stay empty.
     */
    writeText(
      target: { readonly targetKey: string },
      content: string,
      expected?: undefined,
      signal?: undefined,
      sandboxPolicy?: LineageBridgePolicy,
    ): Promise<unknown>
  }
  logger(name: string): {
    debug(format: unknown, ...rest: unknown[]): void
    warn(format: unknown, ...rest: unknown[]): void
    error(format: unknown, ...rest: unknown[]): void
  }
}

/** Failure code the fs sandbox reports for a target outside the caller's writable roots. */
const SANDBOX_DENIED_CODE = 'FS_SANDBOX_DENIED'

/**
 * Write the lineage bridge to every workspace root the sandbox allows.
 * @param ctx - Host services providing `workspaceRegistry`, `fs`, and `logger`.
 * @param registry - the index whose forest the bridge mirrors.
 * @param clock - injected clock for `generatedAt`; one instant per pass.
 * @param policy - the pass's file policy, normally resolved for the session that made its workspace
 *   writable; omitting it leaves the filesystem's own fallback policy in force.
 * @returns resolution after every writable copy is written; a fenced root is skipped.
 * @throws {LineageTransportError} when a root refuses the write for any reason other than the sandbox.
 */
export async function writeLineageBridge(
  ctx: LineageBridgeHost,
  registry: LineageRegistry,
  clock: Clock = () => new Date(),
  policy?: LineageBridgePolicy,
): Promise<void> {
  const bridge: LineageBridge = {
    version: 1,
    generatedAt: clock().toISOString(),
    forest: toDocumentForest(registry.forest()),
  }
  const bytes = `${JSON.stringify(bridge, null, 2)}\n`
  const workspaces = [...ctx.workspaceRegistry.list()].sort((left, right) => compare(left.path, right.path))
  if (workspaces.length === 0) {
    ctx.logger('dsh-better-quotes').warn('no workspace root to write the lineage bridge to')
    return
  }
  const failures: { readonly path: string; readonly cause: unknown }[] = []
  let skipped = 0
  for (const workspace of workspaces) {
    try {
      const target = await ctx.fs.resolve(LINEAGE_BRIDGE_FILE, { cwd: workspace.path })
      await ctx.fs.writeText(target, bytes, undefined, undefined, policy)
    } catch (cause) {
      if (isSandboxDenial(cause)) {
        skipped += 1
        ctx.logger('dsh-better-quotes').debug(`workspace not writable, bridge skipped: ${workspace.path}`)
        continue
      }
      failures.push({ path: workspace.path, cause })
    }
  }
  if (failures.length > 0) {
    const message = `cannot write the lineage bridge to ${failures.map(failure => `${failure.path}/${LINEAGE_BRIDGE_FILE}`).join(', ')}`
    ctx.logger('dsh-better-quotes').error(message)
    throw new LineageTransportError(message, { cause: failures[0]?.cause })
  }
  if (skipped === workspaces.length) {
    ctx.logger('dsh-better-quotes').warn('no writable workspace root for the lineage bridge; every root was fenced')
  }
}

/**
 * Whether a write failed because the fs sandbox fenced the target.
 *
 * The code is read instead of the error class because the backbone provider need not share this
 * plugin's module instance, and the cause chain is walked because a provider may wrap the original
 * failure.
 * @param error - the failure a resolve or write raised.
 * @returns true when the sandbox placed the target outside the caller's writable roots.
 */
function isSandboxDenial(error: unknown): boolean {
  let current: unknown = error
  for (let depth = 0; depth < 8 && typeof current === 'object' && current !== null; depth += 1) {
    if ((current as { code?: unknown }).code === SANDBOX_DENIED_CODE) return true
    current = (current as { cause?: unknown }).cause
  }
  return false
}

function compare(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
