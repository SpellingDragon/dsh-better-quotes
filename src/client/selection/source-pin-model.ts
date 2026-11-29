/**
 * The source pin's read model: which fragment a quote-fork child was created from, and the document
 * whose lineage tree holds that edge.
 *
 * Derived from the lineage bridge alone — the child's creation edge and the path of its tree root — so
 * the pin answers without a Host call, and a session the bridge records no creation edge for has no pin
 * rather than a guessed source.
 * @module src/client/selection/source-pin-model
 */
import type { LineageBridgeView } from '../lineage-bridge.ts'

/** Where a quote-fork child's fragment came from, as the pin presents it. */
export interface SourcePinSource {
  /** The quoted fragment, verbatim. */
  readonly quote: string
  /** Path of the document at the root of the child's lineage tree. */
  readonly documentPath: string
  /** Whether the anchor no longer locates: the relationship survives, the position is unknown. */
  readonly stale: boolean
  /** Session that quoted from one of its messages; absent when the fragment came from the document. */
  readonly parentSessionId: string | undefined
}

/** The two bridge reads the pin derives from. */
export type SourcePinReads = Pick<LineageBridgeView, 'parentOf' | 'treeOf'>

/**
 * Derive the source pin of one session.
 * @param reads - lineage bridge reads for the current workspace.
 * @param sessionId - session whose creation edge is asked for.
 * @returns the pin, or undefined when the session was not created by a quote-fork.
 */
export function sourcePinOf(reads: SourcePinReads, sessionId: string): SourcePinSource | undefined {
  const edge = reads.parentOf(sessionId)
  if (edge === undefined) return undefined
  const tree = reads.treeOf(edge.rootDocumentId)
  if (tree === undefined) return undefined
  return {
    quote: edge.quote,
    documentPath: tree.root.path,
    stale: edge.stale === true,
    parentSessionId: edge.parentNode.kind === 'session' ? String(edge.parentNode.id) : undefined,
  }
}
