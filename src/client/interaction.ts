/**
 * Interaction registration: the reading view, fragment quote-forks, the lineage panel's two landing
 * places, the embedded discussion, the source pin, and the document entries (sidebar panel row, file
 * tree action, reading command, URL command, native file dialog) — every surface this domain contributes
 * to the browser.
 *
 * One registration owns the domain. It creates the reading store handle once and hands it to the
 * center-panel registration, reads the lineage bridge of the current session (re-reading when the
 * session list says the lineage may have moved), and answers the panels' questions about pages, anchors,
 * and navigation. Store writes stay with the panel: a store's actions reach its component, so the
 * registration asks the panel to open a document instead of writing the panel's state itself.
 *
 * The embedded discussion is the one thing this module retains. `sessions.retain` hands back a reference
 * per child session, and this module is its only owner: switching the discussed child, opening another
 * document, returning to the conversation, and unloading the plugin all release it here. The reference
 * reaches the renderer through the registration's `hooks` compartment, which is the channel for a
 * registrant-private reactive fact, and the renderer binds it to a session-scoped child slot.
 *
 * A quote-fork is created here: an empty session in the reader's own workspace root, then one first
 * message carrying the lineage envelope and the optional question. That message is what the Host records
 * the edge from, so this module calls no registry write, and no native fork is involved — the child starts
 * empty on purpose. The child's root is load-bearing twice over: the reader reads the child's bridge under
 * that root, and the Host may write a workspace root only under a session policy rooted in it.
 *
 * The reading view is root-scoped, so no session binding reaches it, while every workspace-file read
 * resolves its base directory from a session header. The identity a read is issued under has its owner
 * here: the selected session, else the first catalogued session of the workspace, else a blank session
 * this module creates once and never opens. A reader with no conversation therefore opens a document
 * like any other, and a workspace that yields no identity at all is reported in the reader's own words
 * rather than read as an empty document.
 * @module src/client/interaction
 */
import type { Context } from '@deepseek-ai/cordis'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/remote'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-workspace-files/client'
import type { WorkspaceFileRange, WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { SessionId as sessionIdOf } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-shortcuts/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-files/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import { captureDocumentAnchor, resolveDocumentSource } from '../lineage/anchor.ts'
import { buildParentChain, formatQuoteForkMessage } from '../lineage/metadata.ts'
import { LINEAGE_BRIDGE_FILE } from '../lineage/transport.ts'
import { translationIndexPath } from '../lineage/translation.ts'
import { RootDocumentId, type LineageMetadata, type SessionAnchor, type SessionSource } from '../lineage/types.ts'
import {
  TRANSLATION_ENGINE_CLOSE,
  TRANSLATION_ENGINE_OPEN,
  formatTranslationEnvelope,
  type TranslationEngineManifest,
} from '../lineage/translation.ts'
import {
  createLineageBridgeSource,
  type LineageBridgeEdge,
  type LineageBridgeSource,
  type LineageBridgeState,
  type LineageBridgeTree,
  type LineageBridgeView,
} from './lineage-bridge.ts'
import { INTERACTION_NS, interactionEn, interactionZh, type InteractionKey } from './locales.interaction.ts'
import { locateMessage } from './locate.ts'
import { LineageTab, LINEAGE_TAB_ID, type LineageTabInjected } from './panel/LineageTab.tsx'
import type { FragmentAnchorCandidate, LineageMeasurement, LineagePanelInjected } from './panel/LineagePanel.tsx'
import type { ViewportRect } from './panel/viewport-children.ts'
import { createQuoteForkSourceRule, QUOTE_FORK_RULE_ID } from './quote-fork-rule.ts'
import { QuoteForkSource, type QuoteForkSourceInjected } from './QuoteForkSource.tsx'
import { AttachmentEntry, type AttachmentEntryInjected } from './reading/AttachmentEntry.tsx'
import { DocumentEntry, type DocumentEntryInjected } from './reading/DocumentEntry.tsx'
import { createDocumentPicker, hostPathBridge } from './reading/document-picker.ts'
import { DISCUSSION_SLOT, EmbeddedDiscussion, TRANSLATION_SELECTION_SLOT } from './reading/DiscussionPane.tsx'
import { createReadingDiscussionSource, type ReadingDiscussion } from './reading/discussion.ts'
import type {} from '@deepseek-ai/dsh-api-workspace-files/remote'
import { parseContentAddress, type ContentAddress } from './content-source/content-address.ts'
import { createLocalFileContentSource, sourceFor, type ContentSource } from './content-source/content-source.ts'
import { DocumentReadError, type DocumentPageRead } from './reading/load-document.ts'
import type { DocumentByteRead } from './reading/load-content.ts'
import { createReadingStore } from './reading/reading-store.ts'
import {
  readTranslationCatalog,
  readTranslationIndex,
  readTranslationUnit,
} from './reading/translation-index.ts'
import { createReadingRequestSource, type DocumentLocateRequest } from './reading/request.ts'
import { ReadingLauncher } from './reading/ReadingLauncher.tsx'
import {
  batchPromptText,
  translationModelGroups,
  type TranslationBatchSendRequest,
  type TranslationModelGroup,
  type TranslationOpenRequest,
} from './reading/translation.ts'
import {
  READING_PANEL_ID,
  ReadingView,
  type FragmentFocus,
  type LoadedReadingDocument,
  type QuoteForkRequest,
  type ReadingViewInjected,
  type TranslationQuoteForkRequest,
} from './reading/ReadingView.tsx'
import { createFragmentHighlight } from './selection/highlight.ts'
import { SourcePinHeader, type SourcePinHeaderInjected, type SourcePinInjected } from './selection/SourcePin.tsx'
import {
  SessionSelection,
  type SessionQuoteForkRequest,
  type SessionSelectionInjected,
} from './selection/SessionSelection.tsx'
import { sessionParentChain } from './selection/session-lineage.ts'
import { sourcePinOf } from './selection/source-pin-model.ts'
import { installSourcePinStyles } from './selection/source-pin-styles.ts'
import { textBoxes } from './selection/text-range.ts'
import { installInteractionStyles } from './styles.interaction.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Copy owned by the reading view, the fragment popup, the lineage panel, and the quote-fork card. */
    betterQuotesInteraction: InteractionKey
  }
}

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    /** The reading view's embedded discussion of one quote-fork child. */
    betterQuotesDiscussion: unknown
  }
}

/** Command identity of the "open a document in the reading view" shortcut. */
const READ_DOCUMENT_COMMAND = brandString<ShortcutCommandId>('betterQuotes.readDocument')

/** Command identity of the "open any local file" shortcut, the native-dialog entry. */
const OPEN_ANY_FILE_COMMAND = brandString<ShortcutCommandId>('betterQuotes.openAnyFile')

/** Command identity of the "open a URL in the reading view" shortcut. */
const OPEN_URL_COMMAND = brandString<ShortcutCommandId>('betterQuotes.openUrl')

/** Where the reading view's left column keeps its rendered projection. */
/** How often an open translation asks the reader to reread its index while the engine writes it. */
const TRANSLATION_INDEX_BEAT_MS = 3000

const READING_BODY = '[data-bq-reading-body]'

/** Read one browser-local value; storage may be unavailable in a hardened browser profile. */
function storageRead(key: string): string | undefined {
  try {
    return globalThis.localStorage?.getItem(key) ?? undefined
  } catch {
    return undefined
  }
}

/** Write one browser-local value; a refused write leaves the translation usable for this visit only. */
function storageWrite(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value)
  } catch {
    // Storage refusal is not a translation failure: the session log remains the durable record.
  }
}

/**
 * Default binding of the reading command, per shipped profile.
 *
 * `Mod+Shift+D` (D = document) is free in every profile this plugin ships and in dsh's own catalog: the
 * nearby bindings are `Mod+Shift+M` (mindmap), `Mod+Shift+O` (open any file), `Mod+Shift+A`
 * (archive session), and `Mod+B`, `Mod+K`, `Mod+N`, `Mod+O`, `Mod+P` (sidebar, session search, new
 * session, add workspace, files). Web Linux is deliberately absent: the shortcut registry admits only
 * `primary+Slash`, `primary+shift+Comma`, and `primary+shift+Period` there, so declaring this binding
 * for that profile would throw at load.
 *
 * Opening the view is the whole command, so it stays available with no session: the address input is
 * what a reader without a session needs, and a load picks up the identity of the workspace's own
 * session when the reader selected none.
 */
const READ_DOCUMENT_DEFAULTS = {
  'desktop:macos': { code: 'KeyD', modifiers: ['primary', 'shift'] },
  'desktop:windows': { code: 'KeyD', modifiers: ['primary', 'shift'] },
  'desktop:linux': { code: 'KeyD', modifiers: ['primary', 'shift'] },
  'web:macos': { code: 'KeyD', modifiers: ['primary', 'shift'] },
  'web:windows': { code: 'KeyD', modifiers: ['primary', 'shift'] },
} as const

/** Content sources this registration adds beside the local file source. */
export interface InteractionOptions {
  /**
   * Sources registered beside the local file source. A web source joins here; a kind with no registered
   * source is refused at acquisition rather than read some other way.
   */
  readonly contentSources?: readonly ContentSource[]
  /**
   * Summon the mindmap overlay on one document root. The interaction surfaces add their own entry
   * (the relationship tree's 展开) without importing the mindmap domain: the composition root wires the
   * two registrations and passes this face down.
   */
  readonly summonMindmap?: ((rootDocumentId?: RootDocumentId) => void) | undefined
}

/**
 * Register every contribution of this domain.
 *
 * Everything is installed through `ctx.effect`, so unloading the plugin removes the panel, the tab, the
 * card, the entries, the styles, the bridge subscription, and this plugin's highlight key together.
 * @param ctx - browser root context owning every contribution.
 * @param options - additional content sources; omitted, the reading view opens local files only.
 */
export function registerInteraction(ctx: Context, options: InteractionOptions = {}): void {
  const t = ctx.locale.bind(INTERACTION_NS)
  const store = createReadingStore()
  const highlight = createFragmentHighlight()
  const discussion = createReadingDiscussionSource()
  // The pending open travels to the panel as a registrant-owned observable, not through the inject face:
  // that face is a snapshot the renderer takes once per registration, so a value set on it would never
  // reach a mounted panel.
  const requests = createReadingRequestSource()
  const lineage = createSnapshotStore<LineageBridgeState>({ view: undefined, failure: undefined })
  let embedded: ReadingDiscussion | undefined
  let reading: AbortController | undefined
  let documentForkInFlight = false
  let sessionForkInFlight = false
  let bridge: {
    readonly sessionId: string
    readonly source: LineageBridgeSource
    readonly unsubscribe: () => void
  } | undefined
  let readingSession: SessionId | undefined
  let provisioning: Promise<SessionId> | undefined
  // The native picker is owned by the open-any-file effect; the reading view reaches it through this
  // reference so its browse control and the shortcut drive the same dialog.
  let pickDocument: (() => void) | undefined
  // Tab-adoption fallbacks outlive one gesture, so the plugin owns them: unloading clears any pending
  // timer instead of letting it call into a disposed registration.
  const pendingTabTimers = new Set<ReturnType<typeof setTimeout>>()
  const pendingTabWaits = new Set<() => void>()

  ctx.effect(() => ctx.locale.register(INTERACTION_NS, { en: interactionEn, zh: interactionZh }), 'dsh-better-quotes: interaction dictionaries')
  ctx.effect(() => installInteractionStyles(), 'dsh-better-quotes: interaction styles')
  ctx.effect(() => installSourcePinStyles(), 'dsh-better-quotes: source pin styles')
  ctx.effect(() => () => {
    for (const timer of pendingTabTimers) clearTimeout(timer)
    pendingTabTimers.clear()
    for (const unsubscribe of pendingTabWaits) unsubscribe()
    pendingTabWaits.clear()
  }, 'dsh-better-quotes: lineage tab waits')
  ctx.effect(() => () => { highlight.dispose() }, 'dsh-better-quotes: fragment highlight')
  ctx.effect(() => () => { releaseDiscussion() }, 'dsh-better-quotes: embedded discussion')
  /**
   * The session identity a root-scoped reader borrows.
   *
   * The reading view inherits no binding: its sidebar row and its command open it with no session
   * selected, while both the document read and the lineage bridge are addressed by a session identity.
   * The selection is the first answer only. The first catalogued session of the workspace stands in
   * when none is selected — the same fallback the mindmap's root-scoped reader takes — and a workspace
   * that has no session at all is answered by {@link provisionReadingSession}.
   */
  const sessionId = (): SessionId | undefined => {
    const key = ctx.uiSession.adapter.current.getSnapshot().key
    if (key !== undefined) return sessionIdOf(key)
    return ctx.sessions.list.getSnapshot().ids[0] ?? readingSession
  }

  /**
   * Create the blank session a reading view in a workspace without sessions reads under.
   *
   * Session identity is what the Host resolves a workspace root from, so a document read cannot happen
   * without one; D17's free file access stands on that identity rather than on a conversation the reader
   * started. The session is created through the Host call a quote-fork already uses and is never opened,
   * retained, or prompted: it stays blank, and the catalog keeps it for the reads that follow. One
   * creation runs at a time, and a refused one is retried by the next read instead of being remembered
   * as a verdict about the workspace.
   * @returns the identity later reads resolve their workspace root from.
   */
  const provisionReadingSession = (): Promise<SessionId> => {
    if (provisioning !== undefined) return provisioning
    const attempt = ctx.sessions.create().then(
      (created) => {
        readingSession = created
        return created
      },
      (cause: unknown) => {
        provisioning = undefined
        throw cause
      },
    )
    provisioning = attempt
    return attempt
  }

  /**
   * The identity one content read is issued under.
   *
   * A local document needs a session, so the workspace's own session is provisioned for it when there is
   * none. Another kind of address resolves no workspace root and keeps whatever identity is current.
   * @param address - the content address about to be read.
   * @returns the identity to read under, or undefined when the address needs none.
   * @throws {DocumentReadError} when a local document has no identity to read under: nothing selected,
   * nothing catalogued, and no session the Host would create.
   */
  const readSession = async (address: ContentAddress): Promise<SessionId | undefined> => {
    const current = sessionId()
    if (current !== undefined || address.kind !== 'document') return current
    try {
      return await provisionReadingSession()
    } catch (cause) {
      console.error('better-quotes: creating the reading session failed', cause)
      throw new DocumentReadError('read-failed', t('reading.noSession'))
    }
  }

  const watchBridge = (target: SessionId, notify: () => void): (() => void) => {
    const controller = new AbortController()
    void (async () => {
      try {
        for await (const frame of ctx.remote.workspaceFiles.changes(target, LINEAGE_BRIDGE_FILE, controller.signal)) {
          if (frame.kind === 'change') notify()
        }
      } catch (cause) {
        if (!controller.signal.aborted) console.error('better-quotes: watching the lineage bridge failed', cause)
      }
    })()
    return () => { controller.abort() }
  }

  const reconcileBridge = (): void => {
    const current = sessionId()
    if (current === undefined) {
      bridge?.unsubscribe()
      bridge?.source.dispose()
      bridge = undefined
      lineage.set({ view: undefined, failure: undefined })
      return
    }
    if (bridge?.sessionId === current) return
    bridge?.unsubscribe()
    bridge?.source.dispose()
    const source = createLineageBridgeSource({
      read: readPage,
      sessionId: current,
      changes: {
        subscribe: notify => {
          const unwatch = watchBridge(current, notify)
          const unsubscribe = ctx.sessions.list.subscribe(notify)
          return () => { unwatch(); unsubscribe() }
        },
      },
    })
    const unsubscribe = source.state.subscribe(() => { lineage.set(source.state.getSnapshot()) })
    bridge = { sessionId: current, source, unsubscribe }
    lineage.set(source.state.getSnapshot())
  }

  const currentView = (): LineageBridgeView | undefined => bridge?.source.state.getSnapshot().view

  const readPage: DocumentPageRead = async (target, path, range, signal) =>
    await ctx.remote.workspaceFiles.read(target, path, range, signal)

  const readBytes: DocumentByteRead = async (target, path, options, signal) =>
    await ctx.remote.workspaceFiles.readBytes(target, path, options, signal)

  ctx.effect(() => {
    const unsubscribeCurrent = ctx.uiSession.adapter.current.subscribe(reconcileBridge)
    const unsubscribeCatalog = ctx.sessions.list.subscribe(reconcileBridge)
    reconcileBridge()
    return () => {
      unsubscribeCurrent()
      unsubscribeCatalog()
      bridge?.unsubscribe()
      bridge?.source.dispose()
      bridge = undefined
    }
  }, 'dsh-better-quotes: lineage bridge')

  // The source list is the reading view's whole acquisition surface: the local file source it ships with,
  // plus whatever an entry registered. A kind with no source is refused at load, never read some other way.
  const sources: readonly ContentSource[] = [
    createLocalFileContentSource({ readPage, readBytes, sessionId }),
    ...(options.contentSources ?? []),
  ]

  const request = (path: string, seed: boolean, locate?: DocumentLocateRequest): void => {
    // Another document drops the discussion: its child belonged to the fragment of the document that is
    // being left, and a discussion of a fragment no longer on screen would be a claim the view cannot back.
    releaseDiscussion()
    ctx.layout.selectPanel(READING_PANEL_ID)
    requests.request(path, seed, locate)
  }

  const close = (): void => {
    releaseDiscussion()
    reading?.abort()
    reading = undefined
    // A request is consumed once by the panel that reads it; a closed panel leaves none pending, so
    // reopening the view does not re-run the open a reader already finished with.
    requests.clear()
    ctx.layout.selectPanel(null)
  }

  /** Release this plugin's single reference on the embedded child, if one is held. */
  const releaseDiscussion = (): void => {
    if (embedded === undefined) return
    const held = embedded
    embedded = undefined
    discussion.publish(undefined)
    held.reference.release()
  }

  /**
   * Embed one child session's discussion, releasing whichever child was embedded before.
   * @param childSessionId - quote-fork child whose discussion is embedded.
   */
  const discussChild = (childSessionId: string): void => {
    if (embedded?.childSessionId === childSessionId) return
    releaseDiscussion()
    const reference = ctx.sessions.retain(sessionIdOf(childSessionId), { source: 'betterQuotesDiscussion' })
    embedded = { childSessionId, reference }
    discussion.publish(embedded)
    // A failed open is reported by the embedded Conversation's own session state; this only keeps the
    // rejection from escaping as an unhandled one.
    void reference.ready.catch((cause: unknown) => {
      console.error('better-quotes: opening the discussion session failed', cause)
    })
  }

  /**
   * Focus one fragment: embed its newest quote-fork child, or clear the discussion when it has none.
   * @param focus - the node whose quote-forks are focused and the focused fragment quote.
   */
  const focusFragment = (focus: FragmentFocus): void => {
    const childSessionId = newestChildOf(focus)
    if (childSessionId === undefined) releaseDiscussion()
    else discussChild(childSessionId)
  }

  /**
   * The child a focused fragment embeds by default.
   *
   * The bridge keeps the Host's order — capture instant, then child session id — and carries no
   * `createdAt` of its own, so the newest child is the last matching edge. Tombstones are skipped: their
   * session is gone, and a deleted child cannot be opened. Both rules are order-only, so the choice never
   * depends on iteration or arrival order.
   */
  const newestChildOf = (focus: FragmentFocus): string | undefined => {
    const matches = reads().childrenOf(focus.nodeId)
      .filter(edge => edge.quote === focus.quote && edge.anchor.offsetHint === focus.offsetHint)
    for (let index = matches.length - 1; index >= 0; index -= 1) {
      const edge = matches[index]
      if (edge === undefined) continue
      const node = reads().treeOf(edge.rootDocumentId)?.nodes
        .find(candidate => String(candidate.id) === edge.childSessionId)
      if (node?.tombstone !== true) return edge.childSessionId
    }
    return undefined
  }

  const loadReading = async (path: string, signal?: AbortSignal): Promise<LoadedReadingDocument> => {
    const address = parseContentAddress(path)
    const source = sourceFor(sources, address)
    const current = await readSession(address)
    reading?.abort()
    const controller = new AbortController()
    reading = controller
    const cancelled = signal
    const forward = (): void => { controller.abort() }
    cancelled?.addEventListener('abort', forward)
    try {
      const content = await source.load(address, controller.signal)
      return {
        sessionId: current ?? sessionIdOf(''),
        path,
        text: content.text,
        version: content.version,
        contentHash: content.contentHash,
        format: content.format,
        ...(content.absolutePath === undefined ? {} : { absolutePath: content.absolutePath }),
        ...(content.pages === undefined ? {} : { pages: content.pages }),
      }
    } finally {
      cancelled?.removeEventListener('abort', forward)
    }
  }

  /**
   * Resolve the document root of one node by walking its creating edges.
   *
   * A document root names itself, which `treeOf` confirms; a session walks up until its parent is a
   * document. A cycle or a missing edge is answered with `undefined`, never with a guessed root.
   * @param nodeId - document root or session.
   * @returns the tree key, or undefined when the node has no lineage chain.
   */
  const rootOf = (nodeId: string): RootDocumentId | undefined => {
    const view = currentView()
    if (view === undefined) return undefined
    const candidate = RootDocumentId(nodeId)
    if (view.treeOf(candidate) !== undefined) return candidate
    const seen = new Set<string>()
    let current = nodeId
    for (;;) {
      if (seen.has(current)) return undefined
      seen.add(current)
      const edge = view.parentOf(current)
      if (edge === undefined) return undefined
      if (edge.parentNode.kind === 'document') return RootDocumentId(String(edge.parentNode.id))
      current = String(edge.parentNode.id)
    }
  }

  const reads = (): Pick<
    LineagePanelInjected,
    'childrenOf' | 'treeOf' | 'parentOf' | 'rootOf' | 'openDocument' | 'openMindmap'
  > => ({
    childrenOf: (nodeId: string): readonly LineageBridgeEdge[] => currentView()?.childrenOf(nodeId) ?? [],
    treeOf: (rootDocumentId: RootDocumentId): LineageBridgeTree | undefined => currentView()?.treeOf(rootDocumentId),
    parentOf: (nodeId: string): LineageBridgeEdge | undefined => currentView()?.parentOf(nodeId),
    rootOf,
    openDocument: (path: string) => { request(path, false) },
    openMindmap: (rootDocumentId?: RootDocumentId) => { options.summonMindmap?.(rootDocumentId) },
  })

  /**
   * The source pin's read model and gestures, shared by both frames that show a pin.
   *
   * `locateSource` first enters the real parent surface, then reveals the recorded anchor there:
   * documents receive a post-commit locate request, and session parents open before message location.
   */
  const sourcePinFace = (): SourcePinInjected => ({
    sourcePin: (target: string) => sourcePinOf(reads(), target),
    openDocument: (path: string) => { request(path, false) },
    locateSource: (target: string) => {
      const edge = reads().parentOf(target)
      if (edge === undefined) return
      if (edge.parentNode.kind === 'document') {
        request(String(edge.parentNode.id), false, {
          exact: edge.anchor.exact,
          offsetHint: edge.anchor.offsetHint,
        })
        return
      }
      const parent = sessionIdOf(String(edge.parentNode.id))
      void ctx.sessions.using(parent, { source: 'betterQuotes' }, async (reference) => {
        await reference.ready
        ctx.uiWorkspace.openSession(parent)
        window.setTimeout(() => {
          if ('messageId' in edge.anchor) locateMessage(edge.anchor.messageId)
        }, 0)
      }).catch((cause: unknown) => {
        console.error('better-quotes: opening the source session failed', cause)
      })
    },
    openSession: (target: string) => { ctx.uiWorkspace.openSession(sessionIdOf(target)) },
  })

  /**
   * Open the lineage tab in one session once the workspace has switched to it.
   *
   * `openTabIn` is silent for a session whose store the sidebar has not adopted yet, so the call waits
   * for the current-session observable to name the target and then yields one tick for adoption. A
   * bounded fallback still tries once; a failure is a navigation nicety, never a reason to block the
   * session the reader asked for.
   * @param target - session whose lineage tab should be raised.
   */
  const openLineageTab = (target: SessionId): void => {
    const activate = (): void => {
      try {
        ctx.sidebarRight.openTabIn(target, LINEAGE_TAB_ID)
      } catch (cause) {
        console.error('better-quotes: opening the lineage tab failed', cause)
      }
    }
    let fallback: ReturnType<typeof setTimeout> | undefined
    const schedule = (run: () => void, ms: number): ReturnType<typeof setTimeout> => {
      const timer = globalThis.setTimeout(() => {
        pendingTabTimers.delete(timer)
        run()
      }, ms)
      pendingTabTimers.add(timer)
      return timer
    }
    const current = (): string | undefined => ctx.uiSession.adapter.current.getSnapshot().key
    let settled = false
    const finish = (): void => {
      if (settled) return
      settled = true
      unsubscribe()
      pendingTabWaits.delete(unsubscribe)
      if (fallback !== undefined) {
        clearTimeout(fallback)
        pendingTabTimers.delete(fallback)
      }
      // One tick after the workspace names the target gives the sidebar's session store time to adopt it.
      schedule(activate, 0)
    }
    const unsubscribe = ctx.uiSession.adapter.current.subscribe(() => {
      if (current() === String(target)) finish()
    })
    pendingTabWaits.add(unsubscribe)
    fallback = schedule(finish, 1000)
    if (current() === String(target)) finish()
  }

  const jumpToChild = (childSessionId: string): void => {
    const target = sessionIdOf(childSessionId)
    ctx.uiWorkspace.openSession(target)
    openLineageTab(target)
  }

  /**
   * Open the document a drop carried.
   *
   * The path arrives already resolved from the drop's own payload (`reading/drop-path`), so it is opened
   * the same way any other entry opens one: no read happens here, and a payload that named no document
   * never reaches this call.
   * @param path - absolute path the drop carried.
   */
  const openDroppedPath = (path: string): void => { request(path, false) }

  /**
   * Report one attachment the reader asked to read from a completed Turn's tail.
   *
   * The reference is content addressed: `attachmentId` names stored bytes and is never a path, so this
   * slice has no address to read. The attachment content source belongs to 04-web and takes the reference
   * from here; until it exists the entry opens the reading view and invents no path for those bytes.
   * @param ref - content-addressed attachment reference.
   */
  const openAttachment = (ref: FileAttachmentRef): void => {
    void ref
    ctx.layout.selectPanel(READING_PANEL_ID)
  }

  const backToParent = (nodeId: string): void => {
    const edge = reads().parentOf(nodeId)
    if (edge === undefined) return
    if (edge.parentNode.kind === 'document') request(String(edge.parentNode.id), false)
    else ctx.uiWorkspace.openSession(sessionIdOf(String(edge.parentNode.id)))
  }

  const measureReading = (anchors: readonly FragmentAnchorCandidate[]): LineageMeasurement => {
    const root = typeof document === 'undefined' ? null : document.querySelector(READING_BODY)
    if (root === null) return { viewport: { top: 0, left: 0, bottom: 0, right: 0 }, anchors: [] }
    const viewport = boxOf(root.getBoundingClientRect())
    if (viewport === undefined) return { viewport: { top: 0, left: 0, bottom: 0, right: 0 }, anchors: [] }
    return {
      viewport,
      anchors: anchors.flatMap(anchor => textBoxes(root, anchor.exact, anchor.offsetHint)
        .map(rect => ({ childSessionId: anchor.childSessionId, rect }))),
    }
  }

  /**
   * The directory the reader's own session owns.
   *
   * Every workspace-file read — a document page, the lineage bridge — resolves its base directory from a
   * session header, so this root is the one the reading view reads under and the one the Host's file
   * sandbox makes writable for a session in it.
   * @returns the root the catalog records for the reading identity, or undefined when no row carries one.
   */
  const readingRoot = (): string | undefined => {
    const current = sessionId()
    if (current === undefined) return undefined
    return ctx.sessions.list.getSnapshot().byId[current]?.cwd
  }

  /**
   * Create the guest session a fork records, without choosing where the reader goes next.
   *
   * The two fork gestures route differently after this step: a document fork leaves the reader on the
   * page and offers the child through the tree and a toast, while a conversation fork enters the child.
   * @param metadata - lineage envelope of the first message.
   * @param question - question drafted beside the fragment.
   * @returns the created child session id.
   */
  const createChild = async (metadata: LineageMetadata, question: string): Promise<string> => {
    const text = formatQuoteForkMessage(metadata, question)
    // The child joins the reader's own root: a child created anywhere else is read by this view under
    // that other directory, where neither the quoted document nor the lineage bridge the Host writes
    // for the reader's root exists.
    const root = readingRoot()
    const childSessionId = await ctx.sessions.create(root === undefined ? {} : { cwd: root })
    await ctx.sessions.using(childSessionId, { source: 'betterQuotes' }, async (reference) => {
      const result = await reference.binding.session.prompt([{ type: 'text', text }], 'queue')
      if (!result.ok) throw new Error(result.error.message)
      // The protocol keeps the envelope as the model-visible first message; the durable title is the
      // reader-facing summary. A title failure is reported and never fails the fork itself.
      try {
        const renamed = await reference.binding.session.rename(quoteTitle(metadata.quote))
        if (!renamed.ok) console.error('better-quotes: naming the forked session failed', renamed.error)
      } catch (cause) {
        console.error('better-quotes: naming the forked session failed', cause)
      }
    })
    highlight.paint(null)
    return String(childSessionId)
  }

  /** The durable title a fork child receives: a short excerpt of the quoted fragment. */
  const quoteTitle = (quote: string): string => {
    const compact = quote.replace(/\s+/g, ' ').trim()
    return compact.length <= 48 ? compact : `${compact.slice(0, 47)}…`
  }

  const confirmQuoteFork = async (quote: QuoteForkRequest): Promise<{ childSessionId: string }> => {
    // A busy guard must reject, not resolve: a remounted panel reads success and would spend the draft
    // on a fork that never happened.
    if (documentForkInFlight) throw new Error(t('selection.busy'))
    documentForkInFlight = true
    try {
      const origin = await resolveDocumentSource(quote.documentPath, quote.sourceText)
      const anchor = captureDocumentAnchor(quote.renderedText, quote.start, quote.end)
      const childSessionId = await createChild({
        source: origin,
        anchor,
        parentChain: buildParentChain({ source: origin }),
        quote: anchor.exact,
      }, quote.question)
      // The Host writes the bridge after the session exists; a read now catches that write when it is
      // already there, and the file watch catches it otherwise. The reader stays on the page either way.
      void bridge?.source.reload()
      return { childSessionId }
    } finally {
      documentForkInFlight = false
    }
  }

  /**
   * Create the child a fragment of the translated body opens under its translation node.
   *
   * The fragment is the model's own answer, so the source is the engine session's message that produced
   * the unit. The parent chain starts at the document root on purpose: the quote hangs under the
   * translation, never under the engine session, and the tree re-hangs it there from its marker. The
   * reader stays on the translated page — only the tree and the toast report the new child.
   * @param request - translation identity, the unit with its body hash, the engine answer, and the fragment.
   * @returns the created child session.
   */
  const confirmTranslationQuoteFork = async (request: TranslationQuoteForkRequest): Promise<{ childSessionId: string }> => {
    if (documentForkInFlight) throw new Error(t('selection.busy'))
    documentForkInFlight = true
    try {
      const source: SessionSource = {
        kind: 'session',
        sessionId: request.engineSessionId,
        messageId: request.messageId,
        seq: request.seq,
      }
      const anchor: SessionAnchor = {
        messageId: request.messageId,
        seq: request.seq,
        exact: request.quote,
        offsetHint: request.start,
      }
      const childSessionId = await createChild({
        source,
        anchor,
        parentChain: [{ kind: 'document', id: RootDocumentId(request.rootDocumentId) }],
        quote: request.quote,
        translation: {
          translationId: request.translationId,
          unitId: request.unitId,
          unitTextHash: request.unitTextHash,
        },
      }, request.question)
      // The Host writes the bridge after the session exists; a read now catches that write when it is
      // already there, and the file watch catches it otherwise. The reader stays on the translation.
      void bridge?.source.reload()
      return { childSessionId }
    } finally {
      documentForkInFlight = false
    }
  }

  const confirmSessionFork = async (request: SessionQuoteForkRequest): Promise<void> => {
    if (sessionForkInFlight) throw new Error(t('selection.busy'))
    sessionForkInFlight = true
    try {
      await bridge?.source.reload()
      const source: SessionSource = {
        kind: 'session',
        sessionId: request.sessionId,
        messageId: request.anchor.messageId,
        seq: request.anchor.seq,
      }
      const parentChain = sessionParentChain(reads(), request.sessionId)
      if (parentChain === undefined) throw new Error(t('selection.parentUnavailable'))
      const childSessionId = await createChild({
        source,
        anchor: request.anchor,
        parentChain: buildParentChain({ source, parentChain }),
        quote: request.quote,
      }, request.question)
      const target = sessionIdOf(childSessionId)
      ctx.uiWorkspace.openSession(target)
      openLineageTab(target)
    } finally {
      sessionForkInFlight = false
    }
  }

  /** Workspace identity translation projection files are read under: the reader's own session. */
  const translationReadTarget = async (): Promise<SessionId> => sessionId() ?? await provisionReadingSession()

  /** Bind the workspace page reader; the target is resolved before each read and passed through. */
  const translationFileRead = (_target: SessionId) =>
    (id: SessionId, path: string, range: WorkspaceFileRange, signal?: AbortSignal) =>
      ctx.remote.workspaceFiles.read(id, path, range, signal)

  const translationModels = async (): Promise<readonly TranslationModelGroup[]> => {
    const result = await ctx.remote.session.modelCatalog()
    if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
    return translationModelGroups(result.value)
  }

  const translateBatch = async (request: TranslationBatchSendRequest): Promise<void> => {
    // The projection index is the queue's only truth: a unit it lists as missing is sent even after an
    // earlier attempt, so a lost answer or a restarted Host never wedges a page forever.
    await ctx.sessions.using(sessionIdOf(request.sessionId), { source: 'betterQuotes' }, async (reference) => {
      const result = await reference.binding.session.prompt(
        [{ type: 'text', text: batchPromptText(request.translationId, request.units, request.languageLabel) }],
        'queue',
      )
      if (!result.ok) throw new Error(result.error.message)
    })
  }

  /**
   * Switch the model one translation engine session runs.
   *
   * The choice is the session's own: the Host records a `model/selection` event, and the translation
   * projection follows it, so the node keeps its identity and only the route it records moves. No rename
   * and no second session are involved, and a batch already sent keeps the model it was sent with.
   * @param request - the engine session and the provider/model route to select.
   */
  const selectTranslationModel = async (request: {
    readonly sessionId: string
    readonly provider: string
    readonly model: string
  }): Promise<void> => {
    const selected = await ctx.remote.session.selectModel({
      sessionId: sessionIdOf(request.sessionId),
      provider: request.provider,
      model: request.model,
    })
    if (!selected.ok) throw new Error(`${selected.error.code}: ${selected.error.message}`)
  }

  /**
   * Create the engine session one translation runs in, or reuse the session already recorded for the
   * same translation id.
   *
   * The engine is a plain session, not a quote-fork: no lineage envelope is sent, so the Host records no
   * edge and the session stays out of the document's tree — only its manifest and unit batches, which
   * the Host observer projects under `.better-quotes/translations/`.
   * @param request - document identity, the full unit plan, and the unit the first prompt translates.
   * @returns the engine session id, keyed for later units by the translation id.
   */
  const openTranslation = async (request: TranslationOpenRequest): Promise<{ childSessionId: string }> => {
    const first = request.units.find(unit => unit.id === request.firstUnitId)
    if (first === undefined) throw new Error(`translation ${request.translationId} plans no unit ${request.firstUnitId}`)
    const engineKey = `dsh-better-quotes:translation-engine:${request.translationId}`
    const existing = storageRead(engineKey)
    if (existing !== undefined) {
      // Reopening must not resend a unit blindly: the projection index tells the reading queue which
      // units are still missing.
      return { childSessionId: existing }
    }
    const root = readingRoot()
    const engineSessionId = await ctx.sessions.create(root === undefined ? {} : { cwd: root })
    const selected = await ctx.remote.session.selectModel({
      sessionId: engineSessionId,
      provider: request.provider,
      model: request.model,
    })
    if (!selected.ok) throw new Error(`${selected.error.code}: ${selected.error.message}`)
    const manifest: TranslationEngineManifest = {
      translationId: request.translationId,
      documentPath: request.documentPath,
      rootDocumentId: request.rootDocumentId,
      contentHash: request.contentHash,
      language: request.language,
      languageLabel: request.languageLabel,
      provider: request.provider,
      model: request.model,
      modelName: request.modelName,
      units: request.units.map(unit => {
        const { sourceText: _sourceText, ...entry } = unit
        return entry
      }),
    }
    const text = `${formatTranslationEnvelope(TRANSLATION_ENGINE_OPEN, TRANSLATION_ENGINE_CLOSE, manifest)}\n\n${batchPromptText(request.translationId, [first], request.languageLabel)}`
    await ctx.sessions.using(engineSessionId, { source: 'betterQuotes' }, async (reference) => {
      const result = await reference.binding.session.prompt([{ type: 'text', text }], 'queue')
      if (!result.ok) throw new Error(result.error.message)
      const renamed = await reference.binding.session.rename(`译文引擎 · ${request.languageLabel} · ${request.modelName}`)
      if (!renamed.ok) console.error('better-quotes: naming the translation engine failed', renamed.error)
    })
    storageWrite(engineKey, String(engineSessionId))
    void bridge?.source.reload()
    return { childSessionId: String(engineSessionId) }
  }

  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: READING_PANEL_ID,
    locale: INTERACTION_NS,
    store,
    // A session-scoped child is what makes the renderer hand this entry a `SessionProvider` seat: the
    // discussion needs one, because the reading panel itself is root-scoped and has no session binding.
    children: {
      [DISCUSSION_SLOT]: { kind: 'single', scope: 'session' },
      [TRANSLATION_SELECTION_SLOT]: { kind: 'single', scope: 'session' },
    },
    inject: (): ReadingViewInjected => ({
      ...sourcePinFace(),
      loadDocument: loadReading,
      closeDocument: close,
      openDroppedPath,
      pickDocument: () => { pickDocument?.() },
      confirmQuoteFork,
      confirmTranslationQuoteFork,
      highlightSupported: highlight.supported,
      paintHighlight: (range: Range | null) => { highlight.paint(range) },
      ...reads(),
      measure: measureReading,
      jumpToChild,
      openChild: jumpToChild,
      backToParent,
      discussChild,
      focusFragment,
      translationModels,
      openTranslation,
      translateBatch,
      selectTranslationModel,
      translationCatalog: async (rootDocumentId: string) => {
        const target = await translationReadTarget()
        return readTranslationCatalog(translationFileRead(target), target, rootDocumentId)
      },
      translationIndex: async (translationId: string) => {
        const target = await translationReadTarget()
        return readTranslationIndex(translationFileRead(target), target, translationId)
      },
      translationUnitBody: async (translationId: string, unitId: string) => {
        const target = await translationReadTarget()
        return readTranslationUnit(translationFileRead(target), target, translationId, unitId)
      },
      watchTranslation: (_translationId: string, onChange: () => void) => {
        const controller = new AbortController()
        void (async () => {
          // The engine writes the index only after it answers, and a watch on a path that does not exist
          // yet never sees it appear. The reader is told to read again on a short beat instead, until the
          // variant closes: one small file is reread, and a paragraph's body is fetched only while its
          // text is new.
          while (!controller.signal.aborted) {
            await new Promise(resolve => setTimeout(resolve, TRANSLATION_INDEX_BEAT_MS))
            if (controller.signal.aborted) return
            onChange()
          }
        })()
        return () => { controller.abort() }
      },
      hooks: { lineage, discussion, request: requests },
    }),
  }, ReadingView)), 'dsh-better-quotes: reading panel')

  ctx.effect(() => ctx.slots.inject(DISCUSSION_SLOT, () => ctx.slots.register({
    name: DISCUSSION_SLOT,
  }, EmbeddedDiscussion)), 'dsh-better-quotes: reading discussion')

  // The embedded Conversation has no composer overlay list, so the translation page seats the same
  // fragment observer directly; it measures against the bound translation session and creates its fork.
  ctx.effect(() => ctx.slots.inject(TRANSLATION_SELECTION_SLOT, () => ctx.slots.register({
    name: TRANSLATION_SELECTION_SLOT,
    locale: INTERACTION_NS,
    inject: (): SessionSelectionInjected => ({ confirmSessionFork }),
  }, SessionSelection)), 'dsh-better-quotes: translation fragment selection')

  // The sidebar's global panel row: the one entry that reaches the reading view with no session and no
  // address. The list id is the main panel key, so the row addresses this panel and the sidebar's own
  // click selects it; the entry declares no store and no session scope, because opening an empty reading
  // view needs neither. Every other entry names content, and content is read under the identity resolved
  // above rather than under a session the reader had to select first.
  ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: READING_PANEL_ID,
    order: 30,
    locale: INTERACTION_NS,
    label: () => t('reading.launcher'),
  }, ReadingLauncher)), 'dsh-better-quotes: reading launcher')

  // A completed Turn's file attachments, offered beside its own footer actions: the slot is an ordered
  // list a fresh id joins, and the shipped tail keeps every entry it already had.
  ctx.effect(() => ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
    name: 'conversation.chat.turnTail',
    id: 'better-quotes-attachment-entry',
    locale: INTERACTION_NS,
    inject: (): AttachmentEntryInjected => ({ openAttachment }),
  }, AttachmentEntry)), 'dsh-better-quotes: turn tail attachment entry')

  ctx.effect(() => ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
    name: 'conversation.input.overlay',
    id: 'better-quotes-session-fragment',
    locale: INTERACTION_NS,
    inject: (): SessionSelectionInjected => ({ confirmSessionFork }),
  }, SessionSelection)), 'dsh-better-quotes: session fragment selection')

  // The full-screen discussion's pin. A child session opened on its own wears it in the session header;
  // a session the bridge records no creation edge for renders nothing there.
  //
  // It joins the header's ordered action list, first in that list so it sits beside the title where the
  // pin's fragment identity belongs. The header's single-occupant cells are unavailable: lineage is the
  // subagent breadcrumb's, and a second registration in one cell throws during load, which takes the
  // whole plugin down with it. An action entry coexists with that breadcrumb instead.
  ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
    name: 'conversation.session.header.actions',
    id: 'better-quotes-source-pin',
    order: -20,
    locale: INTERACTION_NS,
    inject: (): SourcePinHeaderInjected => ({ ...sourcePinFace(), hooks: { lineage } }),
  }, SourcePinHeader)), 'dsh-better-quotes: source pin header')

  ctx.effect(() => ctx.slots.inject('sidebar.right.tab.files.actions', () => ctx.slots.register({
    name: 'sidebar.right.tab.files.actions',
    id: 'better-quotes-reading-entry',
    order: 5,
    locale: INTERACTION_NS,
    inject: (): DocumentEntryInjected => ({
      openReadingEntry: (path: string) => { request(path, true) },
    }),
  }, DocumentEntry)), 'dsh-better-quotes: file tree document entry')

  ctx.effect(() => ctx.shortcuts.register({
    id: READ_DOCUMENT_COMMAND,
    label: () => t('reading.command'),
    aliases: ['read document', 'reading view'],
    defaults: READ_DOCUMENT_DEFAULTS,
    regions: ['page'],
    modals: [],
    resolve: () => ({ status: 'handled', run: () => { request('', false) } }),
  }), 'dsh-better-quotes: reading command')

  // The URL leg of document acquisition. It opens the reading view and seeds the address input, exactly
  // as the file-tree entry seeds a path: pasting a URL and using this command reach the same submission,
  // so there is one acquisition entry rather than a URL panel beside it. Whether a URL can actually be
  // acquired is the web content source's answer, not this command's — a URL with no web source registered
  // is refused when it is loaded, and the command itself needs no session identity to open the view.
  ctx.effect(() => ctx.shortcuts.register({
    id: OPEN_URL_COMMAND,
    label: () => t('reading.commandOpenUrl'),
    aliases: ['open url', 'read url'],
    defaults: {},
    regions: ['page'],
    modals: [],
    resolve: () => ({ status: 'handled', run: () => { request('', true) } }),
  }), 'dsh-better-quotes: open url command')

  // The native dialog entry. The shortcut and its hidden input live and die together, so a cleared or
  // reloaded plugin leaves neither a binding nor an element behind.
  ctx.effect(() => {
    const picker = createDocumentPicker({
      openPath: (path: string) => { request(path, false) },
      // An unpickable file gets the reading view and its path input: the reader keeps a route to the
      // file, and no path is invented for one the shell could not name.
      reportUnpickable: () => { request('', false) },
    })
    pickDocument = () => { picker.pick() }
    const disposeShortcut = ctx.shortcuts.register({
      id: OPEN_ANY_FILE_COMMAND,
      label: () => t('reading.commandOpenAny'),
      aliases: ['open any file', 'open local file'],
      // Primary+Shift+O, not the Primary+O a file dialog usually takes: the shortcut registry throws on
      // overlapping defaults per profile, and dsh's `workspace.add` already binds Primary+O on Desktop.
      // Web profiles stay unbound: only Desktop exposes the host-path bridge the dialog needs.
      defaults: {
        'desktop:macos': { code: 'KeyO', modifiers: ['primary', 'shift'] },
        'desktop:windows': { code: 'KeyO', modifiers: ['primary', 'shift'] },
        'desktop:linux': { code: 'KeyO', modifiers: ['primary', 'shift'] },
      },
      regions: ['page'],
      modals: [],
      resolve: () => {
        if (hostPathBridge() === undefined) return { status: 'blocked', reason: t('reading.commandOpenAnyBlocked') }
        return { status: 'handled', run: () => { picker.pick() } }
      },
    })
    return () => {
      disposeShortcut()
      picker.dispose()
      pickDocument = undefined
    }
  }, 'dsh-better-quotes: open any file command')

  ctx.effect(() => ctx.sidebarRightTabs.register({
    id: LINEAGE_TAB_ID,
    kind: LINEAGE_TAB_ID,
    title: () => t('lineage.title'),
    guide: [{
      id: 'lineage',
      order: 20,
      title: () => t('lineage.title'),
      description: () => t('lineage.description'),
    }],
  }), 'dsh-better-quotes: lineage tab type')

  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab',
    key: LINEAGE_TAB_ID,
    locale: INTERACTION_NS,
    inject: (): LineageTabInjected => ({
      ...reads(),
      jumpToChild,
      backToParent,
      hooks: { lineage },
      locateChild: (childSessionId: string) => {
        const anchor = reads().parentOf(childSessionId)?.anchor
        if (anchor !== undefined && 'messageId' in anchor) locateMessage(anchor.messageId)
      },
    }),
  }, LineageTab)), 'dsh-better-quotes: lineage tab')

  ctx.effect(() => ctx.uiConversation.userText.register(createQuoteForkSourceRule(t)), 'dsh-better-quotes: quote-fork rule')
  ctx.effect(() => ctx.slots.inject('conversation.user.text.node', () => ctx.slots.register({
    name: 'conversation.user.text.node',
    key: QUOTE_FORK_RULE_ID,
    locale: INTERACTION_NS,
    inject: (): QuoteForkSourceInjected => ({
      openDocument: (path: string) => { request(path, false) },
      openSession: (id: string) => { ctx.uiWorkspace.openSession(sessionIdOf(id)) },
    }),
  }, QuoteForkSource)), 'dsh-better-quotes: quote-fork card')
}

/** One measured DOM rectangle as the row model's box, or undefined when it has no area. */
function boxOf(rect: DOMRect): { top: number; left: number; bottom: number; right: number } | undefined {
  const box = { top: rect.top, left: rect.left, bottom: rect.bottom, right: rect.right }
  return box.bottom > box.top || box.right > box.left ? box : undefined
}
