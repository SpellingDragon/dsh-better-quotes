/**
 * One session's root-to-parent chain, derived from the lineage bridge alone.
 *
 * A quote-fork records the chain of the fragment's parent in the child's first message, so a nested fork
 * carries its whole ancestry. Deriving that chain is a walk over the recorded creation edges; a session
 * with no edge reaching a document root — an orphan, or a forest whose edges loop — has no chain at all,
 * and the caller reports that instead of anchoring a child under a guessed root.
 * @module src/client/selection/session-lineage
 */
import type { ParentNodeRef } from '../../lineage/types.ts'
import type { LineageBridgeView } from '../lineage-bridge.ts'

/** The one bridge read the chain walk needs. */
export type SessionLineageReads = Pick<LineageBridgeView, 'parentOf'>

/**
 * Derive the chain a quote-fork from one session records: the document root, every session between it and
 * `sessionId`, then `sessionId` itself.
 *
 * The session is its own deepest link because the caller forks a fragment of *that* session's message: it
 * is the parent of the child about to be created, so `buildParentChain` takes the returned chain as that
 * child's `parentChain` unchanged. Every step asks the bridge for the edge that created the previous node,
 * so the walk follows recorded creation edges only and infers no root.
 * @param reads - lineage bridge reads for the current workspace.
 * @param sessionId - session whose chain is wanted.
 * @returns the chain, document root first, or undefined when the session has no creation edge reaching a
 * document root or its edges loop.
 */
export function sessionParentChain(
  reads: SessionLineageReads,
  sessionId: string,
): readonly ParentNodeRef[] | undefined {
  const chain: ParentNodeRef[] = [{ kind: 'session', id: sessionId }]
  const visited = new Set([sessionId])
  let current = sessionId
  for (;;) {
    const edge = reads.parentOf(current)
    if (edge === undefined) return undefined
    const parent = edge.parentNode
    chain.unshift({ kind: parent.kind, id: String(parent.id) })
    if (parent.kind === 'document') return chain
    const id = String(parent.id)
    if (visited.has(id)) return undefined
    visited.add(id)
    current = id
  }
}
