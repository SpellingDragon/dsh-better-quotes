// @vitest-environment jsdom
/** The lineage panel: the shared tree, its header gestures, and the unavailable/empty reports. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { LineagePanel, type LineagePanelProps } from '../src/client/panel/LineagePanel.tsx'
import type { LineageTreeNode } from '../src/client/panel/lineage-tree.ts'
import { NodeId } from '../src/lineage/types.ts'
import { translate } from './interaction-fixture.client.ts'

afterEach(() => { cleanup() })

const nodes: readonly LineageTreeNode[] = [
  {
    id: NodeId('/notes.md'), kind: 'document', title: '/notes.md', quote: undefined, depth: 0,
    current: false, stale: false, tombstone: false, openable: true, locatable: false, discussable: false,
    hasChildren: true, defaultCollapsed: false,
    translationBadge: undefined,
  },
  {
    id: NodeId('child-1'), kind: 'session', title: 'First child', quote: 'first fragment', depth: 1,
    current: true, stale: false, tombstone: false, openable: true, locatable: true, discussable: true,
    hasChildren: false, defaultCollapsed: true,
    translationBadge: undefined,
  },
  {
    id: NodeId('child-2'), kind: 'session', title: 'Second child', quote: 'second fragment', depth: 1,
    current: false, stale: true, tombstone: false, openable: true, locatable: false, discussable: false,
    hasChildren: false, defaultCollapsed: true,
    translationBadge: undefined,
  },
  {
    id: NodeId('child-3'), kind: 'session', title: 'Deleted child', quote: 'deleted fragment', depth: 1,
    current: false, stale: false, tombstone: true, openable: false, locatable: false, discussable: false,
    hasChildren: false, defaultCollapsed: true,
    translationBadge: undefined,
  },
]

function mount(overrides: Partial<LineagePanelProps> = {}) {
  const props = {
    nodes,
    unavailable: undefined,
    backAvailable: true,
    focusedQuote: undefined,
    onJump: vi.fn(),
    onLocate: vi.fn(),
    onDiscuss: vi.fn(),
    onBack: vi.fn(),
    onSummonMindmap: vi.fn(),
    failure: undefined,
    t: translate,
    ...overrides,
  } as LineagePanelProps
  return { ...render(<LineagePanel {...props} />), props }
}

describe('LineagePanel', () => {
  it('renders the tree rows and invokes jump, discuss, and back callbacks', () => {
    const ui = mount()

    expect(ui.getByText('first fragment')).toBeDefined()

    fireEvent.click(ui.getByRole('button', { name: 'First child' }))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['lineage.discuss'] }))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['lineage.back'] }))

    expect(ui.props.onJump).toHaveBeenCalledWith(expect.objectContaining({ id: 'child-1' }))
    expect(ui.props.onDiscuss).toHaveBeenCalledWith(expect.objectContaining({ id: 'child-1' }))
    expect(ui.props.onBack).toHaveBeenCalledOnce()
  })

  it('disables jump for a tombstone row and keeps the stale row without a locate', () => {
    const ui = mount()

    const tombstone = ui.getByRole('button', { name: 'Deleted child' })
    expect((tombstone as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(tombstone)
    expect(ui.props.onJump).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'child-3' }))
    expect(ui.getByText('deleted fragment')).toBeDefined()

    const stale = ui.getAllByRole('button', { name: interactionZh['lineage.stale'] })[0]
    if (stale === undefined) throw new Error('no stale position row')
    expect((stale as HTMLButtonElement).disabled).toBe(true)
    expect(ui.getByText('second fragment')).toBeDefined()
  })

  it('offers the mindmap expand entry from the header', () => {
    const ui = mount()

    fireEvent.click(ui.getByRole('button', { name: interactionZh['lineage.expand'] }))

    expect(ui.props.onSummonMindmap).toHaveBeenCalledOnce()
  })

  it('leaves the panel title to its landing place and keeps it only as the section name', () => {
    const ui = mount()

    expect(ui.queryByText(interactionZh['lineage.title'])).toBeNull()
    expect(ui.getByLabelText(interactionZh['lineage.title']).tagName).toBe('SECTION')
  })

  it('shows an unavailable state when the chain cannot be derived', () => {
    const ui = mount({ nodes: [], unavailable: 'orphan' })

    expect(ui.getByText(interactionZh['lineage.unavailable'])).toBeDefined()
  })
})
