/** Stub browser context and store props for driving the interaction registration without a shell. */
import { createElement, useSyncExternalStore } from 'react'
import { vi } from 'vitest'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import { SlotCore } from '@deepseek-ai/dsh-client-ui-slots'
import type { HostObservable, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { interactionZh, INTERACTION_NS } from '../src/client/locales.interaction.ts'
import { DISCUSSION_SLOT } from '../src/client/reading/DiscussionPane.tsx'
import type { ReadingViewInjected } from '../src/client/reading/ReadingView.tsx'
import type { LineageBridgeState, LineageBridgeView } from '../src/client/lineage-bridge.ts'
import type { DocumentRequest } from '../src/client/reading/request.ts'
import { createReadingStore, type ReadingState, type ReadingStoreHandle } from '../src/client/reading/reading-store.ts'

/** One slot contribution a builtin plugin registered before this plugin loads. */
export interface SlotContribution {
  readonly name: string
  readonly component: unknown
}

/**
 * Slot specifications this plugin registers into, as their owning packages declare them.
 *
 * One stand-in entry declares the whole table on `root`, where the client tree declares them, so the
 * fixture needs no assembled client; the specs are what decide whether a second registration conflicts.
 */
const PLUGIN_SLOT_SPECS = {
  main: { kind: 'keyed', scope: 'root' },
  'sidebar.panellist': { kind: 'list', scope: 'root' },
  'sidebar.right.tab.files.actions': { kind: 'list', scope: 'session' },
  'sidebar.right.pane.tab': { kind: 'keyed', scope: 'session' },
  'conversation.chat.turnTail': { kind: 'list', scope: 'session' },
  'conversation.input.overlay': { kind: 'list', scope: 'session' },
  'conversation.user.text.node': { kind: 'keyed', scope: 'session' },
  'conversation.session.header': { kind: 'single', scope: 'session' },
  'conversation.session.header.lineage': { kind: 'single', scope: 'session' },
  'conversation.session.header.actions': { kind: 'list', scope: 'session' },
} as const

/**
 * Build the real slot ledger behind the stub seat, with the builtin contributions already in it.
 * @param builtin - contributions a builtin plugin made before this plugin loads.
 * @returns the ledger the stub seat forwards to.
 */
function createSlotLedger(builtin: readonly SlotContribution[]): SlotCore {
  const core = new SlotCore()
  core.register({ name: 'root', children: PLUGIN_SLOT_SPECS } as never, () => null)
  for (const contribution of builtin) core.register({ name: contribution.name } as never, contribution.component as never)
  return core
}

/** One slot registration the stub registry recorded. */
export interface RecordedRegistration {
  readonly name: string
  readonly key: string | undefined
  readonly id: string | undefined
  readonly order: number | undefined
  readonly store: unknown
  readonly component: unknown
  readonly children: Readonly<Record<string, { readonly kind: string; readonly scope: string }>> | undefined
  readonly inject: (() => Record<string, unknown>) | undefined
  readonly dispose: () => void
  /** Resolved row title of a list contribution, as the parent shell would show it. */
  label(): string | undefined
}

/** Fill `{name}` params from the interaction dictionary; untyped, for stub call sites. */
function fill(key: string, params?: Readonly<Record<string, unknown>>): string {
  let text = (interactionZh as Readonly<Record<string, string>>)[key] ?? key
  for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, String(value))
  return text
}

/**
 * Copy bound to the interaction namespace, with `{name}` params filled in.
 *
 * Typed as the namespace's own `t` seat, so a component handed this function receives exactly the
 * translate the framework injects (namespace dictionary plus the shared common vocabulary).
 */
export const translate = fill as PropsLocale<typeof INTERACTION_NS>['t']

/** One recorded shortcut command. */
export interface RecordedCommand {
  readonly id: string
  /** Default bindings this command declared, by `runtime:platform` profile. */
  readonly defaults: Readonly<Record<string, { readonly code: string; readonly modifiers: readonly string[] }>>
  readonly resolve: () => { status: string; reason?: string; run?: () => void }
}

/** What one stub runtime lets a spec drive and inspect. */
export interface StubRuntime {
  readonly ctx: never
  readonly selections: (string | null)[]
  readonly opened: string[]
  /** Tabs one gesture opened through `sidebarRight`, in call order. */
  readonly tabsOpened: { sessionId: string; kind: string }[]
  readonly registrations: RecordedRegistration[]
  readonly commands: RecordedCommand[]
  readonly tabTypes: { id: string; kind: string; guide?: unknown }[]
  readonly rules: { id: string }[]
  readonly panels: string[]
  readonly localeRegistrations: string[]
  readonly pageReads: { path: string; offset: number }[]
  /** Byte windows the reading view's format probe and PDF load asked for. */
  readonly byteReads: { path: string; offset: number; length: number | undefined }[]
  /** Session identity each page read was addressed under, in read order. */
  readonly readSessions: { path: string; sessionId: string }[]
  readonly sessions: {
    create: ReturnType<typeof vi.fn>
    using: ReturnType<typeof vi.fn>
    prompts: { text: string }[]
    renames: { sessionId: string; title: string }[]
  }
  /** Child sessions this runtime's `sessions.retain` handed a reference for, with its release spy. */
  readonly retained: { sessionId: string; source: string; release: ReturnType<typeof vi.fn> }[]
  dispose(): void
  /**
   * Select one main panel the way a shell entry does: the sidebar's own panel row, a shortcut command.
   * @param id - main panel key the entry addresses.
   */
  selectPanel(id: string): void
  registration(name: string, key?: string): RecordedRegistration | undefined
  face<T>(name: string, key?: string): T
  /**
   * Components the real slot ledger holds for one key, in registration order.
   * @param name - slot key.
   * @returns the ledger's components; throws unless the seat is registry-backed.
   */
  slotComponents(name: string): readonly unknown[]
  setSession(id: string | undefined): void
  setPages(pages: readonly WorkspaceFileText[]): void
  notifyFileChange(path: string): void
  failNextRead(error: { code: string; message: string }): void
}

/** Options a spec sets before creating its runtime. */
export interface StubOptions {
  readonly sessionId?: string | undefined
  readonly pages?: readonly WorkspaceFileText[]
  /**
   * Pages served per requested path, in read order, for a spec that drives more than one reader: the
   * reading view pages a document while the lineage bridge pages its own file.
   */
  readonly byPath?: Readonly<Record<string, readonly WorkspaceFileText[]>>
  /**
   * Complete bytes served for a path's byte reads; a path absent here reads as an empty file, which the
   * format probe sees as "not a PDF".
   */
  readonly bytes?: Readonly<Record<string, Uint8Array>>
  /** Resolves a requested path to the Host absolute path a read reports; defaults to the spelling itself. */
  readonly resolveAbsolutePath?: (path: string) => string
  readonly prompt?: { ok: true } | { ok: false; error: { message: string } }
  readonly createError?: Error
  readonly workspaceReadError?: { code: string; message: string }
  /**
   * Contributions a builtin plugin already made before this plugin loads. Supplying any backs the slot
   * seat with the real ledger, so an occupied single slot rejects the second registration the way it does
   * during plugin load; the default seat records contributions without checking occupancy.
   */
  readonly builtin?: readonly SlotContribution[]
  /**
   * Session identities the list catalog holds, in Host order. The default is an empty catalog, which is
   * the "truly no sessions" state a reader in a fresh workspace sees; a registration that resolves an
   * identity without a selection reads whatever stands first here.
   */
  readonly catalog?: readonly string[]
}

/**
 * Bind one registrant-owned observable the way the renderer binds a `hooks` compartment member into a
 * `use<Name>` selector hook.
 * @param source - the observable the apply world publishes into.
 * @returns the selector hook the component receives as a prop.
 */
export function hookOfSource<T>(source: HostObservable<T>) {
  const subscribe = (notify: () => void): (() => void) => source.subscribe(notify)
  return <S,>(selector: (value: T) => S): S => useSyncExternalStore(subscribe, () => selector(source.getSnapshot()))
}

/**
 * One fixed lineage snapshot for a component whose read functions are stubbed separately.
 * @param view - parsed view to publish, if the component requires a loaded bridge.
 * @returns a selector hook over that fixed state.
 */
export function lineageHook(view?: LineageBridgeView) {
  const state: LineageBridgeState = { view, failure: undefined }
  return <S,>(selector: (value: LineageBridgeState) => S): S => selector(state)
}

/**
 * The content the registration has asked the reading panel to open.
 *
 * A request is consumed once by the panel and republished on every new open, so a spec reads it from the
 * observable the registration publishes into rather than from the inject snapshot.
 * @param runtime - the started registration.
 * @returns the pending request, or undefined when none is pending.
 */
export function pendingReadingRequest(runtime: StubRuntime): DocumentRequest | undefined {
  return runtime.face<ReadingViewInjected>('main').hooks.request.getSnapshot()
}

/** One workspace-file page as the Remote returns it. */
export function page(text: string, extra: Partial<WorkspaceFileText> = {}): WorkspaceFileText {
  return { absolutePath: '/doc.md', version: 'v1', offset: 1, text, lines: text.split('\n').length, eof: true, ...extra } as WorkspaceFileText
}

/**
 * Build the stub context the registration drives.
 * @param options - session identity, workspace-file pages, and prompt outcome.
 * @returns the runtime a spec drives and inspects.
 */
export function createStubRuntime(options: StubOptions): StubRuntime {
  const registrations: RecordedRegistration[] = []
  const commands: RecordedCommand[] = []
  const tabTypes: { id: string; kind: string; guide?: unknown }[] = []
  const rules: { id: string }[] = []
  const panels: string[] = []
  const selections: (string | null)[] = []
  const opened: string[] = []
  const tabsOpened: { sessionId: string; kind: string }[] = []
  const localeRegistrations: string[] = []
  const namespaces: string[] = []
  const pageReads: { path: string; offset: number }[] = []
  const byteReads: { path: string; offset: number; length: number | undefined }[] = []
  const readSessions: { path: string; sessionId: string }[] = []
  const disposers: (() => void)[] = []
  const prompts: { text: string }[] = []
  const renames: { sessionId: string; title: string }[] = []
  const fileWatchers = new Map<string, Set<() => void>>()
  let current = 'sessionId' in options ? options.sessionId : 'session-1'
  let pages: readonly WorkspaceFileText[] = options.pages ?? [page('# Title\n\nbody')]
  let readError = options.workspaceReadError

  // The session catalog, in Host order: a created session joins it the way the manager publishes its
  // placeholder, so a later resolution reads the identity back from the list rather than from a local copy.
  const catalog: string[] = [...(options.catalog ?? [])]
  const catalogListeners = new Set<() => void>()
  const currentListeners = new Set<() => void>()
  const currentSource = {
    getSnapshot: () => ({ key: current }),
    subscribe: (notify: () => void) => {
      currentListeners.add(notify)
      return () => { currentListeners.delete(notify) }
    },
  }
  let catalogState = catalogOf()
  function catalogOf(): SessionListState {
    return {
      ids: [...catalog] as SessionListState['ids'],
      byId: {},
      phase: 'ready',
      projectionsBySession: {},
    }
  }

  const create = vi.fn(async () => {
    if (options.createError !== undefined) throw options.createError
    catalog.push('child-1')
    catalogState = catalogOf()
    for (const listener of [...catalogListeners]) listener()
    return 'child-1'
  })
  const prompt = vi.fn(async (parts: readonly { type: string; text: string }[]) => {
    prompts.push({ text: parts.map(part => part.text).join('') })
    return options.prompt ?? { ok: true }
  })
  const using = vi.fn(async (
    target: string,
    _options: unknown,
    operation: (reference: {
      ready: Promise<unknown>
      binding: {
        session: {
          prompt: typeof prompt
          rename: (title: string) => Promise<{ ok: true; value: { title: string; seq: number } }>
        }
      }
    }) => Promise<unknown>,
  ) => operation({
    ready: Promise.resolve({}),
    binding: {
      session: {
        prompt,
        rename: async (title: string) => {
          renames.push({ sessionId: String(target), title })
          return { ok: true, value: { title, seq: 1 } }
        },
      },
    },
  }))

  const retained: { sessionId: string; source: string; release: ReturnType<typeof vi.fn> }[] = []
  const retain = vi.fn((target: string, options: { source: string }) => {
    const release = vi.fn()
    const reference = {
      sessionId: target,
      ready: Promise.resolve({}),
      release,
      binding: {},
      [Symbol.dispose]: release,
    }
    retained.push({ sessionId: String(target), source: options.source, release })
    return reference
  })

  const declared = new Set([
    'main',
    'sidebar.panellist',
    'sidebar.right.tab.files.actions',
    'sidebar.right.pane.tab',
    'conversation.user.text.node',
    'conversation.session.header.lineage',
    'conversation.session.header.actions',
    'conversation.chat.turnTail',
    'conversation.input.overlay',
    'shell.overlay',
    'sidebar.footer.action',
    DISCUSSION_SLOT,
  ])

  const register = (registration: RecordedRegistration): (() => void) => {
    registrations.push(registration)
    return () => {
      const index = registrations.indexOf(registration)
      if (index >= 0) registrations.splice(index, 1)
    }
  }

  // The renderer calls an entry's inject factory once and keeps that result for the entry's whole life, so
  // a face rebuilt after a gesture would show values production never refreshes. Caching per registration
  // keeps this fixture on the renderer's side of that line.
  const faces = new Map<RecordedRegistration, Record<string, unknown>>()

  const ledger = options.builtin === undefined ? undefined : createSlotLedger(options.builtin)

  const ctx = {
    effect: (callback: () => (() => void) | undefined) => {
      const dispose = callback()
      if (typeof dispose === 'function') disposers.push(dispose)
      return () => { dispose?.() }
    },    locale: {
      bind: (namespace: string) => {
        namespaces.push(namespace)
        return (key: string, params?: Record<string, unknown>) => fill(key, params)
      },
      register: (namespace: string) => {
        localeRegistrations.push(namespace)
        return () => undefined
      },
    },
    slots: {
      inject: (name: string, callback: () => (() => void) | Iterable<() => void>) => {
        if (!declared.has(name)) return () => undefined
        const dispose = callback()
        if (typeof dispose === 'function') disposers.push(dispose)
        return () => { if (typeof dispose === 'function') dispose() }
      },
      register: (recordedOptions: Record<string, unknown>, component: unknown) => {
        ledger?.register(recordedOptions as never, component as never)
        const label = recordedOptions.label as (() => string) | undefined
        const dispose = register({
          name: String(recordedOptions.name),
          key: recordedOptions.key as string | undefined,
          id: recordedOptions.id as string | undefined,
          order: recordedOptions.order as number | undefined,
          store: recordedOptions.store,
          component,
          children: recordedOptions.children as RecordedRegistration['children'],
          inject: recordedOptions.inject as (() => Record<string, unknown>) | undefined,
          label: () => label?.(),
          dispose: () => undefined,
        })
        if (String(recordedOptions.name) === 'main') panels.push(String(recordedOptions.key))
        return dispose
      },
    },
    layout: {
      selectPanel: (panel: string | null) => {
        if (panel !== null && !panels.includes(panel)) throw new Error(`unknown main panel ${panel}`)
        selections.push(panel)
      },
      panelInfo: { getSnapshot: () => ({ activePanelId: null }) },
    },
    uiSession: { adapter: { current: currentSource } },
    uiWorkspace: {
      openSession: (target: string) => {
        opened.push(target)
        current = target
        for (const notify of [...currentListeners]) notify()
      },
    },
    sidebarRight: {
      openTabIn: (sessionId: string, kind: string) => { tabsOpened.push({ sessionId, kind }) },
      openTab: (kind: string) => { tabsOpened.push({ sessionId: current ?? '', kind }) },
    },
    sessions: {
      create,
      using,
      retain,
      list: {
        subscribe: (notify: () => void) => {
          catalogListeners.add(notify)
          return () => { catalogListeners.delete(notify) }
        },
        getSnapshot: () => catalogState,
      },
    },
    remote: {
      workspaceFiles: {
        read: async (sessionId: string, path: string, range: { offset?: number }) => {
          const offset = range.offset ?? 1
          readSessions.push({ path, sessionId })
          pageReads.push({ path, offset })
          if (readError !== undefined) return { ok: false, error: readError }
          const perPath = options.byPath?.[path]
          const next = perPath === undefined
            ? pages.find(entry => entry.offset === offset) ?? pages[0]
            : perPath.find(entry => entry.offset === offset) ?? perPath[0]
          if (next === undefined) return { ok: false, error: { code: 'gateway/lookup-not-found', message: 'missing' } }
          // The Host reports the resolved absolute path; default to the requested spelling, and let a
          // case supply a resolver to exercise relative-path identity.
          return { ok: true, value: { ...next, absolutePath: options.resolveAbsolutePath?.(path) ?? path } }
        },
        changes: (_sessionId: string, path: string, signal: AbortSignal) => ({
          async *[Symbol.asyncIterator]() {
            const listeners = fileWatchers.get(path) ?? new Set<() => void>()
            fileWatchers.set(path, listeners)
            let queued = 0
            let wake: (() => void) | undefined
            const listener = (): void => { queued += 1; wake?.() }
            listeners.add(listener)
            try {
              yield { kind: 'ready' }
              while (!signal.aborted) {
                if (queued === 0) {
                  await new Promise<void>((resolve) => {
                    const done = (): void => {
                      signal.removeEventListener('abort', done)
                      resolve()
                    }
                    wake = done
                    signal.addEventListener('abort', done, { once: true })
                  })
                  wake = undefined
                }
                if (signal.aborted) return
                if (queued > 0) {
                  queued -= 1
                  yield { kind: 'change', change: { absolutePath: path, version: `v${queued + 2}` } }
                }
              }
            } finally {
              listeners.delete(listener)
            }
          },
        }),
        readBytes: async (
          _sessionId: string,
          path: string,
          window: { range?: { offset?: number; length?: number } },
        ) => {
          const offset = window.range?.offset ?? 0
          byteReads.push({ path, offset, length: window.range?.length })
          if (readError !== undefined) return { ok: false, error: readError }
          const whole = options.bytes?.[path] ?? new Uint8Array()
          const end = window.range?.length === undefined
            ? whole.length
            : Math.min(whole.length, offset + window.range.length)
          const data = whole.subarray(offset, end)
          return {
            ok: true,
            value: { absolutePath: path, version: 'v1', bytes: whole.length, offset, data, eof: offset + data.length >= whole.length },
          }
        },
      },
    },
    shortcuts: {
      register: (command: RecordedCommand) => {
        commands.push(command)
        return () => {
          const index = commands.indexOf(command)
          if (index >= 0) commands.splice(index, 1)
        }
      },
    },
    sidebarRightTabs: {
      register: (definition: { id: string; kind: string; guide?: unknown }) => {
        tabTypes.push(definition)
        return () => undefined
      },
    },
    uiConversation: {
      userText: {
        register: (rule: { id: string }) => {
          rules.push(rule)
          return () => undefined
        },
      },
    },
  }

  return {
    ctx: ctx as never,
    selections,
    opened,
    tabsOpened,
    registrations,
    commands,
    tabTypes,
    rules,
    panels,
    localeRegistrations,
    pageReads,
    byteReads,
    readSessions,
    sessions: { create, using, prompts, renames },
    retained,
    dispose: () => { for (const dispose of [...disposers].reverse()) dispose() },
    selectPanel: (id) => { ctx.layout.selectPanel(id) },
    // A registration is addressed by the identity it declared: a parent-owned slot keys it, an
    // ordered list (the overlay, the footer actions) numbers it with an id.
    registration: (name, key) => registrations.find(entry =>
      entry.name === name && (key === undefined || entry.key === key || entry.id === key)),
    face: <T,>(name: string, key?: string): T => {
      const entry = registrations.find(candidate =>
        candidate.name === name && (key === undefined || candidate.key === key || candidate.id === key))
      if (entry?.inject === undefined) throw new Error(`no inject face for ${name}`)
      const cached = faces.get(entry)
      if (cached !== undefined) return cached as T
      const face = entry.inject()
      faces.set(entry, face)
      return face as T
    },
    slotComponents: (name) => {
      if (ledger === undefined) throw new Error('the stub slot seat is not registry-backed')
      return ledger.entries(name).map(entry => entry.component)
    },
    setSession: (id) => {
      current = id as string
      for (const notify of [...currentListeners]) notify()
    },
    setPages: (next) => { pages = next },
    notifyFileChange: (path) => { for (const notify of fileWatchers.get(path) ?? []) notify() },
    failNextRead: (error) => { readError = error },
  }
}

/** Store props backed by a live store instance, so a component re-renders on each write. */
export function readingStoreProps(): {
  readonly instance: ReturnType<ReturnType<typeof createReadingStore>['create']>
  readonly useStore: never
  readonly actions: ReturnType<ReturnType<typeof createReadingStore>['create']>['actions']
} {
  const instance = createReadingStore().create()
  const useStore = (<S,>(select: (state: ReadingState) => S): S => useSyncExternalStore(
    (notify: () => void) => instance.subscribe(notify),
    () => select(instance.getSnapshot()),
  )) as never
  return { instance, useStore, actions: instance.actions }
}

/**
 * Props for rendering the reading panel the registration installed, over the store handle it created.
 *
 * A spec that drives the real panel through the registered surface renders this component instead of a
 * stand-in: the store handle is the one the registration seated, and every verb is its inject face. The
 * renderer's own seats are supplied here as the framework supplies them: the registrant's `hooks`
 * compartment becomes a `use<Name>` selector hook (bound to the same observable the apply world publishes
 * into, so a later request or discussion re-renders the panel), `SessionProvider` passes its children
 * through (the session-scope adapter is the renderer's, not this domain's), and `renderSlot` renders the
 * discussion placeholder a spec can look for.
 * @param runtime - the started registration.
 * @param sessions - session summaries the framework hook answers with.
 * @returns the composed props of the reading panel.
 */
export function registeredReadingProps(runtime: StubRuntime, sessions: SessionListState): Record<string, unknown> {
  const handle = runtime.registration('main')?.store as ReadingStoreHandle | undefined
  if (handle === undefined) throw new Error('the registration seated no reading store')
  const instance = handle.create()
  const { hooks, ...face } = runtime.face<ReadingViewInjected>('main')
  return {
    useStore: <S,>(selector: (state: ReadingState) => S): S => useSyncExternalStore(
      (notify: () => void) => instance.subscribe(notify),
      () => selector(instance.getSnapshot()),
    ),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(sessions),
    ...face,
    useLineage: hookOfSource(hooks.lineage),
    useDiscussion: hookOfSource(hooks.discussion),
    useRequest: hookOfSource(hooks.request),
    SessionProvider: ({ children }: { children?: unknown }) => children as never,
    renderSlot: () => createElement('span', { 'data-bq-discussion-embedded': '' }, 'embedded discussion'),
    t: translate,
  }
}
