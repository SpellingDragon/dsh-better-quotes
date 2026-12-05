// @vitest-environment jsdom
/**
 * The mindmap panel: the header chrome that drives the graph, the canvas the drawing fills, and the
 * session a node enters.
 *
 * The panel is driven through its derived props shares (a real store instance, a session stub, and
 * the inject face), so these cases assert what a user sees and does rather than render internals:
 * the graph is the surface, and a document with more than one tree is chosen from the header.
 */
import { useSyncExternalStore, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { bridgeView } from '../src/client/lineage-bridge.ts'
import { MindmapPanel, type MindmapPanelProps } from '../src/client/mindmap/MindmapPanel.tsx'
import { createMindmapStore, type MindmapLoadFailure, type MindmapState } from '../src/client/mindmap/mindmap-store.ts'
import { zh } from '../src/client/mindmap/locales.ts'
import { RootDocumentId, type LineageBridge } from '../src/lineage/types.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => {
  const Button = ({ children, onClick, disabled, icon, 'aria-label': ariaLabel }: {
    children?: ReactNode
    onClick?: () => void
    disabled?: boolean
    icon?: ReactNode
    'aria-label'?: string
  }) => <button type="button" onClick={onClick} disabled={disabled} aria-label={ariaLabel}>{icon}{children}</button>
  const Icon = () => null
  return {
    Button,
    IconBranchOutlineRegular: Icon,
    IconChevronLeftOutlineRegular: Icon,
    IconRefreshOutlineRegular: Icon,
  }
})

afterEach(cleanup)

const ROOT_PATH = '/docs/notes.md'
const OTHER_ROOT_PATH = '/docs/other.md'
const ROOT = RootDocumentId(ROOT_PATH)

const FIRST_CHILD = SessionId('child-1')
const DELETED_CHILD = SessionId('child-2')
const OTHER_CHILD = SessionId('child-9')

const SESSIONS: SessionListState = {
  ids: [FIRST_CHILD, DELETED_CHILD, OTHER_CHILD],
  byId: {
    [String(FIRST_CHILD)]: { id: FIRST_CHILD, displayTitle: 'First child', running: false, blank: false, updatedAt: 1, retainedBy: {} },
    [String(DELETED_CHILD)]: { id: DELETED_CHILD, displayTitle: 'Deleted child', running: false, blank: false, updatedAt: 2, retainedBy: {} },
    [String(OTHER_CHILD)]: { id: OTHER_CHILD, displayTitle: 'Other child', running: false, blank: false, updatedAt: 3, retainedBy: {} },
  },
  phase: 'ready',
  projectionsBySession: {},
}

/** One tree as the Host writes it into the bridge. */
interface TreeInput {
  readonly path: string
  readonly edges: readonly {
    readonly from: string
    readonly to: string
    readonly quote: string
    readonly stale?: boolean
  }[]
}

function bridgeDocument(trees: readonly TreeInput[]): LineageBridge {
  return {
    version: 1,
    generatedAt: '2026-03-04T05:06:07.000Z',
    forest: trees.map(tree => {
      const ids = new Set<string>([tree.path])
      for (const edge of tree.edges) {
        ids.add(edge.from)
        ids.add(edge.to)
      }
      return {
        root: { kind: 'document' as const, path: tree.path, contentHash: 'hash-1' },
        nodes: [...ids].sort().map(id => ({
          id,
          kind: id === tree.path ? 'document' as const : 'session' as const,
          ...(id === 'child-2' ? { tombstone: true } : {}),
        })),
        edges: tree.edges.map(edge => ({
          from: edge.from,
          to: edge.to,
          quote: edge.quote,
          anchor: { exact: edge.quote, prefix: '', suffix: '', offsetHint: 0 },
          ...(edge.stale === undefined ? {} : { stale: edge.stale }),
        })),
      }
    }),
  }
}

const ONE_TREE = bridgeDocument([
  {
    path: ROOT_PATH,
    edges: [
      { from: ROOT_PATH, to: 'child-1', quote: 'first quote' },
      { from: ROOT_PATH, to: 'child-2', quote: 'second quote', stale: true },
    ],
  },
])

const TWO_TREES = bridgeDocument([
  { path: ROOT_PATH, edges: [{ from: ROOT_PATH, to: 'child-1', quote: 'first quote' }] },
  { path: OTHER_ROOT_PATH, edges: [{ from: OTHER_ROOT_PATH, to: 'child-9', quote: 'other quote' }] },
])

const translate = ((key: string, params?: Record<string, unknown>) => {
  let text = (zh as Readonly<Record<string, string>>)[key] ?? key
  for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, String(value))
  return text
}) as MindmapPanelProps['t']

function count(value: number): string {
  return zh['mindmap.tree.nodes'].replace('{count}', String(value))
}

function mount(options: {
  readonly bridge?: LineageBridge
  readonly failure?: MindmapLoadFailure
  readonly selected?: RootDocumentId
} = {}) {
  const handle = createMindmapStore()
  const instance = handle.create()
  if (options.bridge !== undefined) instance.actions.commitForest(bridgeView(options.bridge))
  if (options.failure !== undefined) instance.actions.failLoad(options.failure)
  if (options.selected !== undefined) instance.actions.selectRoot(options.selected)

  const enterSession = vi.fn()
  const refresh = vi.fn()
  const closePanel = vi.fn()
  const openAnalysis = vi.fn(async () => ({ kind: 'dispatched' as const }))
  const props = {
    useStore: <S,>(selector: (state: MindmapState) => S): S =>
      useSyncExternalStore(fn => instance.subscribe(fn), () => selector(instance.getSnapshot())),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(SESSIONS),
    enterSession,
    refresh,
    closePanel,
    openAnalysis,
    t: translate,
  } as MindmapPanelProps

  const ui = render(<MindmapPanel {...props} />)
  return { ...ui, enterSession, refresh, closePanel, openAnalysis }
}

/** One drawn node, addressed by its own label. */
function node(ui: ReturnType<typeof mount>, title: string): HTMLElement {
  return ui.getByText(title, { selector: '.bq-mindmap-node-title' })
}

/** The header's scale readout. */
function scaleText(ui: ReturnType<typeof mount>): string | null | undefined {
  return ui.container.querySelector('.bq-mindmap-zoom-value')?.textContent
}

/** The drawing's own layout extent, as the scaled stage states it. */
function extent(ui: ReturnType<typeof mount>): { width: number; height: number } {
  const stage = ui.container.querySelector<HTMLElement>('.bq-mindmap-stage')
  if (stage === null) throw new Error('the panel drew no stage')
  return { width: Number.parseFloat(stage.style.width), height: Number.parseFloat(stage.style.height) }
}

describe('MindmapPanel', () => {
  it('renders a graph-first overlay with the document selector and zoom controls', () => {
    const ui = mount({ bridge: TWO_TREES })

    // The header names the tree being drawn and offers the choice between trees.
    expect(ui.getByText('notes.md', { selector: '.bq-mindmap-document-name' })).toBeTruthy()
    expect(ui.getByText(count(2))).toBeTruthy()
    const selector = ui.getByLabelText(zh['mindmap.selector.label'])
    expect(selector.tagName).toBe('SELECT')
    expect([...selector.querySelectorAll('option')].map(option => option.textContent)).toEqual(['notes.md', 'other.md'])

    // Zoom, fit, refresh, analysis, and close all sit in the one header row.
    expect(ui.getByLabelText(zh['mindmap.action.zoomOut'])).toBeTruthy()
    expect(ui.getByLabelText(zh['mindmap.action.zoomIn'])).toBeTruthy()
    expect(ui.getByLabelText(zh['mindmap.action.fit'])).toBeTruthy()
    expect(ui.getByLabelText(zh['mindmap.action.refresh'])).toBeTruthy()
    expect(ui.getByLabelText(zh['mindmap.action.close'])).toBeTruthy()
    expect(ui.getByRole('button', { name: zh['mindmap.analysis.open'] })).toBeTruthy()
    expect(scaleText(ui)).toBe('100%')

    // The canvas fills the panel below the header.
    expect(ui.container.querySelector('.bq-mindmap-viewport .bq-mindmap-canvas')).toBeTruthy()

    cleanup()

    // One tree means nothing to choose between, so the header carries no selector.
    const single = mount({ bridge: ONE_TREE })
    expect(single.queryByLabelText(zh['mindmap.selector.label'])).toBeNull()
  })

  it('does not render the old document-list split', () => {
    const ui = mount({ bridge: TWO_TREES })

    expect(ui.container.querySelector('.bq-mindmap-split')).toBeNull()
    expect(ui.container.querySelector('.bq-mindmap-trees')).toBeNull()
    expect(ui.container.querySelector('.bq-mindmap-tree-name')).toBeNull()
    expect(ui.container.querySelector('.bq-mindmap-canvas-pane')).toBeNull()

    // The header and the canvas are the panel's whole body: no list takes a share of the width.
    const panel = ui.container.querySelector('.bq-mindmap-panel')
    expect([...(panel?.children ?? [])].map(child => child.className)).toEqual([
      'bq-mindmap-header',
      'bq-mindmap-viewport',
    ])
  })

  it('switches the graph when another document is chosen and enters a session when a node is clicked', () => {
    const ui = mount({ bridge: TWO_TREES })

    expect(ui.container.querySelector('[data-tree]')?.getAttribute('data-tree')).toBe(String(ROOT))
    expect(node(ui, 'First child')).toBeTruthy()
    expect(ui.queryByText('Other child')).toBeNull()

    fireEvent.change(ui.getByLabelText(zh['mindmap.selector.label']), { target: { value: OTHER_ROOT_PATH } })

    expect(ui.container.querySelector('[data-tree]')?.getAttribute('data-tree')).toBe(OTHER_ROOT_PATH)
    expect(ui.getByText('other.md', { selector: '.bq-mindmap-document-name' })).toBeTruthy()
    expect(ui.queryByText('First child')).toBeNull()
    expect(node(ui, 'Other child')).toBeTruthy()

    fireEvent.click(node(ui, 'Other child'))

    expect(ui.enterSession).toHaveBeenCalledOnce()
    expect(ui.enterSession).toHaveBeenCalledWith('child-9')
  })

  it('zooms the drawing and steps back to the natural scale', () => {
    const ui = mount({ bridge: ONE_TREE })
    const canvas = (): HTMLElement => ui.container.querySelector<HTMLElement>('.bq-mindmap-canvas')!
    const natural = extent(ui)

    expect(canvas().style.transform).toBe('scale(1)')

    fireEvent.click(ui.getByLabelText(zh['mindmap.action.zoomIn']))

    expect(scaleText(ui)).toBe('125%')
    expect(canvas().style.transform).toBe('scale(1.25)')
    // The stage carries the scaled extent, so the whole drawing stays reachable by panning.
    const zoomed = extent(ui)
    expect(zoomed.width).toBeCloseTo(natural.width * 1.25, 5)
    expect(zoomed.height).toBeCloseTo(natural.height * 1.25, 5)

    fireEvent.click(ui.getByLabelText(zh['mindmap.action.zoomOut']))

    expect(scaleText(ui)).toBe('100%')
    expect(canvas().style.transform).toBe('scale(1)')
  })

  it('fits the drawing into the measured viewport and keeps nodes clickable at that scale', () => {
    const ui = mount({ bridge: ONE_TREE })
    const pane = ui.container.querySelector<HTMLElement>('.bq-mindmap-viewport')
    if (pane === null) throw new Error('the panel rendered no viewport')
    const natural = extent(ui)
    // jsdom lays nothing out, so the extent a fit would measure is stated here: half the drawing plus
    // the viewport's 20px padding on each side. A fit against the padding box would exceed 50%.
    pane.style.padding = '20px'
    Object.defineProperty(pane, 'clientWidth', { configurable: true, value: natural.width / 2 + 40 })
    Object.defineProperty(pane, 'clientHeight', { configurable: true, value: natural.height / 2 + 40 })
    pane.scrollTop = 40
    pane.scrollLeft = 12

    fireEvent.click(ui.getByLabelText(zh['mindmap.action.fit']))

    expect(scaleText(ui)).toBe('50%')
    expect(ui.container.querySelector<HTMLElement>('.bq-mindmap-canvas')?.style.transform).toBe('scale(0.5)')
    // Fitting returns the reader to the drawing's top-left corner.
    expect(pane.scrollTop).toBe(0)
    expect(pane.scrollLeft).toBe(0)

    // A scaled drawing keeps the click-to-enter semantics of its nodes.
    fireEvent.click(node(ui, 'First child'))
    expect(ui.enterSession).toHaveBeenCalledWith('child-1')
  })

  it('does not enter a session when a tombstone node is clicked', () => {
    const ui = mount({ bridge: ONE_TREE })

    const tombstone = node(ui, 'Deleted child').closest('button')
    expect(tombstone?.hasAttribute('disabled')).toBe(true)
    expect(tombstone?.hasAttribute('data-tombstone')).toBe(true)
    expect(ui.getByText(zh['mindmap.node.tombstone'])).toBeTruthy()
    // The quote the fork was made from survives the deleted session, so the card keeps its excerpt.
    expect(tombstone?.querySelector('.bq-mindmap-node-excerpt')?.textContent).toBe('second quote')

    fireEvent.click(node(ui, 'Deleted child'))

    expect(ui.enterSession).not.toHaveBeenCalled()

    // The same mount enters a live session, so the guard above is what stops the tombstone.
    fireEvent.click(node(ui, 'First child'))
    expect(ui.enterSession).toHaveBeenCalledWith('child-1')
  })

  it('does not enter a session when the document root node is clicked', () => {
    const ui = mount({ bridge: ONE_TREE })

    const root = node(ui, 'notes.md').closest('button')
    expect(root?.getAttribute('data-kind')).toBe('document')
    expect(root?.hasAttribute('disabled')).toBe(true)
    // A document is not a fork: it has no incoming quote, so its card carries no excerpt.
    expect(root?.querySelector('.bq-mindmap-node-excerpt')).toBeNull()

    fireEvent.click(node(ui, 'notes.md'))

    expect(ui.enterSession).not.toHaveBeenCalled()

    // A document is not a conversation; a session node beside it still opens.
    fireEvent.click(node(ui, 'First child'))
    expect(ui.enterSession).toHaveBeenCalledWith('child-1')
  })

  it('keeps every panel verb inside the panel', () => {
    const ui = mount({ bridge: ONE_TREE })
    const bodyChildren = document.body.children.length

    fireEvent.click(node(ui, 'First child'))
    fireEvent.click(ui.getByLabelText(zh['mindmap.action.refresh']))
    fireEvent.click(ui.getByLabelText(zh['mindmap.action.close']))

    // No panel verb opens an outside surface: the document gains no second surface, and the only
    // verbs that ran are the panel's own.
    expect(document.body.children).toHaveLength(bodyChildren)
    expect(ui.enterSession).toHaveBeenCalledOnce()
    expect(ui.refresh).toHaveBeenCalledOnce()
    expect(ui.closePanel).toHaveBeenCalledOnce()
    expect(ui.openAnalysis).not.toHaveBeenCalled()
  })

  it('shows a locale owned notice when the bridge read fails', () => {
    const ui = mount({ failure: { code: 'read-failed', message: 'gateway/offline' } })

    const alert = ui.getByRole('alert')
    expect(alert.textContent).toBe(zh['mindmap.failure.load']
      .replace('{code}', 'read-failed')
      .replace('{message}', 'gateway/offline'))
    expect(ui.queryByText(zh['mindmap.loading'])).toBeNull()
    expect(ui.container.querySelector('.bq-mindmap-viewport')).toBeNull()
  })

  it('shows the reading notice and the empty forest instead of a canvas', () => {
    const loading = mount()
    expect(loading.getByText(zh['mindmap.loading'])).toBeTruthy()
    expect(loading.container.querySelector('.bq-mindmap-viewport')).toBeNull()
    // The header stays: a refresh is what a reader waiting on the bridge needs.
    expect(loading.getByLabelText(zh['mindmap.action.refresh'])).toBeTruthy()

    cleanup()

    const empty = mount({ bridge: bridgeDocument([]) })
    expect(empty.getByText(zh['mindmap.empty'])).toBeTruthy()
    expect(empty.container.querySelector('.bq-mindmap-viewport')).toBeNull()
    expect(empty.queryByLabelText(zh['mindmap.selector.label'])).toBeNull()
  })

  it('labels the panel and nodes from the locale dictionary', () => {
    const ui = mount({ bridge: ONE_TREE })

    expect(ui.getByText(count(3))).toBeTruthy()
    expect(node(ui, 'First child')).toBeTruthy()
    // The card states the fragment its fork was made from.
    expect(node(ui, 'First child').closest('button')?.querySelector('.bq-mindmap-node-excerpt')?.textContent)
      .toBe('first quote')
    // The stale edge keeps the relationship and states that its position is unknown.
    expect(ui.getByText(zh['mindmap.edge.stale'])).toBeTruthy()
    expect(ui.container.querySelectorAll('.bq-mindmap-connector[data-stale]')).toHaveLength(1)
    // Coordinates reach the DOM for every node the layout placed.
    const nodes = [...ui.container.querySelectorAll<HTMLElement>('.bq-mindmap-node')]
    expect(nodes).toHaveLength(3)
    for (const drawn of nodes) {
      expect(drawn.style.left).toMatch(/^\d+(\.\d+)?px$/u)
      expect(drawn.style.top).toMatch(/^\d+(\.\d+)?px$/u)
    }
  })
})
