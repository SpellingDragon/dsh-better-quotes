/**
 * Tidy-tree layout for one strict lineage tree: layered node coordinates and the connectors that join
 * each quote-fork parent to its child session.
 *
 * The layout is self-built rather than delegated to a graph library. A lineage tree is a strict tree
 * — every quote-fork has exactly one parent — so layering plus subtree-width sibling spacing settles
 * every position without a general graph solver. Evaluation reads only the input set, never the order
 * the nodes and links arrive in, so a re-render of the same tree never moves a node.
 *
 * An input that cannot be a strict tree is reported instead of guessed around: a child with two
 * parents, a parent chain closing a cycle, a second node without a parent, and a link naming an
 * undeclared node each throw {@link StrictTreeLayoutError} and produce no coordinates.
 * @module src/client/mindmap/tidy-tree
 */

/** One node the layout positions: a lineage node's identity, without its kind or label. */
export interface TidyTreeNode {
  readonly id: string
}

/** One parent-to-child pair the layout routes: the child session and the node it was quote-forked from. */
export interface TidyTreeLink {
  readonly from: string
  readonly to: string
}

/** Node box and spacing that pixel coordinates are expressed in; the renderer supplies its own metrics. */
export interface TidyTreeMetrics {
  readonly nodeWidth: number
  readonly nodeHeight: number
  /** Horizontal gap between two boxes of one layer. */
  readonly gapX: number
  /** Vertical gap between two layers. */
  readonly gapY: number
}

/** One layout pass: a strict tree's nodes and links, plus the metrics its coordinates use. */
export interface TidyTreeInput {
  readonly nodes: readonly TidyTreeNode[]
  readonly links: readonly TidyTreeLink[]
  readonly metrics: TidyTreeMetrics
}

/** One point of a connector polyline, in the same pixel space as the node coordinates. */
export interface TidyTreePoint {
  readonly x: number
  readonly y: number
}

/** One positioned node, given by its box center. */
export interface TidyTreePosition {
  readonly id: string
  /** Box center from the layout's left edge; sibling subtrees occupy disjoint spans. */
  readonly x: number
  /** Box center from the layout's top edge; one layer per depth. */
  readonly y: number
}

/**
 * One routed parent-to-child connector: parent bottom-center, halfway down, across, child top-center.
 * The polyline is geometry, not SVG, so the renderer picks how to draw it.
 */
export interface TidyTreeConnector {
  readonly from: string
  readonly to: string
  readonly points: readonly TidyTreePoint[]
}

/** Laid-out strict tree: positions in input-id order, connectors in parent order. */
export interface TidyTreeLayout {
  readonly nodes: readonly TidyTreePosition[]
  readonly connectors: readonly TidyTreeConnector[]
  /** Full layout width, i.e. the span of every layer. */
  readonly width: number
  /** Full layout height, i.e. the layers stacked with their gaps. */
  readonly height: number
}

/** Which strict-tree invariant an input broke. */
export type StrictTreeViolation = 'multi-parent' | 'cycle' | 'multiple-roots' | 'unknown-node'

/** Failure of one layout pass: the input is not a strict tree, so it yields no coordinates. */
export class StrictTreeLayoutError extends Error {
  readonly code: StrictTreeViolation

  /**
   * @param code - which invariant the input broke.
   * @param message - what the input contained, naming the offending node.
   */
  constructor(code: StrictTreeViolation, message: string) {
    super(message)
    this.name = 'StrictTreeLayoutError'
    this.code = code
  }
}

/** Working node of one layout pass: identity plus the mutable position being derived. */
interface Work {
  readonly id: string
  readonly kids: Work[]
  /** Layer index; the root is 0. */
  depth: number
  /** Leaf slot index, or the centered mean over the children. */
  x: number
}

/**
 * Lay out one strict lineage tree.
 *
 * The root — the single node no link names as a child — sits on the first layer and every child one
 * layer deeper. Siblings are ordered by node id and each claims the horizontal span of its subtree: a
 * leaf takes the next free slot, a parent centers over its first and last child, so a wider subtree
 * pushes its siblings aside instead of overlapping them.
 * @param input - the tree's nodes and links, plus the metrics coordinates use.
 * @returns node positions and parent-to-child connectors with the layout's full extent.
 * @throws {StrictTreeLayoutError} when the input is not a strict tree.
 */
export function layoutStrictTree(input: TidyTreeInput): TidyTreeLayout {
  const { nodeWidth, nodeHeight, gapX, gapY } = input.metrics
  const work = new Map<string, Work>()
  for (const node of input.nodes) work.set(node.id, { id: node.id, kids: [], depth: 0, x: 0 })
  if (work.size === 0) return { nodes: [], connectors: [], width: 0, height: 0 }

  const links = [...input.links].sort((left, right) => compare(left.to, right.to) || compare(left.from, right.from))
  const parentOf = new Map<string, string>()
  for (const link of links) {
    const parent = work.get(link.from)
    const child = work.get(link.to)
    if (parent === undefined || child === undefined) {
      throw new StrictTreeLayoutError(
        'unknown-node',
        `link ${link.from} -> ${link.to} names a node this tree does not declare`,
      )
    }
    const known = parentOf.get(link.to)
    if (known !== undefined && known !== link.from) {
      throw new StrictTreeLayoutError('multi-parent', `node ${link.to} is the child of both ${known} and ${link.from}`)
    }
    if (known !== undefined) continue
    parentOf.set(link.to, link.from)
    parent.kids.push(child)
  }
  for (const node of work.values()) node.kids.sort((left, right) => compare(left.id, right.id))

  const parentless = [...work.values()]
    .filter(node => !parentOf.has(node.id))
    .sort((left, right) => compare(left.id, right.id))
  if (parentless.length === 0) {
    throw new StrictTreeLayoutError('cycle', `no node is a root: all ${work.size} nodes have a parent`)
  }
  if (parentless.length > 1) {
    const named = parentless.map(node => node.id).join(', ')
    throw new StrictTreeLayoutError(
      'multiple-roots',
      `a strict tree has one root, but ${parentless.length} nodes have no parent: ${named}`,
    )
  }

  const order: Work[] = []
  const reached = new Set<string>()
  let slots = 0
  let deepest = 0
  const stack: Work[] = [...parentless]
  let current = stack.pop()
  while (current !== undefined) {
    order.push(current)
    reached.add(current.id)
    if (current.depth > deepest) deepest = current.depth
    if (current.kids.length === 0) {
      current.x = slots
      slots += 1
    } else {
      for (const kid of [...current.kids].reverse()) {
        kid.depth = current.depth + 1
        stack.push(kid)
      }
    }
    current = stack.pop()
  }
  const missing = [...work.values()].filter(node => !reached.has(node.id)).map(node => node.id).sort(compare)
  if (missing.length > 0) {
    throw new StrictTreeLayoutError('cycle', `the parent chain of ${missing.join(', ')} never reaches the root`)
  }

  for (const node of [...order].reverse()) {
    if (node.kids.length === 0) continue
    let first = 0
    let last = 0
    for (const [index, kid] of node.kids.entries()) {
      if (index === 0) first = kid.x
      last = kid.x
    }
    node.x = (first + last) / 2
  }

  const center = (node: Work): TidyTreePoint => ({
    x: node.x * (nodeWidth + gapX) + nodeWidth / 2,
    y: node.depth * (nodeHeight + gapY) + nodeHeight / 2,
  })
  const ordered = [...work.values()].sort((left, right) => compare(left.id, right.id))
  const nodes = ordered.map(node => ({ id: node.id, ...center(node) }))
  const connectors: TidyTreeConnector[] = []
  for (const node of ordered) {
    for (const kid of node.kids) {
      const parent = center(node)
      const child = center(kid)
      const below = parent.y + nodeHeight / 2
      const above = child.y - nodeHeight / 2
      const midY = (below + above) / 2
      connectors.push({
        from: node.id,
        to: kid.id,
        points: [
          { x: parent.x, y: below },
          { x: parent.x, y: midY },
          { x: child.x, y: midY },
          { x: child.x, y: above },
        ],
      })
    }
  }

  return {
    nodes,
    connectors,
    width: slots * nodeWidth + (slots - 1) * gapX,
    height: (deepest + 1) * nodeHeight + deepest * gapY,
  }
}

function compare(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
