// @vitest-environment jsdom
/**
 * Symptom anchor (B8): what the user sees when they quote-fork a fragment of a document.
 *
 * Three legs, one per domain, and each one asserts the shipped path rather than a module's existence.
 * The two UI legs enter through the production browser entry (`src/client/index.ts`): a component that
 * only a hand-written registration reaches proves nothing about the user's path, so `apply` has to seat
 * the reading view and the mindmap for those legs to run at all.
 * - data leg: rendered-projection anchor → quote-fork → registry navigation → re-anchor stale →
 *   snapshot (owned by 01-data)
 * - interaction leg: reading-view selection → highlight → quote-fork → lineage panel jump
 *   (owned by 02-interaction)
 * - mindmap leg: forest rendering → analyse dispatch (owned by 03-visualization)
 *
 * No `it.todo` and no `skip`: an unimplemented leg must be a failing assertion, never a silent
 * placeholder. The entries load through `import()` inside each leg instead of at file scope, so a
 * missing entry fails its own leg and never hides which leg is red.
 */
import { createElement, type ComponentType, type ReactNode, useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { MessageId } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { parse as parseYaml } from 'yaml'
import type { LineageBridge } from '../../src/lineage/types.ts'
import { captureDocumentAnchor } from '../../src/lineage/anchor.ts'
import { parseLineageMetadata } from '../../src/lineage/metadata.ts'
import { LINEAGE_ANALYZE_COMMAND, LINEAGE_BRIDGE_FILE } from '../../src/lineage/transport.ts'
import { interactionZh } from '../../src/client/locales.interaction.ts'
import { zh as mindmapZh } from '../../src/client/mindmap/locales.ts'
import type { MindmapPanelInjected } from '../../src/client/mindmap/MindmapPanel.tsx'
import { MINDMAP_OVERLAY_ID, type MindmapOverlayProps } from '../../src/client/mindmap/MindmapOverlay.tsx'
import { createMindmapStore, type MindmapState } from '../../src/client/mindmap/mindmap-store.ts'
import type { MindmapSummonInjected } from '../../src/client/mindmap/MindmapSummon.tsx'
import { ReadingView, type ReadingViewInjected, type ReadingViewProps } from '../../src/client/reading/ReadingView.tsx'
import { FRAGMENT_HIGHLIGHT_NAME } from '../../src/client/styles.interaction.ts'
import { createStubRuntime, page, registeredReadingProps, type StubOptions, type StubRuntime } from '../interaction-fixture.client.ts'
import { createHostStub, firstUserText } from './host-stub.ts'

/**
 * Every primitive this plugin's browser modules import.
 *
 * The real `@deepseek-ai/dsh-client-ui-primitives` build reaches `clsx` and the markdown pipeline, so
 * these legs seat the atoms they render: a real `button` for the two gestures they click, and `null`
 * for the chrome they never render.
 */
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  const Stub = () => null
  const Toast = () => null
  const Button = ({ children, onClick, disabled, icon, 'aria-label': ariaLabel }: {
    children?: ReactNode
    onClick?: () => void
    disabled?: boolean
    icon?: ReactNode
    'aria-label'?: string
  }) => createElement('button', { type: 'button', onClick, disabled, 'aria-label': ariaLabel }, icon, children)
  // The modal double keeps the one fact these legs read: a summoned dialog is the `role="dialog"`
  // region, and it renders its content only while open.
  const Modal = ({ open, title, children }: {
    open: boolean
    title?: string
    children?: ReactNode
  }) => open ? createElement('div', { role: 'dialog', 'aria-label': title }, children) : null
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    Button,
    Modal,
    Toast,
    Checkbox: Stub,
    Input: Stub,
    Tag: Stub,
    Tooltip: Stub,
    IconBranchOutlineRegular: Stub,
    IconChevronLeftOutlineRegular: Stub,
    IconContextInjectionOutlineRegular: Stub,
    IconPaperclipOutlineRegular: Stub,
    IconRefreshOutlineRegular: Stub,
    IconSearchOutlineRegular: Stub,
    IconSkillOutlineRegular: Stub,
    fileSizeText: (bytes: number) => String(bytes),
  }
})

/** Frozen data-leg test name; the gate command matches it character for character. */
const DATA_LEG = 'quote-fork data path from document anchor to snapshot'

/** Frozen interaction-leg test name; it replaces the placeholder of the same domain, never adds one. */
const INTERACTION_LEG = 'quote-fork interaction path from reading view selection to lineage panel jump'

/** Frozen mindmap-leg test name. */
const MINDMAP_LEG = 'mindmap renders the lineage forest and opens the analysis session'

/** Markdown source and the projection the reading view renders from it (markup dropped). */
const SOURCE = '# Notes\n\nSome **bold** fact here.\n'
const RENDERED = 'Notes\n\nSome bold fact here.\n'
const EDITED_SOURCE = '# Notes\n\nNothing familiar remains.\n'
const EDITED_RENDERED = 'Notes\n\nNothing familiar remains.\n'

/** Fragment the reading view submits: its offsets are taken over the rendered projection. */
const PROJECTED = 'Alpha beta gamma'
const FRAGMENT = { start: 6, end: 10 }

/**
 * One document's tree as the Host writes it into the bridge: a document root and the child session
 * forked from the fragment `beta`, titled by the Host.
 */
const BRIDGE: LineageBridge = {
  version: 1,
  generatedAt: '2026-04-01T00:00:00.000Z',
  forest: [{
    root: { kind: 'document', path: '/notes.txt', contentHash: 'hash-1' },
    nodes: [{ id: '/notes.txt', kind: 'document' }, { id: 'child-1', kind: 'session', title: 'Child session' }],
    edges: [{
      from: '/notes.txt',
      to: 'child-1',
      quote: 'beta',
      anchor: { exact: 'beta', prefix: 'Alpha ', suffix: ' gamma', offsetHint: 6 },
    }],
  }],
}

/** No session summaries: a case that needs display titles supplies them itself. */
const NO_SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }

/** Stand-in for the browser's `Highlight` constructor: it only records the ranges it was handed. */
class FakeHighlight {
  constructor(...ranges: readonly Range[]) {
    this.ranges = ranges
  }
  readonly ranges: readonly Range[]
}

/** The browser's highlight registry, so a fragment selection's mark is observable. */
const highlights = new Map<string, unknown>()

/** The stub runtimes a case started, disposed after it. */
const runtimes: StubRuntime[] = []

beforeEach(() => {
  highlights.clear()
  Object.assign(globalThis, {
    Highlight: FakeHighlight,
    CSS: {
      highlights: {
        set: (name: string, highlight: unknown): unknown => highlights.set(name, highlight),
        delete: (name: string): boolean => highlights.delete(name),
      },
    },
  })
})

afterEach(() => {
  Object.assign(globalThis, { Highlight: undefined, CSS: undefined })
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  vi.restoreAllMocks()
  removeRangeLayout()
  cleanup()
})

/**
 * Give `Range` the two layout methods jsdom omits, so the production fragment measurement can run.
 * @param box - the box every measured range reports.
 */
function installRangeLayout(box: DOMRect): void {
  const proto = Range.prototype as unknown as Record<string, unknown>
  proto.getClientRects = () => []
  proto.getBoundingClientRect = () => box
}

/** Remove the layout methods {@link installRangeLayout} installed. */
function removeRangeLayout(): void {
  const proto = Range.prototype as unknown as Record<string, unknown>
  delete proto.getClientRects
  delete proto.getBoundingClientRect
}

/** One session borrowed for a dispatch, as the stub hands it to the operation the caller passed. */
interface BorrowedReference {
  readonly ready?: Promise<unknown>
  readonly binding: { readonly session: Record<string, unknown> }
}

/** The stub browser root's services the production entry reads. */
interface StubRoot {
  sidebarRight: Record<string, unknown>
  sessions: {
    using(
      target: string,
      options: { readonly source?: string },
      operation: (reference: BorrowedReference) => Promise<unknown>,
    ): Promise<unknown>
  }
}

/** One started browser root: the stub runtime, and the command lines its sessions were asked to run. */
interface BrowserRoot {
  readonly runtime: StubRuntime
  readonly commands: string[]
}

/**
 * Seat the browser root the production entry runs in.
 *
 * The interaction fixture supplies the slots the entry contributes to — `main`, the mindmap's
 * `shell.overlay` seat, and its `sidebar.footer.action` seat — along with the locale, the frame, and
 * the workspace-file Remote. The right Sidebar arrives here because it belongs to the surface the
 * quotes tab's inject face closes. The session borrow also answers the command dispatch the mindmap's
 * analyse action performs.
 * @param options - session identity and the workspace-file pages served per path.
 * @returns the started runtime and the command lines it dispatched.
 */
function browserRoot(options: StubOptions): BrowserRoot {
  const runtime = createStubRuntime(options)
  runtimes.push(runtime)
  const ctx = runtime.ctx as StubRoot
  ctx.sidebarRight = {
    openTab: () => undefined,
    openTabIn: (sessionId: string, kind: string) => { runtime.tabsOpened.push({ sessionId, kind }) },
    isExpanded: () => false,
    toggleExpanded: () => undefined,
  }

  const commands: string[] = []
  const borrow = ctx.sessions.using
  ctx.sessions.using = async (target, borrowOptions, operation) => await borrow(target, borrowOptions, async reference => await operation({
    ...reference,
    ready: Promise.resolve({}),
    binding: {
      session: {
        ...reference.binding.session,
        command: async (line: string) => {
          commands.push(line)
          return { ok: true as const, value: { matched: true } }
        },
      },
    },
  }))
  return { runtime, commands }
}

/** Fill `{name}` params from the mindmap dictionary, as the framework's `t` seat does. */
const mindmapTranslate = ((key: string, params?: Record<string, unknown>) => {
  let text = (mindmapZh as Readonly<Record<string, string>>)[key] ?? key
  for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, String(value))
  return text
}) as MindmapOverlayProps['t']

/**
 * The store handle the overlay entry was registered with; its `create()` is the single instance the
 * registration's loader writes.
 * @param runtime - the started browser root.
 * @returns the seated store handle.
 */
function mindmapStore(runtime: StubRuntime): ReturnType<typeof createMindmapStore> {
  const handle = runtime.registration('shell.overlay', MINDMAP_OVERLAY_ID)?.store as
    | ReturnType<typeof createMindmapStore>
    | undefined
  if (handle === undefined) throw new Error('the entry seated no mindmap store')
  return handle
}

/**
 * Summon the overlay the way the user does: the sidebar footer action's own click target.
 * @param runtime - the started browser root.
 */
function summonOverlay(runtime: StubRuntime): void {
  runtime.face<MindmapSummonInjected>('sidebar.footer.action', MINDMAP_OVERLAY_ID).summon()
}

/**
 * Props for rendering the overlay entry the browser root registered, over the store handle it seated.
 * @param runtime - the started browser root.
 * @returns the composed props of the mindmap overlay.
 */
function registeredMindmapProps(runtime: StubRuntime): MindmapOverlayProps {
  const instance = mindmapStore(runtime).create()
  const face = runtime.face<MindmapPanelInjected>('shell.overlay', MINDMAP_OVERLAY_ID)
  const props = {
    useStore: <S,>(selector: (state: MindmapState) => S): S => useSyncExternalStore(
      (notify: () => void) => instance.subscribe(notify),
      () => selector(instance.getSnapshot()),
    ),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(NO_SESSIONS),
    ...face,
    t: mindmapTranslate,
  }
  return props as MindmapOverlayProps
}

describe('fragment quote-fork lineage', () => {
  it(DATA_LEG, async () => {
    const hostEntry = await import('../../src/index.ts')
    const anchorModule = await import('../../src/lineage/anchor.ts')
    const metadataModule = await import('../../src/lineage/metadata.ts')

    const stub = createHostStub({ workspaces: ['/ws/alpha'] })
    hostEntry.apply(stub.ctx)
    const lineage = await hostEntry.lineageHost(stub.ctx)

    const start = RENDERED.indexOf('bold fact')
    const anchor = anchorModule.captureDocumentAnchor(RENDERED, start, start + 'bold fact'.length)
    expect(anchor.exact).toBe('bold fact')
    const source = {
      kind: 'document' as const,
      documentPath: '/docs/notes.md',
      contentHash: await anchorModule.contentHash(SOURCE),
    }
    const rootId = anchorModule.documentRootId(source.documentPath)

    const forked = await lineage.createQuoteFork({
      source,
      anchor,
      quote: 'bold fact',
      question: 'What makes this fact bold?',
    })

    const children = lineage.registry.childrenOf(rootId)
    expect(children.map(edge => String(edge.childSessionId))).toEqual([String(forked.childSessionId)])
    expect(children[0]?.parentNode).toEqual({ kind: 'document', id: rootId })

    const firstMessage = firstUserText(stub.session(String(forked.childSessionId)))
    const restored = metadataModule.parseLineageMetadata(firstMessage ?? '')
    expect(restored?.anchor).toEqual(anchor)
    expect(restored?.parentChain).toEqual([{ kind: 'document', id: rootId }])
    expect(restored?.quote).toBe('bold fact')

    const location = anchorModule.reanchorDocumentOnEdit({
      anchor,
      capturedSourceHash: source.contentHash,
      currentSourceHash: await anchorModule.contentHash(EDITED_SOURCE),
      renderedText: EDITED_RENDERED,
    })
    expect(location.kind).toBe('stale')

    await lineage.registry.recordFork({ ...children[0]!, stale: true })

    const snapshot = parseYaml(lineage.exportSnapshot()) as {
      version: number
      generatedAt: string
      forest: { root: { path: string }, nodes: { id: string }[], edges: { from: string; to: string; stale?: boolean }[] }[]
    }
    expect(snapshot.version).toBe(1)
    expect(snapshot.forest[0]?.root.path).toBe('/docs/notes.md')
    expect(snapshot.forest[0]?.edges[0]?.stale).toBe(true)
    expect(snapshot.forest[0]?.nodes.map(node => node.id)).toContain(String(rootId))

    const bridge = stub.files.get('/ws/alpha/.better-quotes/lineage.json')
    expect(bridge).toBeDefined()
    expect((JSON.parse(bridge ?? '{}') as { forest: unknown[] }).forest).toHaveLength(1)

    await stub.dispose()
    expect(stub.closedDomains).toEqual(['better_quotes_lineage'])
  })

  it('rejects quote-fork whose first message lacks lineage metadata', async () => {
    const hostEntry = await import('../../src/index.ts')
    const metadataModule = await import('../../src/lineage/metadata.ts')

    const stub = createHostStub({ workspaces: ['/ws/alpha'] })
    hostEntry.apply(stub.ctx)
    const lineage = await hostEntry.lineageHost(stub.ctx)

    const plain = stub.services.sessions.create(SessionId('session-plain'))
    plain.append('user/message', {
      id: MessageId('message-plain'),
      role: 'user',
      content: [{ type: 'text', text: 'just a plain question' }],
      source: { kind: 'user' },
    }, { surfaceOp: 'append' })

    expect(metadataModule.parseLineageMetadata('just a plain question')).toBeUndefined()
    expect(lineage.registry.forest()).toEqual([])
    await expect(lineage.createQuoteFork({ quote: 'orphan' } as never)).rejects.toThrow(/lineage metadata/u)
    expect(lineage.registry.forest()).toEqual([])

    await stub.dispose()
  })

  it(INTERACTION_LEG, async () => {
    const clientEntry = await import('../../src/client/index.ts')
    const { runtime } = browserRoot({
      byPath: {
        '/notes.txt': [page(PROJECTED)],
        [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(BRIDGE))],
      },
    })
    // The production entry is the only thing that seats the reading view.
    clientEntry.apply(runtime.ctx)
    runtime.face<ReadingViewInjected>('main').openDocument('/notes.txt')

    // The panel this leg renders is the one the entry seated, and its props are the seats it created.
    expect(runtime.registration('main')?.component).toBe(ReadingView)
    const props = registeredReadingProps(runtime, NO_SESSIONS) as ReadingViewProps
    const ui = render(createElement(ReadingView, props))
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(PROJECTED) })

    // jsdom has no layout. The reading body is measured by the production code, so the two boxes it
    // asks for are answered here: the scrollport, and the box of the quoted fragment inside it.
    const scrollport = { top: 0, left: 0, bottom: 400, right: 200, width: 200, height: 400, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
    const fragmentBox = { top: 10, left: 0, bottom: 30, right: 200, width: 200, height: 20, x: 0, y: 10, toJSON: () => ({}) } as DOMRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(scrollport)
    installRangeLayout(fragmentBox)

    // 1) A fragment selected in the rendered projection is measured, marked, and offered as a quote.
    const body = ui.container.querySelector('[data-bq-reading-body]')
    const text = body?.querySelector('.bq-reading-text')?.firstChild
    if (body === null || text === null || text === undefined) throw new Error('reading view rendered no document body')
    const range = document.createRange()
    range.setStart(text, FRAGMENT.start)
    range.setEnd(text, FRAGMENT.end)
    const selection = window.getSelection()
    if (selection === null) throw new Error('document has no selection')
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))

    await waitFor(() => { expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('beta') })
    expect(highlights.has(FRAGMENT_HIGHLIGHT_NAME)).toBe(true)

    // 2) Confirming creates an empty child session whose first message carries the lineage envelope,
    //    without leaving the document; the mark is dropped with the drafts the fork consumed.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))
    await waitFor(() => { expect(runtime.sessions.create).toHaveBeenCalledOnce() })
    const metadata = parseLineageMetadata(runtime.sessions.prompts[0]?.text ?? '')
    expect(metadata?.quote).toBe('beta')
    expect(metadata?.anchor).toEqual(captureDocumentAnchor(PROJECTED, FRAGMENT.start, FRAGMENT.end))
    expect(metadata?.source).toMatchObject({ kind: 'document', documentPath: '/notes.txt' })
    expect(metadata?.parentChain).toEqual([{ kind: 'document', id: '/notes.txt' }])
    expect(runtime.opened).toEqual([])
    expect(highlights.has(FRAGMENT_HIGHLIGHT_NAME)).toBe(false)

    // 3) The bridge the Host wrote lists that child beside the fragment, and the row enters it. The
    //    rows re-derive on a render; in production the session list notifies one, here the scroll does.
    fireEvent.scroll(body)
    await waitFor(() => { expect(ui.getByText('Child session')).toBeTruthy() })
    expect(ui.getByText('beta')).toBeTruthy()
    fireEvent.click(ui.getByText('Child session'))
    expect(runtime.opened).toEqual(['child-1'])
    await waitFor(() => {
      expect(runtime.tabsOpened).toEqual([{ sessionId: 'child-1', kind: 'better-quotes-lineage' }])
    })
  })

  it(MINDMAP_LEG, async () => {
    const clientEntry = await import('../../src/client/index.ts')
    const { runtime, commands } = browserRoot({
      byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(BRIDGE))] },
    })
    // The production entry is the only thing that seats the overlay, its summons, and the reader.
    clientEntry.apply(runtime.ctx)
    await waitFor(() => { expect(mindmapStore(runtime).create().getSnapshot().load.kind).toBe('ready') })

    // Both seats carry the overlay identity, and neither claims a center column of its own.
    const overlay = runtime.registration('shell.overlay', MINDMAP_OVERLAY_ID)
    expect(String(overlay?.id)).toBe(MINDMAP_OVERLAY_ID)
    expect(String(runtime.registration('sidebar.footer.action', MINDMAP_OVERLAY_ID)?.id)).toBe(MINDMAP_OVERLAY_ID)
    expect(runtime.registration('main', MINDMAP_OVERLAY_ID)).toBeUndefined()

    // The user's gesture: the sidebar footer action summons the dialog.
    act(() => { summonOverlay(runtime) })
    const instance = mindmapStore(runtime).create()
    expect(instance.getSnapshot().panelOpen).toBe(true)

    const Component = overlay?.component as ComponentType<MindmapOverlayProps>
    const ui = render(createElement(Component, registeredMindmapProps(runtime)))

    const dialog = ui.getByRole('dialog')
    await waitFor(() => {
      expect(dialog.querySelector('.bq-mindmap-document-name')?.textContent).toBe('notes.txt')
    })
    // The forest's child session is drawn inside the dialog, titled with what the bridge carried.
    expect(dialog.querySelector('[data-node="child-1"]')?.textContent).toContain('Child session')

    // Picking the child enters it, and the overlay leaves first so it never floats over the session.
    fireEvent.click(dialog.querySelector<HTMLElement>('[data-node="child-1"]')!)
    expect(instance.getSnapshot().panelOpen).toBe(false)
    expect(runtime.opened).toEqual(['child-1'])
    expect(ui.queryByRole('dialog')).toBeNull()

    // Summoned again, the analyse action dispatches the frozen command line for the drawn tree and
    // reports the outcome in place: the dispatch never dismisses the overlay.
    act(() => { summonOverlay(runtime) })
    const reopened = ui.getByRole('dialog')
    fireEvent.click(ui.getByRole('button', { name: mindmapZh['mindmap.analysis.open'] }))
    await waitFor(() => { expect(commands).toEqual([`/${LINEAGE_ANALYZE_COMMAND} /notes.txt`]) })
    expect(ui.getByRole('status').textContent).toBe(mindmapZh['mindmap.analysis.started'])
    expect(instance.getSnapshot().panelOpen).toBe(true)
    expect(reopened.isConnected).toBe(true)
  })
})
