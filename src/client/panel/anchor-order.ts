/**
 * Anchor position order: where one quote-fork child sits in its source, written once for every
 * surface that lists children of a node — the viewport rows and the lineage tree.
 *
 * The keys come from the edge the Host wrote, never from the order a caller happened to collect its
 * rows in, so both surfaces derive the same order from the same bridge.
 * @module src/client/panel/anchor-order
 */
import type { LineageAnchor } from '../../lineage/types.ts'

/** The three keys one child is ordered by: its anchor position, the Host write order, and its id. */
export interface AnchorOrder {
  /** Anchor of the edge that created this child. */
  readonly anchor: LineageAnchor
  /** Index of the edge in the order the Host wrote it: capture instant, then child session id. */
  readonly hostOrder: number
  /** Session this quote-fork created; the last key, so ties never follow the caller's input order. */
  readonly childSessionId: string
}

/**
 * Position of one anchor in its source.
 * @param anchor - document or session anchor of the creating edge.
 * @returns log position then offset for a session anchor, offset alone for a document anchor.
 */
function anchorPosition(anchor: LineageAnchor): readonly [number, number] {
  return 'messageId' in anchor ? [anchor.seq, anchor.offsetHint] : [0, anchor.offsetHint]
}

/**
 * Order two children of one parent.
 * @param left - first candidate.
 * @param right - second candidate.
 * @returns negative when `left` comes first: anchor position, then Host write order, then child id.
 */
export function compareAnchorOrder(left: AnchorOrder, right: AnchorOrder): number {
  const leftPosition = anchorPosition(left.anchor)
  const rightPosition = anchorPosition(right.anchor)
  return (leftPosition[0] - rightPosition[0])
    || (leftPosition[1] - rightPosition[1])
    || (left.hostOrder - right.hostOrder)
    || compareIds(left.childSessionId, right.childSessionId)
}

function compareIds(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
