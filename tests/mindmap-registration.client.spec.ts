// @vitest-environment jsdom
/**
 * The registered mindmap: the navigation overlay entry, the two summon contributions, and the inject
 * faces that connect the content to the session catalog, the lineage bridge, and the analyze command.
 *
 * Everything here drives `registerMindmap` itself through a stub context shaped like the browser
 * root — the footer action and the shortcut command write the store the overlay entry reads, the
 * overlay renders the component the registration seated, and the bridge legs run through the shared
 * reader and the workspace-file Remote. The primitives package is doubled (its shipped build needs
 * packages absent here) and the dialog double only gates on `open`; the chrome contract — accessible
 * name, Escape, mask — is asserted against the overlay's own spec.
 */
import { act, createElement, type ComponentType, type ReactNode, useSyncExternalStore } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { MINDMAP_METRICS } from '../src/client/mindmap/MindmapGraph.tsx'
import { MINDMAP_OVERLAY_ID, type MindmapOverlayProps } from '../src/client/mindmap/MindmapOverlay.tsx'
import type { MindmapPanelInjected } from '../src/client/mindmap/MindmapPanel.tsx'
import type { MindmapSummonInjected } from '../src/client/mindmap/MindmapSummon.tsx'
import { en, NS, zh } from '../src/client/mindmap/locales.ts'
import { createMindmapStore, type MindmapState } from '../src/client/mindmap/mindmap-store.ts'
import { registerMindmap } from '../src/client/mindmap/registration.ts'
import { layoutStrictTree } from '../src/client/mindmap/tidy-tree.ts'
import { LINEAGE_ANALYZE_COMMAND } from '../src/lineage/transport.ts'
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
  const Modal = ({ open, children }: { open: boolean; children?: ReactNode }) =>
    open ? createElement('div', { role: 'dialog' }, children) : null
  return {
    Button,
    Modal,
    IconBranchOutlineRegular: Icon,
    IconChevronLeftOutlineRegular: Icon,
    IconRefreshOutlineRegular: Icon,
  }
})

afterEach(cleanup)

// Several cases write the store outside a rendered tree (the summon commands), so the act
// environment is declared for the whole file instead of only inside `render`.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const STYLE_ID = 'dsh-better-quotes-mindmap-styles'
const ROOT_PATH = '/docs/notes.md'
const OTHER_ROOT_PATH = '/docs/other.md'
const ROOT = RootDocumentId(ROOT_PATH)
const CHILD = SessionId('child-1')

/** The center column a document shows while the overlay floats above it. */
const READING_PANEL = 'better-quotes-reading'

/** The command identity the registration contributes. */
const SUMMON_COMMAND = 'betterQuotes.mindmap'

/** One tree as the Host writes it into the bridge. */
interface TreeInput {
  readonly path: string
  readonly edges: readonly { readonly from: string; readonly to: string; readonly quote: string }[]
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
        nodes: [...ids].sort().map(id => ({ id, kind: id === tree.path ? 'document' as const : 'session' as const })),
        edges: tree.edges.map(edge => ({
          from: edge.from,
          to: edge.to,
          quote: edge.quote,
          anchor: { exact: edge.quote, prefix: '', suffix: '', offsetHint: 0 },
        })),
      }
    }),
  }
}

const ONE_TREE = bridgeDocument([{
  path: ROOT_PATH,
  edges: [
    { from: ROOT_PATH, to: 'child-1', quote: 'first quote' },
    { from: 'child-1', to: 'child-2', quote: 'second quote' },
  ],
}])

const TWO_TREES = bridgeDocument([
  { path: ROOT_PATH, edges: [{ from: ROOT_PATH, to: 'child-1', quote: 'first quote' }] },
  {
    path: OTHER_ROOT_PATH,
    edges: [
      { from: OTHER_ROOT_PATH, to: 'child-9', quote: 'other quote' },
      { from: 'child-9', to: 'child-10', quote: 'nested quote' },
    ],
  },
])

/** A minimal snapshot source, the shape every framework hook in this file reads. */
interface Observable<T> {
  getSnapshot(): T
  subscribe(fn: () => void): () => void
  set(next: T): void
}

function observable<T>(initial: T): Observable<T> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe: (fn) => {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    set: (next) => {
      value = next
      for (const listener of [...listeners]) listener()
    },
  }
}

const translate = ((key: string, params?: Record<string, unknown>) => {
  let text = (zh as Readonly<Record<string, string>>)[key] ?? key
  for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, String(value))
  return text
}) as MindmapOverlayProps['t']

function catalogOf(ids: readonly SessionId[]): SessionListState {
  return {
    ids: [...ids],
    byId: Object.fromEntries(ids.map((id, index) => [String(id), {
      id, displayTitle: `Session ${index + 1}`, running: false, blank: false, updatedAt: index + 1, retainedBy: {},
    }])),
    phase: 'ready',
    projectionsBySession: {},
  }
}

interface StubEntry {
  readonly options: Record<string, unknown>
  readonly component: unknown
}

/** The command definition the registration contributed, as the stub recorded it. */
interface RecordedCommand {
  readonly id: string
  readonly label: () => string
  readonly aliases: readonly string[]
  readonly defaults: Readonly<Record<string, unknown>>
  readonly regions: readonly string[]
  readonly modals: readonly string[]
  resolve(context: { readonly region: string; readonly modal: string | null; readonly target: Element | null }): {
    readonly status: 'handled' | 'blocked' | 'pass'
    run?: () => void
  }
}

/**
 * A browser root context shaped like the one the plugin runs in.
 *
 * The slot registry removes an entry when its disposer runs, the shortcut registry records the
 * contributed command and removes it on dispose (or throws the way the real one does on a conflict),
 * the frame records panel selections so a case can prove none were made, and the Remote records which
 * namespaces were touched.
 */
function createStub(options: {
  readonly bridge?: LineageBridge
  readonly readFailure?: { readonly code: string; readonly message: string }
  readonly noSession?: true
  readonly matched?: boolean
  readonly centerPanel?: string
  readonly shortcutConflict?: true
} = {}) {
  const entries: Record<string, StubEntry[]> = {}
  const register = (stubOptions: Record<string, unknown>, component: unknown): (() => void) => {
    const name = String(stubOptions.name)
    const entry: StubEntry = { options: stubOptions, component }
    entries[name] = [...(entries[name] ?? []), entry]
    return () => { entries[name] = (entries[name] ?? []).filter(candidate => candidate !== entry) }
  }
  /** Whether the store the overlay entry reads currently says the overlay is summoned. */
  const summoned = (): boolean => {
    const handle = entries['shell.overlay']?.[0]?.options.store as ReturnType<typeof createMindmapStore> | undefined
    return handle?.create().getSnapshot().panelOpen ?? false
  }
  let activePanelId: string | null = options.centerPanel ?? null
  const selectPanel = vi.fn((panelId: string | null) => { activePanelId = panelId })
  /** Every session the registration opened, with the overlay's state at that moment. */
  const opened: { readonly sessionId: string; readonly panelOpenAtCall: boolean }[] = []
  const openSession = vi.fn((sessionId: string) => { opened.push({ sessionId, panelOpenAtCall: summoned() }) })
  const command = vi.fn(async () => ({ ok: true as const, value: { matched: options.matched ?? true } }))
  const using = vi.fn(async (
    _target: SessionId,
    _retain: unknown,
    operation: (reference: unknown) => Promise<unknown>,
  ) => operation({ ready: Promise.resolve({}), binding: { session: { command } } }))
  let bridge = options.bridge ?? ONE_TREE
  const read = vi.fn(async (
    _sessionId: SessionId,
    _path: string,
    _range: { readonly offset?: number },
  ) => {
    if (options.readFailure !== undefined) return { ok: false as const, error: options.readFailure }
    const text = JSON.stringify(bridge, null, 2)
    return { ok: true as const, value: { absolutePath: `/ws/${_path}`, version: 'v1', offset: 1, text, lines: text.split('\n').length, eof: true } }
  })
  const touchedRemote = new Set<string>()
  const remote = new Proxy({ workspaceFiles: { read } }, {
    get: (target: Record<string, unknown>, property) => {
      touchedRemote.add(String(property))
      return target[String(property)]
    },
  })
  const catalog = observable(catalogOf(options.noSession === true ? [] : [SESSION]))
  const sessionKey = observable<{ readonly key: string | undefined }>({
    key: options.noSession === true ? undefined : String(SESSION),
  })
  const registerLocale = vi.fn(() => () => undefined)
  const commands: RecordedCommand[] = []
  const shortcuts = {
    register: (contributed: RecordedCommand) => {
      if (options.shortcutConflict === true) {
        throw new Error(`Conflicting shortcut defaults: ${contributed.id} and betterQuotes.readDocument (web:macos)`)
      }
      commands.push(contributed)
      return () => {
        const index = commands.indexOf(contributed)
        if (index >= 0) commands.splice(index, 1)
      }
    },
  }
  const ctx = {
    locale: { register: registerLocale, bind: () => translate },
    slots: {
      inject: (_name: string, contribute: () => () => void) => contribute(),
      register,
    },
    layout: { selectPanel },
    uiWorkspace: { openSession },
    sessions: { using, list: catalog },
    uiSession: { adapter: { current: sessionKey } },
    shortcuts,
    remote,
  }
  const registered = registerMindmap(ctx as never)
  const entry = (name: string): StubEntry => {
    const found = entries[name]?.[0]
    if (found === undefined) throw new Error(`no ${name} entry is registered`)
    return found
  }
  return {
    ctx,
    dispose: registered.dispose,
    summon: registered.summon,
    entries,
    catalog,
    read,
    command,
    using,
    openSession,
    opened,
    selectPanel,
    commands,
    touchedRemote,
    activePanelId: () => activePanelId,
    summoned,
    setBridge(next: LineageBridge) { bridge = next; return next },
    entry,
    /** The summon the sidebar footer action hands to its own button. */
    summonAction(): void {
      const inject = entry('sidebar.footer.action').options.inject as (() => MindmapSummonInjected) | undefined
      if (inject === undefined) throw new Error('the footer action seats no inject face')
      inject().summon()
    },
    face(): MindmapPanelInjected {
      return (entry('shell.overlay').options.inject as () => MindmapPanelInjected)()
    },
    store(): ReturnType<typeof createMindmapStore> {
      return entry('shell.overlay').options.store as ReturnType<typeof createMindmapStore>
    },
    addChild(id: SessionId): void {
      catalog.set(catalogOf([...catalog.getSnapshot().ids, id]))
    },
  }
}

const SESSION = SessionId('session-1')

/** The registered overlay entry, rendered with the shares its registration seated. */
function renderOverlay(stub: ReturnType<typeof createStub>) {
  const overlay = stub.entry('shell.overlay')
  const store = stub.store()
  const instance = store.create()
  const props = {
    useStore: <S,>(selector: (state: MindmapState) => S): S =>
      useSyncExternalStore(fn => instance.subscribe(fn), () => selector(instance.getSnapshot())),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(stub.catalog.getSnapshot()),
    ...stub.face(),
    t: translate,
  } as MindmapOverlayProps
  const Component = overlay.component as ComponentType<MindmapOverlayProps>
  return { ...render(createElement(Component, props)), instance }
}

/**
 * Run the registered summon command the way the shortcut adapter does.
 * @param stub - the started registration.
 * @returns the resolution the command returned.
 */
function runSummonCommand(stub: ReturnType<typeof createStub>) {
  const [command] = stub.commands
  if (command === undefined) throw new Error('no summon command is registered')
  const resolution = command.resolve({ region: 'page', modal: null, target: null })
  act(() => {
    if (resolution.status === 'handled') resolution.run?.()
  })
  return resolution
}

describe('registerMindmap', () => {
  it('registers the overlay entry and the summon contributions without a central panel', async () => {
    const stub = createStub()

    const overlay = stub.entry('shell.overlay')
    const action = stub.entry('sidebar.footer.action')

    // One identity for both seats: the overlay entry's list id is the action's list id.
    expect(overlay.options.id).toBe(MINDMAP_OVERLAY_ID)
    expect(action.options.id).toBe(MINDMAP_OVERLAY_ID)
    expect(String(overlay.options.id)).toBe(String(action.options.id))
    expect(overlay.options.locale).toBe(NS)
    expect(action.options.locale).toBe(NS)
    expect(String(MINDMAP_OVERLAY_ID)).not.toBe(READING_PANEL)
    expect(String(MINDMAP_OVERLAY_ID)).not.toBe('conversation')

    const [command] = stub.commands
    expect(command?.id).toBe(SUMMON_COMMAND)
    expect(command?.label()).toBe(zh['mindmap.summon.command'])
    expect(command?.regions).toEqual(['page'])
    // The open dialog admits its own command, so the same shortcut dismisses the overlay.
    expect(command?.modals).toEqual([MINDMAP_OVERLAY_ID])
    expect(Object.keys(command?.defaults ?? {}).sort()).toEqual([
      'desktop:linux', 'desktop:macos', 'desktop:windows', 'web:macos', 'web:windows',
    ])

    // No center column and no right column is claimed by this domain.
    expect(stub.entries.main).toBeUndefined()
    expect(stub.entries['sidebar.panellist']).toBeUndefined()
    expect(stub.entries.root).toBeUndefined()
    expect(stub.entries.rightbar).toBeUndefined()
    expect(stub.entries['sidebar.right.pane.tab']).toBeUndefined()
    expect(stub.ctx.locale.register).toHaveBeenCalledWith(NS, { zh, en })

    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('ready') })
    stub.dispose()
  })

  it('removes the overlay summon and shortcut contributions on disposal', async () => {
    const stub = createStub()
    await waitFor(() => { expect(stub.read).toHaveBeenCalled() })
    expect(document.getElementById(STYLE_ID)).not.toBeNull()
    expect(stub.commands).toHaveLength(1)

    stub.dispose()

    expect(stub.entries['shell.overlay']).toEqual([])
    expect(stub.entries['sidebar.footer.action']).toEqual([])
    expect(stub.commands).toEqual([])
    expect(document.getElementById(STYLE_ID)).toBeNull()
    const reads = stub.read.mock.calls.length
    stub.addChild(SessionId('child-late'))
    expect(stub.read.mock.calls.length).toBe(reads)
  })

  it('summons and dismisses the mindmap without selecting a central panel', async () => {
    const stub = createStub({ centerPanel: READING_PANEL })
    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('ready') })

    stub.summonAction()
    expect(stub.summoned()).toBe(true)
    const ui = renderOverlay(stub)
    expect(ui.getByRole('dialog')).toBeTruthy()

    // The content's own close action dismisses the overlay and nothing else.
    fireEvent.click(ui.getByLabelText(zh['mindmap.action.close']))

    expect(stub.summoned()).toBe(false)
    expect(ui.queryByRole('dialog')).toBeNull()
    expect(stub.selectPanel).not.toHaveBeenCalled()
    expect(stub.activePanelId()).toBe(READING_PANEL)
    stub.dispose()
  })

  it('renders the summoned overlay from the registered shell overlay entry', async () => {
    const stub = createStub()
    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('ready') })

    stub.summonAction()
    const ui = renderOverlay(stub)

    const layout = layoutStrictTree({
      nodes: ['/docs/notes.md', 'child-1', 'child-2'].map(id => ({ id })),
      links: [{ from: ROOT_PATH, to: 'child-1' }, { from: 'child-1', to: 'child-2' }],
      metrics: MINDMAP_METRICS,
    })
    expect(layout.nodes).toHaveLength(3)
    for (const position of layout.nodes) {
      const drawn = ui.container.querySelector<HTMLElement>(`[data-node="${position.id}"]`)
      expect(drawn).not.toBeNull()
      expect(drawn?.style.left).toBe(`${position.x}px`)
      expect(drawn?.style.top).toBe(`${position.y}px`)
    }
    stub.dispose()
  })

  it('summons the overlay through the registered shortcut command', async () => {
    const stub = createStub()
    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('ready') })

    const resolution = runSummonCommand(stub)

    expect(resolution.status).toBe('handled')
    expect(stub.summoned()).toBe(true)
    const ui = renderOverlay(stub)
    expect(ui.getByText('notes.md', { selector: '.bq-mindmap-document-name' })).toBeTruthy()
    stub.dispose()
  })

  it('opens the overlay for the requested document root', async () => {
    const stub = createStub({ bridge: TWO_TREES })
    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('ready') })

    stub.summon(RootDocumentId(OTHER_ROOT_PATH))

    const state = stub.store().create().getSnapshot()
    expect(state.panelOpen).toBe(true)
    expect(String(state.selected)).toBe(OTHER_ROOT_PATH)
    stub.dispose()
  })

  it('does not toggle the overlay closed when summoned from the relationship tree', async () => {
    const stub = createStub({ bridge: TWO_TREES })
    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('ready') })

    stub.summon(RootDocumentId(OTHER_ROOT_PATH))
    stub.summon(RootDocumentId(OTHER_ROOT_PATH))

    // The tree's 展开 opens; only the sidebar action and the shortcut toggle.
    expect(stub.store().create().getSnapshot().panelOpen).toBe(true)
    stub.dispose()
  })

  it('does not stack a second overlay when the summon command runs while the mindmap is open', async () => {
    const stub = createStub()
    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('ready') })

    runSummonCommand(stub)
    const ui = renderOverlay(stub)
    expect(ui.container.querySelectorAll('[role="dialog"]')).toHaveLength(1)

    // The same command is a toggle: the second run dismisses instead of opening another dialog.
    runSummonCommand(stub)

    expect(stub.summoned()).toBe(false)
    expect(ui.container.querySelectorAll('[role="dialog"]')).toHaveLength(0)
    stub.dispose()
  })

  it('propagates a shortcut registration conflict instead of silently dropping the summon command', () => {
    // The registry throws on overlapping defaults; swallowing it would ship a mindmap with no
    // keyboard path and no visible load failure.
    expect(() => createStub({ shortcutConflict: true })).toThrow(/Conflicting shortcut defaults/u)
  })

  it('summons the overlay over a document and enters the picked session', async () => {
    const stub = createStub({ centerPanel: READING_PANEL })
    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('ready') })

    stub.summonAction()
    // The document keeps the center column while the overlay floats above it.
    expect(stub.activePanelId()).toBe(READING_PANEL)
    const ui = renderOverlay(stub)

    fireEvent.click(ui.container.querySelector<HTMLElement>('[data-node="child-1"]')!)

    expect(stub.openSession).toHaveBeenCalledWith(CHILD)
    expect(stub.summoned()).toBe(false)
    expect(stub.selectPanel).not.toHaveBeenCalled()
    expect(stub.activePanelId()).toBe(READING_PANEL)
    stub.dispose()
  })

  it('enters a session through the registered panel inject face', () => {
    const stub = createStub()
    stub.summonAction()
    expect(stub.summoned()).toBe(true)

    stub.face().enterSession(String(CHILD))

    expect(stub.openSession).toHaveBeenCalledWith(CHILD)
    // The overlay leaves before the session arrives underneath, so it never floats over it.
    expect(stub.summoned()).toBe(false)
    expect(stub.opened).toEqual([{ sessionId: String(CHILD), panelOpenAtCall: false }])
    stub.dispose()
  })

  it('offers every root document from the lineage bridge in the panel header', async () => {
    const stub = createStub({ bridge: TWO_TREES })
    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('ready') })
    stub.summonAction()
    const ui = renderOverlay(stub)

    // One canvas with the selected document named in the header; other roots are a header choice.
    expect(ui.getByText('notes.md', { selector: '.bq-mindmap-document-name' })).toBeTruthy()
    const options = [...ui.container.querySelectorAll<HTMLOptionElement>('.bq-mindmap-selector option')]
      .map(option => option.textContent)
    expect(options).toEqual(['notes.md', 'other.md'])
    expect(ui.getByText(zh['mindmap.tree.nodes'].replace('{count}', '2'))).toBeTruthy()
    stub.dispose()
  })

  it('reports a failure when no session identity is available to read the bridge', async () => {
    const stub = createStub({ noSession: true })

    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('failed') })
    const load = stub.store().create().getSnapshot().load
    expect(load.kind === 'failed' ? load.failure.code : undefined).toBe('no-session')
    expect(stub.read).not.toHaveBeenCalled()
    stub.summonAction()
    expect(renderOverlay(stub).getByRole('alert').textContent).toBe(zh['mindmap.failure.noSession'])
    stub.dispose()
  })

  it('rereads the bridge when the session catalog changes', async () => {
    const stub = createStub()
    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('ready') })
    expect(stub.read).toHaveBeenCalledTimes(1)

    stub.setBridge(TWO_TREES)
    stub.addChild(SessionId('child-9'))

    await waitFor(() => { expect(stub.read).toHaveBeenCalledTimes(2) })
    stub.summonAction()
    const ui = renderOverlay(stub)
    await waitFor(() => {
      const options = [...ui.container.querySelectorAll<HTMLOptionElement>('.bq-mindmap-selector option')]
        .map(option => option.textContent)
      expect(options).toEqual(['notes.md', 'other.md'])
    })
    stub.dispose()
  })

  it('performs no registry write while browsing the mindmap', async () => {
    const stub = createStub()
    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('ready') })

    const face = stub.face()
    face.refresh()
    face.closePanel()
    face.enterSession(String(CHILD))
    await face.openAnalysis(ROOT)
    await waitFor(() => { expect(stub.read).toHaveBeenCalledTimes(2) })

    // Only the read namespace was ever reached: browsing states nothing back to the Host.
    expect([...stub.touchedRemote]).toEqual(['workspaceFiles'])
    stub.dispose()
  })

  it('seats one mindmap store handle shared by the panel registration', async () => {
    const stub = createStub()

    const store = stub.store()
    const instance = store.create()
    expect(store.create()).toBe(instance)

    await waitFor(() => { expect(instance.getSnapshot().load.kind).toBe('ready') })
    // The loader published into the very instance the registration seats.
    expect(store.create().getSnapshot().selected).toBe(ROOT)
    stub.dispose()
  })

  it('dispatches the frozen lineage-analyze command line through sessions.using', async () => {
    const stub = createStub()

    const outcome = await stub.face().openAnalysis(ROOT)

    expect(outcome).toEqual({ kind: 'dispatched' })
    expect(stub.using).toHaveBeenCalledWith(SESSION, { source: 'betterQuotes' }, expect.any(Function))
    expect(stub.command).toHaveBeenCalledOnce()
    expect(stub.command).toHaveBeenCalledWith(`/${LINEAGE_ANALYZE_COMMAND} ${ROOT_PATH}`)
    stub.dispose()
  })

  it('reports a failure when the analyze command does not match', async () => {
    const stub = createStub({ matched: false })

    const outcome = await stub.face().openAnalysis(ROOT)

    expect(outcome).toEqual({ kind: 'unmatched' })
    expect(stub.command).toHaveBeenCalledWith(`/${LINEAGE_ANALYZE_COMMAND} ${ROOT_PATH}`)
    stub.dispose()
  })

  it('reports a failure when no session identity is available to dispatch the analyze command', async () => {
    const stub = createStub({ noSession: true })

    const outcome = await stub.face().openAnalysis(ROOT)

    expect(outcome).toEqual({ kind: 'unavailable' })
    expect(stub.using).not.toHaveBeenCalled()
    stub.dispose()
  })

  it('reports a read failure without publishing an empty forest', async () => {
    const stub = createStub({ readFailure: { code: 'workspace-file/not-text', message: 'not a text file' } })
    await waitFor(() => { expect(stub.store().create().getSnapshot().load.kind).toBe('failed') })

    const load = stub.store().create().getSnapshot().load
    expect(load.kind === 'failed' ? load.failure.code : undefined).toBe('read-failed')
    stub.summonAction()
    expect(renderOverlay(stub).getByRole('alert').textContent).toBe(zh['mindmap.failure.load']
      .replace('{code}', 'read-failed')
      .replace('{message}', 'cannot read .better-quotes/lineage.json: not a text file'))
    stub.dispose()
  })
})
