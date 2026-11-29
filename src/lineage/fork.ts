/**
 * Quote-fork creation: one empty child session, one logged first message carrying the fragment and
 * its lineage metadata, and one registry edge.
 *
 * A quote-fork is not a native fork. It never copies parent history: the child starts empty and the
 * only link to the parent is the metadata in its first message plus the registry edge. Creation and
 * sending are one operation — the child is driven immediately, with no draft step.
 *
 * The agent factory owns the child session. `ctx.agents.create({ sessionId })` builds the session and
 * its agent under the caller's id, and the driver commits the first `user/message` when it claims the
 * queued turn. Creating that session through `ctx.sessions` first would make the id already exist, and
 * appending the message ourselves would log it twice.
 * @module src/lineage/fork
 */
import { randomUUID } from 'node:crypto'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createUserMessage, type MessageId, type UserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { deriveForkEdge } from './edge.ts'
import { buildParentChain, formatQuoteForkMessage } from './metadata.ts'
import type { LineageRegistry } from './registry.ts'
import {
  isLineageAnchor,
  isLineageSource,
  type LineageAnchor,
  type LineageEdge,
  type LineageMetadata,
  type LineageSource,
  type ParentNodeRef,
} from './types.ts'

/** What a caller asks a quote-fork for. */
export interface QuoteForkRequest {
  /** Where the fragment was quoted from. */
  readonly source: LineageSource
  /** Locator of the fragment inside that source. */
  readonly anchor: LineageAnchor
  /** The quoted fragment text. */
  readonly quote: string
  /** Optional user question, written after the metadata envelope. */
  readonly question?: string | undefined
  /** The parent session's own chain (root → parent); required when the fragment comes from a session. */
  readonly parentChain?: ParentNodeRef[] | undefined
  /** Child session id; omitted, the session store mints one. */
  readonly sessionId?: SessionId | undefined
  /** Capture instant stamped on the registry edge; omitted, the current instant. */
  readonly createdAt?: string | undefined
  /** Set when the fragment could not be located after an edit. */
  readonly stale?: boolean | undefined
  /** Native-fork seed history is never available to a quote-fork. */
  readonly seed?: never
  /** Native-fork seeded marker is never available to a quote-fork. */
  readonly isSeeded?: never
  /** Native-fork inherited prefix length is never available to a quote-fork. */
  readonly inheritedEventCount?: never
}

/** What a quote-fork produced. */
export interface QuoteForkResult {
  readonly childSessionId: SessionId
  readonly messageId: MessageId
  readonly metadata: LineageMetadata
  readonly edge: LineageEdge
}

/** The session a quote-fork appends its first message to. */
export interface QuoteForkSession {
  readonly id: SessionId
  append(type: 'user/message', data: UserMessage, intent: { readonly surfaceOp: 'append' }): unknown
}

/**
 * Host services a quote-fork drives: the agent factory that creates the child session and its agent
 * under one identity, plus that agent. Deliberately narrow — the quote-fork passes no fork seed, no
 * inherited prefix, and no parent-session header.
 */
export interface QuoteForkHost {
  readonly agents: {
    create(options: { readonly sessionId: SessionId }): Promise<{
      readonly agent: { readonly session: { readonly id: SessionId }; followup(message: UserMessage): void }
    }>
  }
}

/** Everything {@link createQuoteFork} needs from the Host entry. */
export interface QuoteForkContext extends QuoteForkRequest {
  readonly registry: LineageRegistry
}

/**
 * Create a quote-fork child session and record its lineage edge.
 * @param ctx - Host services providing the agent factory.
 * @param request - fragment source, anchor, quote, optional question, and the bound registry.
 * @returns the child session, its first message id, the metadata it carries, and the stored edge.
 * @throws {TypeError} when the request carries no lineage metadata or asks for inherited history.
 */
export async function createQuoteFork(ctx: QuoteForkHost, request: QuoteForkContext): Promise<QuoteForkResult> {
  const { source, anchor, quote, question, registry } = request
  assertNoInheritedHistory(request)
  if (!isLineageSource(source) || !isLineageAnchor(anchor) || quote.trim() === '') {
    throw new TypeError('a quote-fork needs lineage metadata: source identity, an anchor, and the quoted fragment')
  }
  const parentChain = buildParentChain({ source, parentChain: request.parentChain })
  const metadata: LineageMetadata = { source, anchor, parentChain, quote }
  const message = createUserMessage({
    content: [{ type: 'text', text: formatQuoteForkMessage(metadata, question) }],
    source: { kind: 'user' },
  })

  const handle = await ctx.agents.create({ sessionId: request.sessionId ?? mintChildSessionId() })
  handle.agent.followup(message)

  const { edge, root } = deriveForkEdge(metadata, {
    childSessionId: String(handle.agent.session.id),
    createdAt: request.createdAt ?? new Date().toISOString(),
    stale: request.stale,
  })
  await registry.recordFork(edge, root)
  return { childSessionId: handle.agent.session.id, messageId: message.id, metadata, edge }
}

/** Identity of a quote-fork child: the plugin names the session it asks the agent factory to own. */
function mintChildSessionId(): SessionId {
  return brandString<SessionId>(`quote-fork-${randomUUID()}`)
}

/** Reject a request that names native-fork inheritance fields. */
function assertNoInheritedHistory(request: QuoteForkRequest): void {
  for (const field of ['seed', 'isSeeded', 'inheritedEventCount'] as const) {
    if (field in request) {
      throw new TypeError(`a quote-fork never inherits parent history: ${field} is not available`)
    }
  }
}
