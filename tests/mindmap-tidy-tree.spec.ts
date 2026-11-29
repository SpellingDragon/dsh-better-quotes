/** The self-built tidy-tree settles a strict lineage tree into layered coordinates that do not move between evaluations. */
import { describe, expect, it } from 'vitest'
import {
  layoutStrictTree,
  StrictTreeLayoutError,
  type StrictTreeViolation,
  type TidyTreeInput,
  type TidyTreeLink,
  type TidyTreeNode,
} from '../src/client/mindmap/tidy-tree.ts'

const metrics = { nodeWidth: 100, nodeHeight: 40, gapX: 20, gapY: 30 }

const documentRoot = 'docs/guide.md'
const nodes: readonly TidyTreeNode[] = [
  { id: documentRoot },
  { id: 'session-a' },
  { id: 'session-b' },
  { id: 'session-c' },
  { id: 'session-d' },
]
const links: readonly TidyTreeLink[] = [
  { from: documentRoot, to: 'session-a' },
  { from: documentRoot, to: 'session-b' },
  { from: 'session-a', to: 'session-c' },
  { from: 'session-a', to: 'session-d' },
]

/** The violation code one non-strict input raises, so a rejection is asserted by its typed reason. */
function violationOf(input: TidyTreeInput): StrictTreeViolation {
  try {
    layoutStrictTree(input)
  } catch (error) {
    if (error instanceof StrictTreeLayoutError) return error.code
    throw error
  }
  throw new Error('layout produced coordinates for an input that is not a strict tree')
}

describe('layoutStrictTree', () => {
  it('lays out a strict lineage tree with deterministic node coordinates', () => {
    const layout = layoutStrictTree({ nodes, links, metrics })

    expect(layout.nodes).toEqual([
      { id: documentRoot, x: 200, y: 20 },
      { id: 'session-a', x: 110, y: 90 },
      { id: 'session-b', x: 290, y: 90 },
      { id: 'session-c', x: 50, y: 160 },
      { id: 'session-d', x: 170, y: 160 },
    ])
    expect(layout.width).toBe(340)
    expect(layout.height).toBe(180)
    expect(layout.connectors).toHaveLength(4)
    expect(layout.connectors.find(connector => connector.to === 'session-a')).toEqual({
      from: documentRoot,
      to: 'session-a',
      points: [
        { x: 200, y: 40 },
        { x: 200, y: 55 },
        { x: 110, y: 55 },
        { x: 110, y: 70 },
      ],
    })

    expect(layoutStrictTree({ nodes, links, metrics })).toEqual(layout)
    expect(layoutStrictTree({ nodes: [...nodes].reverse(), links: [...links].reverse(), metrics })).toEqual(layout)
  })

  it('rejects a multi-parent edge as a strict-tree violation', () => {
    const secondParent: readonly TidyTreeLink[] = [...links, { from: 'session-b', to: 'session-c' }]

    expect(violationOf({ nodes, links: secondParent, metrics })).toBe('multi-parent')
  })

  it('rejects a cycle as a strict-tree violation', () => {
    const cycle: readonly TidyTreeLink[] = [
      { from: 'session-a', to: 'session-b' },
      { from: 'session-b', to: 'session-a' },
    ]

    expect(violationOf({ nodes: [{ id: 'session-a' }, { id: 'session-b' }], links: cycle, metrics })).toBe('cycle')
  })

  it('rejects a second node without a parent as a strict-tree violation', () => {
    expect(violationOf({ nodes: [{ id: 'session-a' }, { id: 'session-b' }], links: [], metrics })).toBe('multiple-roots')
  })

  it('rejects a link naming an undeclared node as a strict-tree violation', () => {
    expect(violationOf({ nodes: [{ id: 'session-a' }], links: [{ from: 'session-a', to: 'session-b' }], metrics })).toBe(
      'unknown-node',
    )
  })

  it('lays out no node for an empty tree', () => {
    expect(layoutStrictTree({ nodes: [], links: [], metrics })).toEqual({ nodes: [], connectors: [], width: 0, height: 0 })
  })
})
