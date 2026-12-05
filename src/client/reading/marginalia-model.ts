/**
 * Marginalia model: the fragments of the document that have quote-fork children, how many, in what
 * state, and where each fragment sits in the reading column.
 *
 * Pure by construction, using the shared measured-box helpers: the caller measures the boxes and
 * passes the local lineage reads, so nothing here reads the DOM, subscribes, or depends on the order
 * the anchors were measured in. Two quote-forks of one occurrence
 * share its quote and measured position; the same text at another position is another marked occurrence.
 * @module src/client/reading/marginalia-model
 */
import type { LineageBridgeEdge, LineageBridgeView } from '../lineage-bridge.ts'
import { boxesByChild, intersects, type MeasuredAnchor, type ViewportRect } from '../panel/viewport-children.ts'

/** One fragment with quote-fork children: what the margin rail marks. */
export interface MarginaliaMarker {
  /** Quoted text of the fragment, verbatim as the edge attribute it is. */
  readonly quote: string
  /** Smallest capture-time offset of the fragment's quote-forks; orders markers at the same height. */
  readonly offsetHint: number
  /** Number of quote-fork children of this fragment. */
  readonly childCount: number
  /** How many of them lost their position (a stale anchor). */
  readonly staleCount: number
  /** How many of them are tombstoned (session deleted). */
  readonly tombstoneCount: number
  /** Offset of the fragment's first measured line from the viewport's top edge, in pixels. */
  readonly top: number
}

/** Everything one marker derivation needs: the node being read, what is in view, and the bridge reads. */
export interface MarginaliaInput {
  /** Node whose quote-forks are marked: a document root in the reading view, a session in the panel. */
  readonly nodeId: string
  /** Visible box of the scrolling surface the anchors were measured against. */
  readonly viewport: ViewportRect
  /** Measured boxes of the candidate anchors, in any order. */
  readonly anchors: readonly MeasuredAnchor[]
  /** Local lineage reads over the current bridge. */
  readonly reads: Pick<LineageBridgeView, 'childrenOf' | 'treeOf'>
}

/**
 * Derive one marker per fragment that has quote-fork children in view.
 *
 * A fragment is marked when any measured box of one of its children overlaps the viewport, which is the
 * same rule its rows use; a fragment scrolled out of view has no position to mark. Markers are ordered
 * by height, then by capture-time offset, then by quote, which makes the result independent of the
 * caller's measurement order and of any iteration order.
 * @param input - node under view, viewport, measured anchors, and bridge reads.
 * @returns the markers in deterministic order; empty when no quoted fragment is in view.
 */
export function marginaliaMarkers(input: MarginaliaInput): readonly MarginaliaMarker[] {
  const boxes = boxesByChild(input.anchors)
  const groups = new Map<string, MutableMarker>()
  for (const edge of input.reads.childrenOf(input.nodeId)) {
    const measured = boxes.get(edge.childSessionId)
    if (measured === undefined) continue
    const visible = measured.filter(box => intersects(box, input.viewport))
    const first = visible[0]
    if (first === undefined) continue
    const top = Math.min(...visible.map(box => box.top)) - input.viewport.top
    const key = `${edge.quote}\0${first.top}\0${first.left}`
    const group = groups.get(key)
    if (group === undefined) groups.set(key, markerOf(edge, input.reads, top))
    else grow(group, edge, input.reads, top)
  }
  return [...groups.values()].sort(compareMarkers)
}

/** One marker while its fragment's children are being counted. */
interface MutableMarker {
  quote: string
  offsetHint: number
  childCount: number
  staleCount: number
  tombstoneCount: number
  top: number
}

function markerOf(edge: LineageBridgeEdge, reads: MarginaliaInput['reads'], top: number): MutableMarker {
  return {
    quote: edge.quote,
    offsetHint: edge.anchor.offsetHint,
    childCount: 1,
    staleCount: edge.stale === true ? 1 : 0,
    tombstoneCount: tombstoned(edge, reads) ? 1 : 0,
    top,
  }
}

function grow(marker: MutableMarker, edge: LineageBridgeEdge, reads: MarginaliaInput['reads'], top: number): void {
  marker.childCount += 1
  if (edge.stale === true) marker.staleCount += 1
  if (tombstoned(edge, reads)) marker.tombstoneCount += 1
  marker.offsetHint = Math.min(marker.offsetHint, edge.anchor.offsetHint)
  marker.top = Math.min(marker.top, top)
}

/** Whether one child session is a tombstone: a node whose session is deleted and cannot be opened. */
function tombstoned(edge: LineageBridgeEdge, reads: MarginaliaInput['reads']): boolean {
  const node = reads.treeOf(edge.rootDocumentId)?.nodes
    .find(candidate => String(candidate.id) === edge.childSessionId)
  return node?.tombstone === true
}

function compareMarkers(left: MarginaliaMarker, right: MarginaliaMarker): number {
  return (left.top - right.top)
    || (left.offsetHint - right.offsetHint)
    || compare(left.quote, right.quote)
}

function compare(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
