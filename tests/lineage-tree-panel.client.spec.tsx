// @vitest-environment jsdom
/** The lineage tree component: the chain a reader sees, the current row, and the actions a row allows. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { LineagePanel } from '../src/client/panel/LineagePanel.tsx'
import { LineageTree, type LineageTreeProps } from '../src/client/panel/LineageTree.tsx'
import type { LineageTreeNode } from '../src/client/panel/lineage-tree.ts'
import { NodeId } from '../src/lineage/types.ts'
import { translate } from './interaction-fixture.client.ts'

afterEach(() => { cleanup() })

/** One row as the model hands it over, with every default a quiet session row would carry. */
function node(fields: {
  readonly id: string
  readonly title: string
  readonly depth: number
  readonly kind?: 'document' | 'session' | 'translation'
  readonly quote?: string
  readonly current?: boolean
  readonly stale?: boolean
  readonly tombstone?: boolean
  readonly openable?: boolean
  readonly locatable?: boolean
  readonly discussable?: boolean
  readonly hasChildren?: boolean
  readonly defaultCollapsed?: boolean
}): LineageTreeNode {
  return {
    id: NodeId(fields.id),
    kind: fields.kind ?? 'session',
    title: fields.title,
    quote: fields.quote,
    depth: fields.depth,
    current: fields.current ?? false,
    stale: fields.stale ?? false,
    tombstone: fields.tombstone ?? false,
    openable: fields.openable ?? true,
    locatable: fields.locatable ?? false,
    discussable: fields.discussable ?? false,
    hasChildren: fields.hasChildren ?? false,
    defaultCollapsed: fields.defaultCollapsed ?? false,
    translationBadge: undefined,
  }
}

function mount(overrides: Partial<LineageTreeProps> = {}) {
  const props: LineageTreeProps = {
    nodes: [],
    onJump: vi.fn(),
    onLocate: vi.fn(),
    onDiscuss: vi.fn(),
    t: translate,
    ...overrides,
  }
  return { ...render(<LineageTree {...props} />), props }
}

describe('LineageTree', () => {
  it('renders the chain and its subtree with the current node marked', () => {
    const nodes = [
      node({ id: '/docs/guide.md', title: 'Guide', depth: 0, kind: 'document', hasChildren: true }),
      node({ id: 'parent-1', title: 'Parent', depth: 1, quote: 'parent fragment', hasChildren: true }),
      node({ id: 'current-1', title: 'Current', depth: 2, quote: 'current fragment', current: true, hasChildren: true }),
      node({ id: 'child-1', title: 'Child', depth: 3, quote: 'child fragment', locatable: true, discussable: true }),
    ]
    const ui = mount({ nodes })

    expect(ui.container.querySelector('[data-bq-lineage-tree]')).not.toBeNull()
    for (const title of ['Guide', 'Parent', 'Current', 'Child']) expect(ui.getByText(title)).toBeDefined()
    // Indentation is the row's depth, and the quote of the creating edge stays on the row.
    expect(ui.container.querySelectorAll('[data-bq-lineage-depth]').length).toBe(4)
    expect(ui.getByText('parent fragment')).toBeDefined()

    // The surface marks which node it is showing, and says so in words beside the title.
    const currentRow = ui.getByText('Current').closest('li')
    expect(currentRow?.getAttribute('aria-current')).toBe('true')
    expect(currentRow?.textContent).toContain(interactionZh['lineage.current'])
    expect(ui.getByText('Parent').closest('li')?.getAttribute('aria-current')).toBeNull()

    // Locate and discuss belong to the current node's direct child.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['lineage.locate'] }))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['lineage.discuss'] }))
    expect(ui.props.onLocate).toHaveBeenCalledWith(expect.objectContaining({ id: 'child-1' }))
    expect(ui.props.onDiscuss).toHaveBeenCalledWith(expect.objectContaining({ id: 'child-1' }))

    // A row opens its own node, and the whole node travels so the caller can route on its kind.
    fireEvent.click(ui.getByRole('button', { name: 'Parent' }))
    expect(ui.props.onJump).toHaveBeenCalledWith(expect.objectContaining({ id: 'parent-1', kind: 'session' }))
  })

  it('omits the quote line when the row title already is the fragment', () => {
    const ui = mount({
      nodes: [node({ id: 'child-1', title: 'beta', quote: 'beta', depth: 0 })],
    })

    expect(ui.getByText('beta')).toBeDefined()
    expect(ui.container.querySelectorAll('.bq-lineage-quote')).toHaveLength(0)
  })

  it('reserves the disclosure slot on every row so leaf titles align under their parent', () => {
    const ui = mount({
      nodes: [
        node({ id: '/docs/guide.md', title: 'Guide', depth: 0, kind: 'document', hasChildren: true }),
        node({ id: 'leaf-1', title: 'Leaf', depth: 1, quote: 'leaf fragment' }),
      ],
    })

    const rows = [...ui.container.querySelectorAll('[data-bq-lineage-node]')]
    expect(rows).toHaveLength(2)
    // A leaf has no disclosure button, but it keeps the slot, so its title starts at its parent's title.
    for (const row of rows) expect(row.querySelector('.bq-lineage-disclosure')).not.toBeNull()
    expect(ui.getByText('Leaf').closest('li')?.querySelector('.bq-lineage-disclosure button')).toBeNull()
  })

  it('marks the row of the focused fragment', () => {
    const ui = mount({
      focusedQuote: 'parent fragment',
      nodes: [
        node({ id: 'parent-1', title: 'Parent', depth: 0, quote: 'parent fragment' }),
        node({ id: 'child-1', title: 'Child', depth: 1, quote: 'child fragment' }),
      ],
    })

    expect(ui.getByText('Parent').closest('li')?.hasAttribute('data-bq-lineage-focused')).toBe(true)
    expect(ui.getByText('Child').closest('li')?.hasAttribute('data-bq-lineage-focused')).toBe(false)
  })

  it('disables the current document root instead of offering a child jump', () => {
    const ui = mount({
      nodes: [
        node({ id: '/docs/guide.md', title: 'Guide', depth: 0, kind: 'document', current: true, hasChildren: true }),
      ],
    })

    const title = ui.getByRole('button', { name: 'Guide' }) as HTMLButtonElement
    expect(title.disabled).toBe(true)
    expect(title.title).toBe(interactionZh['lineage.currentDocument'])
  })

  it('collapses a branch and hides its descendants until it is expanded again', () => {
    const nodes = [
      node({ id: '/docs/guide.md', title: 'Guide', depth: 0, kind: 'document', hasChildren: true }),
      node({ id: 'child-1', title: 'Child', depth: 1, quote: 'child fragment', hasChildren: true }),
      node({ id: 'grandchild-1', title: 'Grandchild', depth: 2, quote: 'nested fragment' }),
    ]
    const ui = mount({ nodes })
    const disclosure = ui.getByRole('button', { name: `${interactionZh['lineage.expand']} Guide` })

    expect(disclosure.getAttribute('aria-expanded')).toBe('true')
    // A native button, so the keyboard reaches the disclosure with no key handling of its own.
    disclosure.focus()
    expect(document.activeElement).toBe(disclosure)
    fireEvent.click(disclosure)

    expect(disclosure.getAttribute('aria-expanded')).toBe('false')
    expect(ui.queryByText('Child')).toBeNull()
    expect(ui.queryByText('Grandchild')).toBeNull()

    fireEvent.click(disclosure)

    expect(ui.getByText('Child')).toBeDefined()
    expect(ui.getByText('Grandchild')).toBeDefined()
  })

  it('starts a branch collapsed when the model says so', () => {
    const nodes = [
      node({ id: 'parent-1', title: 'Parent', depth: 0, hasChildren: true, defaultCollapsed: true }),
      node({ id: 'child-1', title: 'Child', depth: 1 }),
    ]
    const ui = mount({ nodes })

    expect(ui.queryByText('Child')).toBeNull()
    expect(ui.queryByText('Parent')).toBeDefined()
  })

  it('keeps a stale row visible without a locate action', () => {
    const nodes = [
      node({ id: 'current-1', title: 'Current', depth: 0, current: true, hasChildren: true }),
      node({ id: 'child-stale', title: 'Stale child', depth: 1, quote: 'quoted before the edit', stale: true }),
    ]
    const ui = mount({ nodes })

    // The relation and the quote survive: only the position is unknown.
    expect(ui.getByText('Stale child')).toBeDefined()
    expect(ui.getByText('quoted before the edit')).toBeDefined()
    expect(ui.queryByRole('button', { name: interactionZh['lineage.locate'] })).toBeNull()
    const stale = ui.getByRole('button', { name: interactionZh['lineage.stale'] })
    expect((stale as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(stale)
    expect(ui.props.onLocate).not.toHaveBeenCalled()
  })

  it('keeps a tombstone row without opening it', () => {
    const nodes = [
      node({ id: 'current-1', title: 'Current', depth: 0, current: true, hasChildren: true }),
      node({
        id: 'child-deleted', title: 'Deleted child', depth: 1, quote: 'quoted before deletion',
        tombstone: true, openable: false,
      }),
    ]
    const ui = mount({ nodes })

    const deleted = ui.getByRole('button', { name: 'Deleted child' })
    expect((deleted as HTMLButtonElement).disabled).toBe(true)
    // The quote snapshot outlives the session, so the row still says what was quoted.
    expect(ui.getByText('quoted before deletion')).toBeDefined()
    expect(ui.getByText(interactionZh['lineage.tombstone'])).toBeDefined()

    fireEvent.click(deleted)

    expect(ui.props.onJump).not.toHaveBeenCalled()
  })

  it('opens a row from the row body itself and keeps the controls inside it separate', () => {
    const onJump = vi.fn()
    const nodes = [
      node({ id: '/docs/guide.md', title: 'Guide', depth: 0, kind: 'document', current: true, hasChildren: true }),
      node({ id: 'child-1', title: 'Child', depth: 1, quote: 'child fragment', locatable: true, discussable: true }),
    ]
    const ui = mount({ nodes, onJump })
    const row = ui.getByText('Child').closest('li')
    if (row === null) throw new Error('the child row did not render')

    // The row is the target a reader aims at; only a row the surface can enter carries the pointer.
    expect(row.hasAttribute('data-bq-lineage-openable')).toBe(true)
    expect(ui.getByText('Guide').closest('li')?.hasAttribute('data-bq-lineage-openable')).toBe(false)
    fireEvent.click(row)
    expect(onJump).toHaveBeenCalledWith(expect.objectContaining({ id: 'child-1' }))

    // The locate control and the discussion control are their own targets: using them never opens the
    // node the row names.
    onJump.mockClear()
    fireEvent.click(ui.getByRole('button', { name: interactionZh['lineage.locate'] }))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['lineage.discuss'] }))
    expect(onJump).not.toHaveBeenCalled()
    expect(ui.props.onLocate).toHaveBeenCalledWith(expect.objectContaining({ id: 'child-1' }))
    expect(ui.props.onDiscuss).toHaveBeenCalledWith(expect.objectContaining({ id: 'child-1' }))

    // The title stays a button, so the keyboard reaches the same gesture, and it fires once: the row's own
    // handler must not see the click a second time.
    fireEvent.click(ui.getByRole('button', { name: 'Child' }))
    expect(onJump).toHaveBeenCalledOnce()

    // The disclosure is its own target too; checking it last, because collapsing the branch hides this row.
    onJump.mockClear()
    fireEvent.click(ui.getByRole('button', { name: `${interactionZh['lineage.expand']} Guide` }))
    expect(onJump).not.toHaveBeenCalled()
  })

  it('keeps an unopenable row from opening when its body is clicked', () => {
    const nodes = [
      node({ id: 'current-1', title: 'Current', depth: 0, current: true, hasChildren: true }),
      node({
        id: 'child-deleted', title: 'Deleted child', depth: 1, quote: 'quoted before deletion',
        tombstone: true, openable: false,
      }),
    ]
    const ui = mount({ nodes })
    const row = ui.getByText('Deleted child').closest('li')
    if (row === null) throw new Error('the deleted row did not render')

    expect(row.hasAttribute('data-bq-lineage-openable')).toBe(false)
    fireEvent.click(row)

    expect(ui.props.onJump).not.toHaveBeenCalled()
  })

  it('reports an empty chain and a failed bridge read in place', () => {
    const empty = mount({ nodes: [], unavailable: 'orphan' })

    expect(empty.getByText(interactionZh['lineage.unavailable'])).toBeDefined()
    expect(empty.container.querySelector('[data-bq-lineage-unavailable]')?.getAttribute('data-bq-lineage-unavailable')).toBe('orphan')
    cleanup()

    const failed = mount({ nodes: [], failure: 'bridge is not JSON' })

    expect(failed.getByRole('alert').textContent).toBe(interactionZh['lineage.bridgeFailed'].replace('{reason}', 'bridge is not JSON'))
  })
})

describe('LineagePanel', () => {
  /**
   * Render the panel over one set of rows.
   * @param nodes - rows as the tree model derives them.
   * @returns the rendered panel.
   */
  function mountPanel(nodes: readonly LineageTreeNode[]) {
    return render(
      <LineagePanel
        nodes={nodes}
        backAvailable={false}
        onJump={vi.fn()}
        onBack={vi.fn()}
        t={translate}
      />,
    )
  }

  it('treats a translation as the top of its own tree instead of an unavailable parent', () => {
    // A translated variant hangs under the document root and has no lineage parent of its own: the header's
    // return-to-original control is the way back, so the panel offers no back control and says nothing
    // about a parent being unavailable.
    const ui = mountPanel([
      node({ id: '/docs/guide.md', title: 'Guide', depth: 0, kind: 'document', hasChildren: true }),
      node({ id: 'tr-x', title: '译文 · 中文', depth: 1, kind: 'translation', current: true }),
    ])

    expect(ui.queryByRole('button', { name: interactionZh['lineage.back'] })).toBeNull()
    expect(ui.queryByText(interactionZh['lineage.backUnavailable'])).toBeNull()
  })

  it('still says why a chainless session has no parent to go back to', () => {
    const ui = mountPanel([node({ id: 'session-1', title: 'Session', depth: 0, current: true })])

    expect(ui.getByText(interactionZh['lineage.backUnavailable'])).toBeDefined()
  })
})
