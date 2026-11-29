// @vitest-environment jsdom
/**
 * The mindmap navigation overlay: the summoned dialog, its accessible chrome, and the node pick that
 * leaves it.
 *
 * The overlay is driven through the shares its registration seats: a real store instance and the
 * inject face. The inject face stands in for the registration — the production order (dismiss first,
 * then navigate) is proven against the real `registerMindmap` in
 * `mindmap-registration.client.spec.ts`.
 *
 * The primitives package is doubled because its shipped build imports `simple-icons` and `shiki`,
 * neither installed here. The dialog double reproduces the two facts this file asserts: the
 * accessible name is the `title` prop, and Escape or a mask click closes through `onClose`. The
 * overlay passes `closePanel` as that `onClose` and builds no listener of its own, so one Escape
 * closes exactly once.
 */
import { createElement, useEffect, type ReactNode } from 'react'
import { useSyncExternalStore } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { bridgeView } from '../src/client/lineage-bridge.ts'
import { MINDMAP_OVERLAY_ID, MindmapOverlay, type MindmapOverlayProps } from '../src/client/mindmap/MindmapOverlay.tsx'
import { MindmapSummon, type MindmapSummonProps } from '../src/client/mindmap/MindmapSummon.tsx'
import { en, zh } from '../src/client/mindmap/locales.ts'
import { createMindmapStore, type MindmapState } from '../src/client/mindmap/mindmap-store.ts'
import { RootDocumentId, type LineageBridge } from '../src/lineage/types.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => {
  const Button = ({ children, onClick, disabled, icon, 'aria-label': ariaLabel }: {
    children?: ReactNode
    onClick?: () => void
    disabled?: boolean
    icon?: ReactNode
    'aria-label'?: string
  }) => createElement('button', { type: 'button', onClick, disabled, 'aria-label': ariaLabel }, icon, children)
  const Icon = () => null
  /** Double of the modal primitive's published contract: open gate, name, Escape, mask. */
  const Modal = ({ open, onClose, title, shortcutModal, children }: {
    open: boolean
    onClose: () => void
    title: string
    shortcutModal?: string
    children?: ReactNode
  }) => {
    useEffect(() => {
      if (!open) return
      const onKeydown = (event: KeyboardEvent): void => {
        if (event.key === 'Escape' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
          event.preventDefault()
          if (!event.repeat) onClose()
        }
      }
      document.addEventListener('keydown', onKeydown)
      return () => { document.removeEventListener('keydown', onKeydown) }
    }, [open, onClose])
    if (!open) return null
    return createElement('div', {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': title,
      'data-shortcut-modal': shortcutModal,
    }, children)
  }
  return {
    Button,
    Modal,
    IconBranchOutlineRegular: Icon,
    IconChevronLeftOutlineRegular: Icon,
    IconRefreshOutlineRegular: Icon,
  }
})

afterEach(cleanup)

const ROOT_PATH = '/docs/notes.md'
const ROOT = RootDocumentId(ROOT_PATH)
const FIRST_CHILD = SessionId('child-1')
const DELETED_CHILD = SessionId('child-2')

const SESSIONS: SessionListState = {
  ids: [FIRST_CHILD, DELETED_CHILD],
  byId: {
    [String(FIRST_CHILD)]: { id: FIRST_CHILD, displayTitle: 'First child', running: false, blank: false, updatedAt: 1, retainedBy: {} },
    [String(DELETED_CHILD)]: { id: DELETED_CHILD, displayTitle: 'Deleted child', running: false, blank: false, updatedAt: 2, retainedBy: {} },
  },
  phase: 'ready',
  projectionsBySession: {},
}

/** One document's tree as the Host writes it into the bridge: a live child and a tombstoned one. */
const BRIDGE: LineageBridge = {
  version: 1,
  generatedAt: '2026-03-04T05:06:07.000Z',
  forest: [{
    root: { kind: 'document', path: ROOT_PATH, contentHash: 'hash-1' },
    nodes: [
      { id: ROOT_PATH, kind: 'document' },
      { id: 'child-1', kind: 'session', title: 'First child' },
      { id: 'child-2', kind: 'session', tombstone: true },
    ],
    edges: [
      { from: ROOT_PATH, to: 'child-1', quote: 'first quote', anchor: { exact: 'first quote', prefix: '', suffix: '', offsetHint: 0 } },
      { from: ROOT_PATH, to: 'child-2', quote: 'second quote', anchor: { exact: 'second quote', prefix: '', suffix: '', offsetHint: 0 } },
    ],
  }],
}

/** Fill `{name}` params from a dictionary, as the framework's `t` seat does. */
function translator(dictionary: Readonly<Record<string, string>>) {
  return ((key: string, params?: Record<string, unknown>) => {
    let text = dictionary[key] ?? key
    for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, String(value))
    return text
  }) as MindmapOverlayProps['t']
}

const translateZh = translator(zh)
const translateEn = translator(en)

/**
 * Mount the registered overlay entry over one real store instance.
 * @param options - whether the overlay starts summoned, which dictionary it renders with, and the
 * session the overlay was opened on.
 * @returns the render result, the store instance, and the dispatched gestures.
 */
function mount(options: {
  readonly summoned?: boolean
  readonly t?: MindmapOverlayProps['t']
  readonly currentSessionId?: SessionId
} = {}) {
  const instance = createMindmapStore().create()
  instance.actions.commitForest(bridgeView(BRIDGE))
  if (options.summoned === true) instance.actions.openPanel()

  const entered: string[] = []
  const closePanel = vi.fn(() => { instance.actions.closePanel() })
  const props = {
    useStore: <S,>(selector: (state: MindmapState) => S): S =>
      useSyncExternalStore(fn => instance.subscribe(fn), () => selector(instance.getSnapshot())),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(SESSIONS),
    refresh: vi.fn(),
    closePanel,
    enterSession: (sessionId: string) => {
      instance.actions.closePanel()
      entered.push(sessionId)
    },
    openAnalysis: vi.fn(async () => ({ kind: 'dispatched' as const })),
    readCurrentSession: () => undefined,
    ...(options.currentSessionId === undefined ? {} : { currentSessionId: options.currentSessionId }),
    t: options.t ?? translateZh,
  } as MindmapOverlayProps

  const ui = render(<MindmapOverlay {...props} />)
  return { ...ui, instance, entered, closePanel, props }
}

/** One drawn node, addressed by its own label. */
function node(ui: ReturnType<typeof mount>, title: string): HTMLElement {
  return ui.getByText(title, { selector: '.bq-mindmap-node-title' })
}

describe('MindmapOverlay', () => {
  it('renders the mindmap content in the overlay only while it is summoned', () => {
    const ui = mount()

    // Registered but not summoned: the entry draws no canvas.
    expect(ui.queryByRole('dialog')).toBeNull()
    expect(ui.container.querySelector('.bq-mindmap-viewport')).toBeNull()
    expect(ui.container.querySelectorAll('.bq-mindmap-node')).toHaveLength(0)

    act(() => { ui.instance.actions.openPanel() })

    expect(ui.getByRole('dialog')).toBeTruthy()
    expect(ui.container.querySelector('.bq-mindmap-viewport')?.querySelector('.bq-mindmap-canvas')).toBeTruthy()
    expect(ui.container.querySelectorAll('.bq-mindmap-node')).toHaveLength(3)

    act(() => { ui.instance.actions.closePanel() })

    expect(ui.queryByRole('dialog')).toBeNull()
    expect(ui.container.querySelectorAll('.bq-mindmap-node')).toHaveLength(0)
  })

  it('offers zoom and fit controls in the graph header', () => {
    const ui = mount({ summoned: true })

    expect(ui.getByLabelText(zh['mindmap.action.zoomIn'])).toBeTruthy()
    expect(ui.getByLabelText(zh['mindmap.action.zoomOut'])).toBeTruthy()
    expect(ui.getByLabelText(zh['mindmap.action.fit'])).toBeTruthy()
  })

  it('gives the dialog an accessible name and closes it with Escape', () => {
    const ui = mount({ summoned: true })

    const dialog = ui.getByRole('dialog', { name: zh['mindmap.title'] })
    // The command scope the dialog declares is the identity the summon command is allowed under.
    expect(dialog.getAttribute('data-shortcut-modal')).toBe(MINDMAP_OVERLAY_ID)

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(ui.closePanel).toHaveBeenCalledOnce()
  })

  it('closes the overlay and enters the session when a session node is picked', () => {
    const ui = mount({ summoned: true })
    expect(ui.instance.getSnapshot().panelOpen).toBe(true)

    fireEvent.click(node(ui, 'First child'))

    expect(ui.entered).toEqual([String(FIRST_CHILD)])
    expect(ui.instance.getSnapshot().panelOpen).toBe(false)
    expect(ui.queryByRole('dialog')).toBeNull()
  })

  it('keeps a tombstone node non-navigable', () => {
    const ui = mount({ summoned: true })

    const tombstone = node(ui, 'Deleted child').closest('button')
    expect(tombstone?.hasAttribute('disabled')).toBe(true)

    fireEvent.click(node(ui, 'Deleted child'))

    expect(ui.entered).toEqual([])
    expect(ui.instance.getSnapshot().panelOpen).toBe(true)
    expect(ui.getByRole('dialog')).toBeTruthy()
  })

  it('marks the currently open session in the graph', () => {
    const ui = mount({ summoned: true, currentSessionId: FIRST_CHILD })

    const current = ui.container.querySelector('[data-current]')
    expect(current?.getAttribute('data-node')).toBe(String(FIRST_CHILD))
    expect(current?.getAttribute('aria-current')).toBe('true')
    expect(ui.getByText(zh['mindmap.node.current'])).toBeTruthy()
    // Exactly one node is current, and the live child beside it is untouched.
    expect(ui.container.querySelectorAll('[data-current]')).toHaveLength(1)
    expect(node(ui, 'First child').closest('button')?.hasAttribute('aria-current')).toBe(true)

    cleanup()

    // With no session handed to the seat, no node claims to be the current one.
    const plain = mount({ summoned: true })
    expect(plain.container.querySelector('[data-current]')).toBeNull()
    expect(plain.queryByText(zh['mindmap.node.current'])).toBeNull()
  })

  it('keeps the overlay open after the analyze command is dispatched', async () => {
    const ui = mount({ summoned: true })

    fireEvent.click(ui.getByRole('button', { name: zh['mindmap.analysis.open'] }))

    await ui.findByRole('status')
    expect(ui.getByRole('status').textContent).toBe(zh['mindmap.analysis.started'])
    // The dispatch reports its outcome in place; it never navigates or dismisses the overlay.
    expect(ui.entered).toEqual([])
    expect(ui.instance.getSnapshot().panelOpen).toBe(true)
    expect(ui.getByRole('dialog')).toBeTruthy()
  })

  it('labels the overlay chrome and the summon action from the locale dictionary', () => {
    // One key set for both dictionaries: a copy added to one language cannot go missing in the other.
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())

    const chinese = mount({ summoned: true })
    expect(chinese.getByRole('dialog', { name: zh['mindmap.title'] })).toBeTruthy()
    expect(chinese.getByLabelText(zh['mindmap.action.close'])).toBeTruthy()
    cleanup()

    const english = mount({ summoned: true, t: translateEn })
    expect(english.getByRole('dialog', { name: en['mindmap.title'] })).toBeTruthy()
    expect(english.getByLabelText(en['mindmap.action.close'])).toBeTruthy()
    cleanup()

    const wide = render(<MindmapSummon {...summonProps({ wide: true, t: translateEn })} />)
    expect(wide.getByText(en['mindmap.summon'])).toBeTruthy()
    cleanup()

    const collapsed = render(<MindmapSummon {...summonProps({ wide: false, t: translateEn })} />)
    expect(collapsed.getByLabelText(en['mindmap.summon'])).toBeTruthy()
  })
})

/**
 * Props for the summon action, as the sidebar's footer list seats it.
 * @param options - the column width, the dictionary, and the summon action.
 * @returns composed props of the summon action.
 */
function summonProps(options: {
  readonly wide: boolean
  readonly t: MindmapSummonProps['t']
  readonly summon?: () => void
}): MindmapSummonProps {
  return {
    wide: options.wide,
    summon: options.summon ?? (() => undefined),
    t: options.t,
  } as MindmapSummonProps
}
