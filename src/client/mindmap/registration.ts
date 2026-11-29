/**
 * Mindmap domain assembly: the navigation overlay entry, the two summon contributions, and the
 * inject faces that connect the mindmap to the session catalog, the lineage bridge, and the analyze
 * command.
 *
 * The mindmap is a navigation layer, not a center panel: the document or conversation under it keeps
 * the center column, the overlay only floats above, and nothing here calls the frame's panel
 * selection. The overlay entry and the sidebar footer action share one identity, and both summons —
 * the action and the shortcut command — write the same store actions, so there is one open state.
 * The overlay is root-scoped, so it carries no session binding: the session that reads the bridge and
 * runs the command is resolved here, from the current selection, falling back to the first
 * catalogued session of the workspace. The bridge is a derivative read through the shared reader: an
 * absent bridge (not-found) reads as an empty forest, while other failed reads are reported, never
 * answered with an empty forest.
 * @module src/client/mindmap/registration
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceFileRange } from '@deepseek-ai/dsh-api-workspace-files/types'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { SessionId as sessionIdOf, type SessionId } from '@deepseek-ai/dsh-session/types'
import type { RootDocumentId } from '../../lineage/types.ts'
import {
  createLineageBridgeSource,
  type LineageBridgeChangeSource,
  type LineageBridgeRead,
  type LineageBridgeReadResult,
  type LineageBridgeSource,
  type LineageBridgeState,
} from '../lineage-bridge.ts'
import { MINDMAP_OVERLAY_ID, MindmapOverlay } from './MindmapOverlay.tsx'
import type { MindmapPanelInjected } from './MindmapPanel.tsx'
import { MindmapSummon, type MindmapSummonInjected } from './MindmapSummon.tsx'
import { en, NS, zh } from './locales.ts'
import { createMindmapStore, type MindmapStoreHandle } from './mindmap-store.ts'
import { createOpenAnalysis } from './open-analysis.ts'
import { installMindmapStyles } from './styles.ts'

/** Command identity of the summon toggle, owned by this domain. */
const MINDMAP_COMMAND = brandString<ShortcutCommandId>('betterQuotes.mindmap')

/**
 * Default binding of the summon command, per shipped profile.
 *
 * `Mod+Shift+M` (M = mindmap) avoids the `Mod+Shift+O` the document picker already holds. Web Linux is
 * deliberately absent: the shortcut registry admits only `primary+Slash`, `primary+shift+Comma` and
 * `primary+shift+Period` there, so declaring this binding for that profile would throw at load. The
 * remaining five profiles are named explicitly, and a collision in any of them fails registration
 * loudly instead of silently leaving the mindmap without a keyboard path.
 */
const MINDMAP_DEFAULTS = {
  'desktop:macos': { code: 'KeyM', modifiers: ['primary', 'shift'] },
  'desktop:windows': { code: 'KeyM', modifiers: ['primary', 'shift'] },
  'desktop:linux': { code: 'KeyM', modifiers: ['primary', 'shift'] },
  'web:macos': { code: 'KeyM', modifiers: ['primary', 'shift'] },
  'web:windows': { code: 'KeyM', modifiers: ['primary', 'shift'] },
} as const

/**
 * Failure code this domain publishes when the mindmap has no session to read the bridge under. It is
 * neither a transport code nor a reader code, so the content can state it in its own words.
 */
const NO_SESSION_CODE = 'no-session'

/** Diagnostic carried with {@link NO_SESSION_CODE}; the content shows its own localized sentence. */
const NO_SESSION_MESSAGE = 'no session identity is available to read the lineage bridge'

/**
 * The Client Remote slice this domain calls.
 *
 * The generated Remote namespace map is empty in this plugin's build (no codegen runs here), so the
 * one method the mindmap calls is declared here, in the shape the page reader consumes.
 */
interface WorkspaceFilesReadFace {
  readonly workspaceFiles: {
    read(
      sessionId: SessionId,
      path: string,
      range: WorkspaceFileRange,
      signal?: AbortSignal,
    ): Promise<LineageBridgeReadResult>
  }
}

/** The bridge invalidations the domain raises, as the shared reader's change source. */
interface InvalidationRelay extends LineageBridgeChangeSource {
  /** Ask every subscriber for a fresh read. */
  notify(): void
  /** Forget every subscriber without notifying it. */
  clear(): void
}

/**
 * Register the mindmap overlay, its two summons, and their inject faces.
 *
 * The caller owns the returned disposer through `ctx.effect`, which unregisters every contribution,
 * the copy, the shortcut command, and the stylesheet, unsubscribes the session catalog, and stops the
 * bridge reader — the plugin can be reloaded without leaving a stale overlay, a live command, or a
 * live read behind.
 * @param ctx - browser root context carrying the slot registry, the shortcuts, the sessions, and copy.
 * @returns the disposer for every contribution this call made, and the summon the relationship tree's
 * 展开 uses.
 */
export function registerMindmap(ctx: Context): {
  readonly dispose: () => void
  readonly summon: (rootDocumentId?: RootDocumentId) => void
} {
  const t = ctx.locale.bind(NS)
  const handle = createMindmapStore()
  const instance = handle.create()
  // One instance for the whole domain: the registration seat hands the renderer this handle, whose
  // create() is the instance the loader writes, so the overlay reads exactly the forest that was read.
  const store: MindmapStoreHandle = { ...handle, create: () => instance }
  const actions = instance.actions
  const relay = createInvalidationRelay()
  const readBridge: LineageBridgeRead = (sessionId, path, range, signal) =>
    workspaceFiles(ctx).read(sessionId, path, range, signal)

  let source: LineageBridgeSource | undefined
  let unsubscribeState: (() => void) | undefined
  let bound: SessionId | undefined
  let disposed = false

  /**
   * The session the bridge is read under and the command runs in.
   *
   * The overlay is root-scoped, so it inherits no binding. The current selection names the workspace
   * the user is looking at; when none is selected, the first catalogued session stands in. Both are
   * absent only before the catalog arrives, which the content reports instead of guessing.
   */
  const resolveSessionId = (): SessionId | undefined => {
    const selected = ctx.uiSession.adapter.current.getSnapshot().key
    if (selected !== undefined) return selected as SessionId
    return ctx.sessions.list.getSnapshot().ids[0]
  }

  /** Summon the overlay, or dismiss it when it is already open. Both entries run this one write. */
  const toggle = (): void => {
    if (instance.getSnapshot().panelOpen) actions.closePanel()
    else actions.openPanel()
  }

  const publish = (state: LineageBridgeState): void => {
    if (state.failure !== undefined) {
      actions.failLoad({ code: state.failure.code, message: state.failure.message })
      return
    }
    if (state.view !== undefined) actions.commitForest(state.view)
  }

  const detach = (): void => {
    unsubscribeState?.()
    unsubscribeState = undefined
    source?.dispose()
    source = undefined
    bound = undefined
  }

  const attach = (sessionId: SessionId): void => {
    detach()
    actions.beginLoad()
    const created = createLineageBridgeSource({ read: readBridge, sessionId, changes: relay })
    bound = sessionId
    source = created
    unsubscribeState = created.state.subscribe(() => { publish(created.state.getSnapshot()) })
  }

  /**
   * Point the reader at the current session identity.
   * @param reset - whether the user asked for this read, which shows it in progress; a session
   * catalog change keeps the last forest visible while the reader re-reads.
   */
  const load = (reset: boolean): void => {
    if (disposed) return
    const next = resolveSessionId()
    if (next === undefined) {
      detach()
      actions.failLoad({ code: NO_SESSION_CODE, message: NO_SESSION_MESSAGE })
      return
    }
    if (source !== undefined && bound === next) {
      if (reset) actions.beginLoad()
      relay.notify()
      return
    }
    attach(next)
  }

  const openAnalysis = createOpenAnalysis({
    resolveSessionId,
    using: (target, options, operation) => ctx.sessions.using(target, options, operation),
  })

  const face = (): MindmapPanelInjected => ({
    refresh: () => { load(true) },
    closePanel: () => { actions.closePanel() },
    // The order is the point: a node click navigates, so the overlay leaves before the session it
    // names arrives underneath — otherwise the dialog would still float over the new center column.
    enterSession: sessionId => {
      actions.closePanel()
      ctx.uiWorkspace.openSession(sessionId as SessionId)
    },
    readCurrentSession: () => {
      const key = ctx.uiSession.adapter.current.getSnapshot().key
      return key === undefined ? undefined : sessionIdOf(key)
    },
    openAnalysis,
  })

  /**
   * Summon the overlay, optionally on one document root.
   *
   * The relationship tree's 展开 uses this entry: it opens rather than toggles, and a root the forest
   * carries is selected before the panel reads it. The sidebar action and the shortcut keep the
   * toggle, because there a second press is the reader asking to dismiss.
   * @param rootDocumentId - document the overlay should select; absent keeps the current choice.
   */
  const summon = (rootDocumentId?: RootDocumentId): void => {
    if (rootDocumentId !== undefined) actions.selectRoot(rootDocumentId)
    actions.openPanel()
  }

  const contributions: (() => void)[] = []
  contributions.push(ctx.locale.register(NS, { zh, en }))
  contributions.push(installMindmapStyles())
  contributions.push(ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: MINDMAP_OVERLAY_ID,
    locale: NS,
    store,
    inject: face,
  }, MindmapOverlay)))
  contributions.push(ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: MINDMAP_OVERLAY_ID,
    locale: NS,
    inject: (): MindmapSummonInjected => ({ summon: toggle }),
  }, MindmapSummon)))
  // A rejection here is a binding conflict or a duplicate id: it propagates so the plugin fails to
  // load visibly, never degrading into a mindmap without a keyboard path.
  contributions.push(ctx.shortcuts.register({
    id: MINDMAP_COMMAND,
    label: () => t('mindmap.summon.command'),
    aliases: ['mindmap', 'lineage mindmap'],
    defaults: MINDMAP_DEFAULTS,
    regions: ['page'],
    // The overlay's own scope: without it the open dialog would swallow the command that closes it.
    modals: [MINDMAP_OVERLAY_ID],
    resolve: () => ({ status: 'handled', run: toggle }),
  }))
  const unsubscribeCatalog = ctx.sessions.list.subscribe(() => { load(false) })
  load(false)

  return {
    dispose: () => {
      if (disposed) return
      disposed = true
      unsubscribeCatalog()
      relay.clear()
      detach()
      for (const dispose of contributions.splice(0)) dispose()
    },
    summon,
  }
}

/**
 * Read the Client Remote's workspace-file face.
 *
 * The remote is already the typed Client Remote; the assertion narrows it to the slice this module
 * declares, because the generated namespace map carries no codegen output here.
 * @param ctx - browser root context carrying the Remote service.
 * @returns the paged workspace-file read.
 */
function workspaceFiles(ctx: Context): WorkspaceFilesReadFace['workspaceFiles'] {
  return (ctx as Context & { remote: WorkspaceFilesReadFace }).remote.workspaceFiles
}

function createInvalidationRelay(): InvalidationRelay {
  const listeners = new Set<() => void>()
  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    notify: () => {
      for (const listener of [...listeners]) listener()
    },
    clear: () => { listeners.clear() },
  }
}
