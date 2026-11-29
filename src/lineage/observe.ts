/**
 * Quote-fork observation: the Host records a lineage edge when any session's log receives a
 * quote-fork first message.
 *
 * A quote-fork created by the browser half never passes through this plugin's Host creation path, so
 * the only evidence it exists is its logged first message. The listener reads that message, derives
 * the same edge the creation path derives, and records it through the same idempotent write: two
 * paths, one edge.
 * @module src/lineage/observe
 */
import type { SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import { deriveForkEdge, lineageForkOf } from './edge.ts'
import type { LineageRegistry } from './registry.ts'
import type { LineageEdge } from './types.ts'

/** The session one event was appended to. */
export interface ObservedSession {
  readonly id: SessionId
}

/**
 * Host services the observer consumes: the append feed and the log it reports failures to.
 */
export interface QuoteForkObserveHost {
  on(
    event: 'session/event',
    listener: (session: ObservedSession, event: SessionEvent) => void,
  ): () => void
  logger(name: string): { error(format: unknown, ...rest: unknown[]): void }
}

/**
 * Observe `user/message` appends and record the quote-fork edges they carry.
 *
 * The listener returns its recording promise: the append feed ignores it in production, where a
 * failure is logged and contained, while a caller that drains the feed can await the record.
 * @param ctx - Host services providing the append feed.
 * @param registry - the index every observed quote-fork is written to.
 * @param onRecorded - called after one edge is durable, so the derived bridge can be refreshed.
 * @returns the disposer that stops observing; the fiber unload calls it.
 */
export function observeQuoteForks(
  ctx: QuoteForkObserveHost,
  registry: LineageRegistry,
  onRecorded?: ((edge: LineageEdge) => Promise<void> | void) | undefined,
): () => void {
  return ctx.on('session/event', (session, event) => {
    const logged = lineageForkOf([event])
    if (logged === undefined) return
    const { edge, root } = deriveForkEdge(logged.metadata, {
      childSessionId: String(session.id),
      createdAt: logged.createdAt,
    })
    const record = async (): Promise<void> => {
      await registry.recordFork(edge, root)
      await onRecorded?.(edge)
    }
    return record().catch((error: unknown) => {
      ctx.logger('dsh-better-quotes').error(`cannot record the quote-fork observed at ${edge.childSessionId}: ${errorText(error)}`)
    })
  })
}

/** Readable detail of an unknown failure. */
function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
