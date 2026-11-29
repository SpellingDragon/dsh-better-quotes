/**
 * Reading view: the center panel that shows one document, takes fragment selections from it, and shows
 * the quote-forks of whatever is in view beside it.
 *
 * The panel replaces the whole center column while it is open, so it carries its own one-row header
 * (title, PDF controls, overflow menu, back-to-conversation) and its own scrolling surface. Dropping a
 * file onto it opens that file: the payload is resolved to a path by `drop-path`, and a drop that names
 * no path is ignored rather than addressed. Its right split is an internal column rather than the global
 * right Sidebar: the framework hides that column while a center panel is selected, so writing into it
 * here would be a promise the layout cannot keep. That split holds the document's relationship tree over
 * the focused fragment's embedded discussion, so the document stays visible while a child session is
 * being read; the marginalia markers beside the document are its spatial counterpart, and the embedded
 * discussion pins the fragment it is about above its transcript.
 *
 * The panel owns every store write about its document — the load it starts, its commit or failure, and
 * the focused fragment — because a store's actions are its only mutation API
 * and they reach this component, not the registration that selected it. The apply world reads pages,
 * retains the embedded child, and answers questions.
 *
 * Two text bases stay apart (D7/A1). What the reader selected is measured in the rendered projection and
 * anchors are captured over that projection; the document's identity hash covers the source text and is
 * computed where the source was read.
 * @module src/client/reading/ReadingView
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { MarkdownText, Toast, type MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  HostObservable,
  InjectFace,
  PropsLocale,
  PropsRenderSlots,
  PropsRuntime,
  PropsStore,
} from '@deepseek-ai/dsh-client-ui-slots'
import type { PdfContentPage } from '../pdf/pdf-content.ts'
import { PdfPages, type InPlaceSource } from '../pdf/PdfPages.tsx'
import { PdfToolbar } from '../pdf/PdfToolbar.tsx'
import { usePdfReader, type PdfReader } from '../pdf/use-pdf-reader.ts'
import { pageOffsets } from '../pdf/page-blocks.ts'
import {
  contentAddressText,
  contentRootId,
  parseContentAddress,
  type ContentAddress,
} from '../content-source/content-address.ts'
import type { ContentFormat } from '../content-source/content-source.ts'
import { documentName } from '../document-title.ts'
import type { FragmentAnchorCandidate, LineagePanelInjected } from '../panel/LineagePanel.tsx'
import { lineageTree, type LineageTreeNode, type TranslationTreeEntry } from '../panel/lineage-tree.ts'
import { ReadingHeader, type ReadingLayer, type ReadingTranslationStatus } from './ReadingHeader.tsx'
import { INTERACTION_NS } from '../locales.interaction.ts'
import { observeSelection } from '../selection/observe-selection.ts'
import {
  observeTranslationSelection,
} from '../selection/observe-translation-selection.ts'
import type { FragmentRange } from '../selection/range-text.ts'
import { clampPopupPosition, type PopupPosition } from '../selection/popup-position.ts'
import { SelectionPopup } from '../selection/SelectionPopup.tsx'
import type { SourcePinInjected } from '../selection/SourcePin.tsx'
import { textRange } from '../selection/text-range.ts'
import { DiscussionPane, DISCUSSION_SLOT, TRANSLATION_SELECTION_SLOT } from './DiscussionPane.tsx'
import { TranslatedPages } from './TranslatedPages.tsx'
import {
  restoreTranslationScrollAnchor,
  scrollTranslationToLocation,
  translationScrollAnchor,
  type TranslationScrollAnchor,
} from './translation-scroll.ts'
import type { TranslationCatalog, TranslationFailure, TranslationIndex, TranslationUnitBody } from '../../lineage/translation.ts'
import { translationIdOf, translationTextHash } from '../../lineage/translation.ts'
import { TranslationDialog } from './TranslationDialog.tsx'
import {
  planPdfDocumentUnits,
  planPdfUnits,
  planTextUnits,
  translationModelOptions,
  type TranslationBatchSendRequest,
  type TranslationLanguage,
  type TranslationModelGroup,
  type TranslationOpenRequest,
  type TranslationPlannedUnit,
} from './translation.ts'
import { packTranslationBatches } from './translation-queue.ts'
import type { ReadingDiscussion } from './discussion.ts'
import { droppedPath, dropsPath } from './drop-path.ts'
import { marginaliaMarkers, type MarginaliaMarker } from './marginalia-model.ts'
import { Marginalia } from './Marginalia.tsx'
import type { ReadingLoadFailure, ReadingLoadState, ReadingLocation, ReadingStoreHandle } from './reading-store.ts'
import type { DocumentRequest } from './request.ts'

/** `main` slot key of the reading view; distinct from every other center-panel owner. */
export const READING_PANEL_ID = 'better-quotes-reading' as MainPanelId

/**
 * Batches the auto-fill queue keeps in flight at once. Two spreads a page over two calls while the
 * reader waits; a third is the accepted upper bound, and two stays the default because model cost and
 * rate limits grow with every concurrent call.
 */
const TRANSLATION_MAX_IN_FLIGHT = 2

/** Most units one batch asks for: enough context for adjacent paragraphs, few enough to answer whole. */
const TRANSLATION_MAX_UNITS_PER_BATCH = 6

/** Source characters one batch may ask for; 3–4k is the context/cost balance the plan fixed. */
const TRANSLATION_MAX_CHARS_PER_BATCH = 4000

/** Attempts one unit may spend before the queue leaves it to the reader instead of asking again. */
const TRANSLATION_MAX_ATTEMPTS = 3

/** Whether a recorded engine failure is a quota stop, which repeating immediately cannot fix. */
function isQuotaFailure(failure: { readonly message: string; readonly code?: string | undefined }): boolean {
  return failure.code === 'QUOTA' || /quota|429|usage limit/i.test(failure.message)
}

/** The fragment popup's width, as its stylesheet declares it. */
const SELECTION_POPUP_WIDTH = 320

/**
 * The popup's height, as the tallest content it renders: the layer the fragment came from, a quoted
 * paragraph at the 6em cap, the question input, and the action row. The clamp only needs the box to decide
 * whether the popup fits under the fragment, so the bound is deliberately generous.
 */
const SELECTION_POPUP_HEIGHT = 200

/** One dispatched batch: the units it asked for and what the queue still owes it. */
interface TranslationInFlightBatch {
  /** Units the batch covers; none of them packs again until the batch is dropped. */
  readonly unitIds: readonly string[]
  /** Index read the batch was packed from; a newer read is what can settle it. */
  readonly indexAtDispatch: object
  /** When the batch was dispatched; the reader's wait for it is measured from here. */
  readonly startedAt: number
  /** Whether the request is over; a settled batch no longer holds a concurrency slot. */
  settled: boolean
  /** Whether the request rejected: no answer will land, so its units return at once. */
  failed: boolean
}

/** One content acquired, with the identity facts the panel commits. */
export interface LoadedReadingDocument {
  /** Session whose workspace root resolved a relative path. */
  readonly sessionId: SessionId
  /** Address in the spelling the request used. */
  readonly path: string
  /** Complete source text: the file's lines, a PDF's extracted page text, or a page's text. */
  readonly text: string
  /** Version its pages agreed on. */
  readonly version: string
  /** `contentHash` of the source text, never of the rendered projection (D7/A1). */
  readonly contentHash: string
  /** Host-resolved absolute path; the document identity whatever spelling the request used. */
  readonly absolutePath?: string
  /** Format the content source produced; the body renders from it. */
  readonly format: ContentFormat
  /** PDF pages, present only when the content is a PDF. */
  readonly pages?: readonly PdfContentPage[]
}

/** One quote-fork requested from a rendered fragment. */
export interface QuoteForkRequest {
  /** Document the fragment was selected in. */
  readonly documentPath: string
  /** Rendered projection the fragment was measured in; anchors are captured over it, never over source. */
  readonly renderedText: string
  /** Committed source text the document identity hash covers; never the rendered projection (D7). */
  readonly sourceText: string
  /** Inclusive character offset of the fragment in `renderedText`. */
  readonly start: number
  /** Exclusive character offset of the fragment in `renderedText`. */
  readonly end: number
  /** Question drafted with the quote; empty quotes the fragment without one. */
  readonly question: string
}

/** One fragment the reader focused, addressed by the node whose quote-forks it belongs to. */
export interface FragmentFocus {
  /** Node whose quote-forks are being focused: the reading view's current node. */
  readonly nodeId: string
  /** Quoted text of the fragment, verbatim from the source. */
  readonly quote: string
  /** Character offset recorded when the anchor was captured. */
  readonly offsetHint: number
}

/** One quote-fork requested from a fragment of the translated body. */
export interface TranslationQuoteForkRequest {
  /** Translation node the fragment was selected in. */
  readonly translationId: string
  /** Unit the fragment lies inside. */
  readonly unitId: string
  /** Hash of that unit's translated text when the fragment was selected. */
  readonly unitTextHash: string
  /** Engine session whose answer produced the unit's text; the quote's source. */
  readonly engineSessionId: string
  /** Durable locator of that answer: its message id and log position. */
  readonly messageId: string
  readonly seq: number
  /** Document tree key the child's parent chain starts at; the document root, never the engine session. */
  readonly rootDocumentId: string
  /** Quoted fragment text, verbatim from the translated flow. */
  readonly quote: string
  /** Inclusive character offset of the fragment inside its unit. */
  readonly start: number
  /** Exclusive character offset of the fragment inside its unit. */
  readonly end: number
  /** Question drafted with the quote; empty quotes the fragment without one. */
  readonly question: string
}

/** Business face the reading panel is registered with. */
export interface ReadingViewInjected extends LineagePanelInjected, SourcePinInjected {
  /**
   * Ask the panel to open one content address.
   * @param address - a local path or a URL, as the entry spelled it.
   */
  openDocument(address: string): void
  /**
   * Acquire one content address through its registered content source.
   * @param address - a local path or a URL, as the entry spelled it.
   * @param signal - cancellation; a cancelled acquisition publishes nothing.
   * @returns the complete content with its format, version, and source hash.
   */
  loadDocument(address: string, signal?: AbortSignal): Promise<LoadedReadingDocument>
  /** Return the center column to the conversation. */
  closeDocument(): void
  /** Open the shell's native file picker (a Finder-style dialog) to choose a document to read. */
  pickDocument(): void
  /**
   * Open the document a dropped payload carried.
   * @param path - absolute path resolved from the drop; the drop names no document without one.
   */
  openDroppedPath(path: string): void
  /**
   * Create the quote-fork from the current fragment and question.
   * @param request - the fragment, the projection it was measured in, and the drafted question.
   * @returns the child session; a failure rejects with a reported cause and keeps the drafts.
   */
  confirmQuoteFork(request: QuoteForkRequest): Promise<{ childSessionId: string }>
  /**
   * Create the quote-fork a fragment of a translated unit opens, under that translation node.
   * @param request - the translation, the unit and its body hash, the engine answer, and the fragment.
   * @returns the child session; the reader stays on the translated page.
   */
  confirmTranslationQuoteFork(request: TranslationQuoteForkRequest): Promise<{ childSessionId: string }>
  /**
   * Enter one quote-fork child and reveal its lineage tab.
   * @param childSessionId - child the toast or the tree chose.
   */
  openChild(childSessionId: string): void
  /** Whether this browser paints fragment selections; false is reported to the reader. */
  readonly highlightSupported: boolean
  /**
   * Paint this plugin's fragment highlight.
   * @param range - range to paint, or null to drop the mark.
   */
  paintHighlight(range: Range | null): void
  /**
   * Embed one child's discussion beside the document.
   * @param childSessionId - quote-fork child whose discussion is embedded.
   */
  discussChild(childSessionId: string): void
  /**
   * Focus one fragment: embed its newest quote-fork child, or clear the discussion when it has none.
   * @param focus - the reading view's current node and the focused fragment quote.
   */
  focusFragment(focus: FragmentFocus): void
  /**
   * Read the model catalog the translation dialog offers.
   * @returns provider groups with their selectable models.
   */
  translationModels(): Promise<readonly TranslationModelGroup[]>
  /**
   * Create the engine session one translation runs in, or reuse the session already recorded for the
   * same translation id.
   * @param request - document identity, the full unit plan, and the unit the first prompt translates.
   * @returns the engine child session.
   */
  openTranslation(request: TranslationOpenRequest): Promise<{ childSessionId: string }>
  /**
   * Send one batch of units to an existing translation engine; a unit already ready is never asked for.
   * @param request - engine session, translation identity, the planned units, and target language.
   */
  translateBatch(request: TranslationBatchSendRequest): Promise<void>
  /**
   * Switch the model one translation engine session runs; a batch already sent keeps the route it was
   * sent with, and the next batch uses the chosen one.
   * @param request - the engine session and the provider/model route to select.
   */
  selectTranslationModel(request: {
    readonly sessionId: string
    readonly provider: string
    readonly model: string
  }): Promise<void>
  /**
   * Read one document's translation catalog; undefined when the document has no translation node.
   * @param rootDocumentId - document tree key.
   */
  translationCatalog(rootDocumentId: string): Promise<TranslationCatalog | undefined>
  /**
   * Read one translation node's unit plan.
   * @param translationId - translation node identity.
   */
  translationIndex(translationId: string): Promise<TranslationIndex | undefined>
  /**
   * Read one unit's translated body; undefined while the unit has no translation yet.
   * @param translationId - translation node identity.
   * @param unitId - unit identity.
   */
  translationUnitBody(translationId: string, unitId: string): Promise<TranslationUnitBody | undefined>
  /**
   * Observe one translation node's index file; the callback fires after the Host rewrites it.
   * @param translationId - translation node identity.
   * @param onChange - called after a change frame.
   * @returns disposer that stops observing.
   */
  watchTranslation(translationId: string, onChange: () => void): () => void
  hooks: LineagePanelInjected['hooks'] & {
    /** The discussion the apply world retains and embeds. */
    discussion: HostObservable<ReadingDiscussion | undefined>
    /** The content the registration asked for, if any; consumed once by key. */
    request: HostObservable<DocumentRequest | undefined>
  }
}

/** Props of the reading panel registration. */
export type ReadingViewProps =
  & PropsRuntime<'main', typeof READING_PANEL_ID>
  & PropsRenderSlots<typeof DISCUSSION_SLOT | typeof TRANSLATION_SELECTION_SLOT>
  & PropsStore<ReadingStoreHandle>
  & InjectFace<ReadingViewInjected>
  & PropsLocale<typeof INTERACTION_NS>

/** What a document with no lineage in view derives: no rows and no margin markers. */
const NO_MARKERS: readonly MarginaliaMarker[] = []

/**
 * The layout key a recorded reading page is put back against.
 *
 * The page cards take their display size from the reading column's width and their own height from the
 * first page raster, so the key changes when either lands.
 * @param reader - the page reader whose layout the cards follow.
 * @returns the key; equality means the cards have not been re-measured.
 */
export function readingGeometryKey(reader: Pick<PdfReader, 'fitWidth' | 'pageSize'>): string {
  return `${String(reader.fitWidth)}:${reader.pageSize === undefined ? '-' : `${String(reader.pageSize.width)}x${String(reader.pageSize.height)}`}`
}

/**
 * Whether the recorded reading page has to be put back now.
 *
 * A page is put back when the cards mount and whenever the layout key changes after that: a position
 * measured against one layout is displaced by the next, so every step re-applies the recorded page.
 * @param applied - the key the page was last put back against, or undefined when it never was.
 * @param key - the cards' current layout key.
 * @param mounted - whether this run is the cards' mount.
 * @returns whether to put the recorded page back.
 */
export function restoresGeometry(applied: string | undefined, key: string, mounted: boolean): boolean {
  return mounted || applied !== key
}

/**
 * Render the reading view.
 * @param props - store reads and writes, framework hooks, the inject face, and copy.
 * @returns the panel; a failed read and an unsupported highlight API are reported in place.
 */
export function ReadingView(props: ReadingViewProps): ReactNode {
  const {
    useStore, actions, useSessions, openDocument, loadDocument, closeDocument, openDroppedPath,
    pickDocument, confirmQuoteFork, confirmTranslationQuoteFork, openChild, highlightSupported,
    paintHighlight, childrenOf, treeOf,
    parentOf, measure, jumpToChild, discussChild, focusFragment, sourcePin, locateSource,
    openSession, openMindmap, translationModels, openTranslation, translateBatch,
    selectTranslationModel,
    translationCatalog, translationIndex, translationUnitBody, watchTranslation,
    SessionProvider, renderSlot, t,
  } = props
  // The request and bridge are registrant-owned live state, so they arrive through the `hooks`
  // compartment; the inject face is a snapshot and carries no changing value.
  const request = props.useRequest(value => value)
  const lineageState = props.useLineage(value => value)
  const address = useStore(state => state.address)
  const load = useStore(state => state.load)
  const selection = useStore(state => state.selection)
  const question = useStore(state => state.question)
  const focused = useStore(state => state.focusedFragment)
  const variant = useStore(state => state.variant)
  const location = useStore(state => state.location)
  const [translationEntries, setTranslationEntries] = useState<readonly TranslationTreeEntry[] | undefined>(undefined)
  const [translationSnapshot, setTranslationSnapshot] = useState<{
    readonly translationId: string
    readonly index: TranslationIndex
    readonly bodies: ReadonlyMap<string, string>
  } | undefined>(undefined)
  // A variant switch is visible in the same render as the store write. The previous translation's data
  // must not render under the new id while its index is still being read, or the queue can dispatch it again.
  const translationData = translationSnapshot?.translationId === variant?.translationId ? translationSnapshot : undefined
  const [translationError, setTranslationError] = useState<string | undefined>(undefined)
  const [translationRevision, setTranslationRevision] = useState(0)
  const [translationPausedState, setTranslationPausedState] = useState<{
    readonly translationId: string
    readonly paused: boolean
  } | undefined>(undefined)
  // The queue's bookkeeping is a ref: packing reads it every pass, and only `queueTick` — bumped when a
  // batch is sent or settles — makes that read happen again.
  const translationInFlight = useRef<TranslationInFlightBatch[]>([])
  const translationAttempts = useRef<Map<string, number>>(new Map())
  /** Instant of the engine failure the queue already paused for; a manual resume is not overridden. */
  const autoPausedFailure = useRef<string | undefined>(undefined)
  const [queueTick, setQueueTick] = useState(0)
  // How long the last batch took to answer. A still progress counter cannot tell a slow batch from a
  // stuck one, so the header reports the wait since the last answer instead.
  const [translationLastResponseMs, setTranslationLastResponseMs] = useState<number | undefined>(undefined)
  const translationScroll = useRef<TranslationScrollAnchor | undefined>(undefined)
  // The flow is placed at the recorded location on the first paint that has a unit to reveal; a later
  // reread of the index belongs to the anchor the reader is tracking, not to where the layer opened.
  const translationPlaced = useRef(false)
  // The scroll handler and the flow's layout effect read the location without re-running on every move,
  // so the current value reaches them through this mirror.
  const locationRef = useRef(location)
  locationRef.current = location
  // Batch completions belong to the translation that dispatched them, never to a layer opened meanwhile.
  const variantRef = useRef(variant)
  variantRef.current = variant
  // The model the reader just chose, shown before the Host writes the new route into the index.
  const [modelOverrideState, setModelOverrideState] = useState<{
    readonly translationId: string
    readonly key: string
  } | undefined>(undefined)
  const translationPaused = translationPausedState !== undefined
    && translationPausedState.translationId === variant?.translationId
    ? translationPausedState.paused
    : false
  const modelOverride = modelOverrideState !== undefined
    && modelOverrideState.translationId === variant?.translationId
    ? modelOverrideState.key
    : undefined
  const setTranslationPaused = (paused: boolean): void => {
    const translationId = variantRef.current?.translationId
    if (translationId !== undefined) setTranslationPausedState({ translationId, paused })
  }
  const setModelOverride = (key: string | undefined): void => {
    const translationId = variantRef.current?.translationId
    setModelOverrideState(translationId === undefined || key === undefined ? undefined : { translationId, key })
  }
  const discussion = props.useDiscussion(value => value)
  const summaries = useSessions(state => state.byId)
  const [scrollRevision, setScrollRevision] = useState(0)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  // Where the quote popup opens. It is measured, not derived: only the browser knows where the fragment
  // it quotes ended up on screen.
  const [popupPosition, setPopupPosition] = useState<PopupPosition | undefined>(undefined)
  // Whether the reader's last drag inside the translated flow spanned two paragraphs. The notice it
  // raises is dropped by the next quotable selection or by cancelling, never carried as a draft.
  const [crossUnitSelection, setCrossUnitSelection] = useState(false)
  const [toast, setToast] = useState<{
    readonly key: number
    readonly quote: string
    readonly childSessionId: string
    /** Whether the settled quote came from a translation, so its action returns to the original. */
    readonly fromTranslation: boolean
  } | undefined>(undefined)
  const toastKey = useRef(0)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const readingRef = useRef<HTMLDivElement | null>(null)
  const dragCleanup = useRef<(() => void) | undefined>(undefined)
  // The split width is reading-view state, like the open document: dsh layout state resets on reload,
  // so this preference does too. Percent survives a window resize; the CSS min/max clamp the pixels.
  const [detailWidth, setDetailWidth] = useState(47)
  const clampDetailWidth = (percent: number): number => {
    const width = readingRef.current?.getBoundingClientRect().width ?? 0
    if (width <= 0) return Math.min(70, Math.max(20, percent))
    const min = Math.min(70, (320 / width) * 100)
    const max = Math.max(min, Math.min(70, ((width - 400) / width) * 100))
    return Math.min(max, Math.max(min, percent))
  }
  const resizeDetailBy = (delta: number): void => {
    setDetailWidth(current => clampDetailWidth(current + delta))
  }
  const startDetailResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const width = readingRef.current?.getBoundingClientRect().width ?? 0
    if (width <= 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const move = (moveEvent: PointerEvent): void => {
      const rect = readingRef.current?.getBoundingClientRect()
      if (rect === undefined || rect.width <= 0) return
      setDetailWidth(clampDetailWidth(((rect.right - moveEvent.clientX) / rect.width) * 100))
    }
    const stop = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      dragCleanup.current = undefined
    }
    dragCleanup.current?.()
    dragCleanup.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }
  useEffect(() => () => { dragCleanup.current?.() }, [])
  const consumed = useRef<number | undefined>(undefined)
  // The load effect reads copy through a ref so a locale change (a new `t` identity) does not abort an
  // in-flight load and leave the view stuck loading; only a new request or unmount cancels it.
  const tRef = useRef(t)
  tRef.current = t
  // The unit plan and bodies the translated body renders. The selection observer measures against what
  // is on screen and needs the body hash of the unit it selected in, so a settled unit reaching the panel
  // must not re-arm that observer: the reader's draft would be dropped by a batch landing mid-selection.
  const translationDataRef = useRef(translationData)
  translationDataRef.current = translationData
  /** Bodies already read, keyed by unit and validated by the index's text hash; a revision only reads new ones. */
  const translationBodyCache = useRef<Map<string, { readonly text: string; readonly hash: string }>>(new Map())
  /**
   * The unit a translated fragment lies in: its identity, the offsets inside that unit, and the body hash
   * it was measured against.
   *
   * The store holds the flow offsets the popup and the highlight use; this mirror is what the quote's
   * anchor is made of, and it is what a re-translated body is compared against before a child is created.
   */
  const translationSelection = useRef<{
    readonly unitId: string
    readonly start: number
    readonly end: number
    readonly text: string
    readonly unitTextHash: string
  } | undefined>(undefined)
  // Which layer the draft on screen came from: a selection inside one drawn unit quotes the translation,
  // and a selection of the source text the layer kept quotes the document.
  const [selectionLayer, setSelectionLayer] = useState<'original' | 'translation' | undefined>(undefined)
  /**
   * The fragment the draft on screen belongs to: the token a settlement is bound to.
   *
   * The store holds the draft, but only a render can read it back, so this mirror is written in the same
   * step as every write to that selection. A fork therefore settles on the fragment it was confirmed
   * for: a fragment selected while it was in flight keeps its own quote and question and never inherits
   * that attempt's failure. A fragment re-measured by the pointer or key release is the same draft, so
   * it keeps the identity an attempt in flight is bound to.
   */
  const draftFragment = useRef<FragmentRange | undefined>(undefined)
  /** The cancel gesture of the current render; the Escape listener is armed once per draft and reads it. */
  const cancelRef = useRef<() => void>(() => {})

  const labels = useMemo<MarkdownLabels>(() => ({
    code: { copyLabel: t('reading.markdown.copy'), copiedLabel: t('reading.markdown.copied') },
    footnotes: t('reading.markdown.footnotes'),
  }), [t])

  useEffect(() => {
    if (request === undefined || consumed.current === request.key) return
    consumed.current = request.key
    setTranslationError(undefined)
    const controller = new AbortController()
    // A seed names where the reader should start editing, not content to page: a file-tree directory or
    // the URL command's empty prompt opens the header's address entry and issues no read. An earlier
    // load's abort must not leave the view reporting progress for an address it no longer owns.
    if (request.seed) {
      actions.settleInterruptedLoad()
      return () => { controller.abort() }
    }
    // An entry that opens the reading view without naming content leaves the view idle: there is no
    // address to refuse, and a failure notice would claim one was tried.
    if (request.path.trim() === '') {
      actions.settleInterruptedLoad()
      return () => { controller.abort() }
    }
    const address = addressOf(request.path)
    if (address === undefined) {
      actions.failLoad({
        code: 'unsupported-address',
        message: tRef.current('reading.unsupportedAddress', { address: request.path }),
      })
      return () => { controller.abort() }
    }
    actions.beginLoad({
      address,
      sessionId: SessionId(''),
      rootDocumentId: contentRootId(address),
    })
    void loadDocument(request.path, controller.signal).then(
      (document) => {
        if (controller.signal.aborted) return
        // The Host-resolved absolute path is the document's identity: a relative spelling would key a
        // different tree than the fork records and the source pin reopens, splitting one file's lineage.
        const resolved = document.absolutePath !== undefined && address.kind === 'document'
          ? { kind: 'document' as const, path: document.absolutePath }
          : address
        actions.beginLoad({
          address: resolved,
          sessionId: document.sessionId,
          rootDocumentId: contentRootId(resolved),
        })
        actions.commitDocument({
          text: document.text,
          version: document.version,
          contentHash: document.contentHash,
          format: document.format,
          ...(document.pages === undefined ? {} : { pages: document.pages }),
        })
      },
      (cause: unknown) => {
        if (controller.signal.aborted) return
        actions.failLoad({
          code: codeOf(cause),
          message: cause instanceof Error ? cause.message : String(cause),
        })
      },
    )
    return () => { controller.abort() }
  }, [actions, loadDocument, request])

  const nodeId = address === undefined ? undefined : String(address.rootDocumentId)
  const text = load.kind === 'ready' ? load.text : ''
  const pdfPages = load.kind === 'ready' && load.format === 'pdf' ? load.pages : undefined
  // The PDF reader holds the open document for as long as these pages are shown, and shares its zoom,
  // page, and text-layer state with the toolbar rendered outside the measured body.
  // The variant is a view over the committed document: the index must name the same content hash, or
  // the reader is looking at a translation of a document that no longer exists — reported and reverted
  // to the original rather than rendered beside mismatched text.
  useEffect(() => {
    if (variant === undefined || load.kind !== 'ready') {
      setTranslationSnapshot(undefined)
      setModelOverride(undefined)
      setTranslationLastResponseMs(undefined)
      return
    }
    // A rejection keeps its report until another translation is opened or another document loads;
    // clearing it here would erase the notice in the same commit that reverts the variant.
    setTranslationError(undefined)
    let cancelled = false
    void translationIndex(variant.translationId).then(async (index) => {
      if (cancelled) return
      // The engine writes the index only once it answers; the watch retries this read when it appears.
      if (index === undefined) return
      if (index.contentHash !== load.contentHash) {
        setTranslationError(t('translation.hashMismatch'))
        actions.openOriginal()
        return
      }
      const bodies = new Map<string, string>()
      const nextCache = new Map<string, { readonly text: string; readonly hash: string }>()
      for (const unit of index.units) {
        if (unit.status !== 'ready' || unit.textHash === undefined) continue
        const hit = translationBodyCache.current.get(unit.id)
        if (hit !== undefined && hit.hash === unit.textHash) {
          bodies.set(unit.id, hit.text)
          nextCache.set(unit.id, hit)
          continue
        }
        const body = await translationUnitBody(variant.translationId, unit.id)
        if (cancelled) return
        if (body !== undefined) {
          bodies.set(unit.id, body.text)
          nextCache.set(unit.id, { text: body.text, hash: unit.textHash })
        }
      }
      if (!cancelled) {
        translationBodyCache.current = nextCache
        const failure = index.lastError
        if (failure !== undefined && isQuotaFailure(failure) && autoPausedFailure.current !== failure.updatedAt) {
          autoPausedFailure.current = failure.updatedAt
          setTranslationPaused(true)
        }
        setTranslationSnapshot({ translationId: variant.translationId, index, bodies })
        // The Host records a model switch in the index itself; once it names the chosen route the
        // optimistic one has nothing left to show.
        setModelOverrideState(current => current?.translationId === variant.translationId
          && current.key === modelKeyOf(index) ? undefined : current)
      }
    }).catch((cause: unknown) => {
      if (!cancelled) setTranslationError(cause instanceof Error ? cause.message : String(cause))
    })
    return () => { cancelled = true }
  }, [variant, load, translationIndex, translationUnitBody, t, actions, translationRevision])

  // The index file is the queue's completion signal: the Host rewrites it when a unit settles, so a
  // revision bump rereads the plan and lets the scheduler take the next missing units.
  useEffect(() => {
    if (variant === undefined) return
    // Another translation's units were never this queue's; its attempts, slots, and last response start
    // empty.
    translationInFlight.current = []
    translationAttempts.current = new Map()
    setTranslationLastResponseMs(undefined)
    return watchTranslation(variant.translationId, () => setTranslationRevision(current => current + 1))
  }, [variant, watchTranslation])

  // The catalog names the document's translation nodes; it rereads whenever the bridge rereads, so a
  // translation created or advanced elsewhere reaches the tree on the next refresh.
  useEffect(() => {
    if (address === undefined) {
      setTranslationEntries(undefined)
      return
    }
    let cancelled = false
    void translationCatalog(String(address.rootDocumentId)).then((catalog) => {
      if (cancelled) return
      setTranslationEntries(catalog === undefined
        ? []
        : catalog.translations.map(entry => ({
          translationId: entry.translationId,
          language: entry.language,
          // The layer is identified by its language alone: the model is a session property the reader may
          // change without creating a second layer, so it never becomes part of the row's identity.
          title: t('translation.layerRow', { language: entry.languageLabel }),
          state: entry.state,
          ready: entry.ready,
          total: entry.total,
          ...(entry.unitHashes === undefined ? {} : { unitHashes: entry.unitHashes }),
        })))
    }).catch((cause: unknown) => {
      if (!cancelled) console.error('better-quotes: reading the translation catalog failed', cause)
    })
    return () => { cancelled = true }
  }, [address, lineageState, translationCatalog, t])

  // The translation the layer switch opens: the catalog's first entry is the document's own layer, and until
  // one exists the switch asks for one. The tree lists that same entry on this layer, so a row and the
  // switch never disagree about which layer the document has.
  const translationEntry = translationEntries?.[0]

  // The original layer reports the translation's standing without opening it: progress, the paragraphs the
  // queue gave up on, and why its last batch failed all come from the same index the translation layer
  // reads, so a failure reaches the reader on the layer they are already on (invariant 5). A catalog that
  // lists no translation, or a translation layer already open, owes this read nothing.
  const [standing, setStanding] = useState<{
    readonly ready: number
    readonly total: number
    readonly failed: number
    readonly failureReason: string | undefined
  } | undefined>(undefined)
  useEffect(() => {
    if (variant !== undefined || translationEntry === undefined) {
      setStanding(undefined)
      return
    }
    let cancelled = false
    void translationIndex(translationEntry.translationId).then((index) => {
      if (cancelled) return
      if (index === undefined) {
        setStanding(undefined)
        return
      }
      setStanding({
        ready: index.units.filter(unit => unit.status === 'ready').length,
        total: index.units.length,
        failed: index.units.filter(unit => unit.status === 'failed').length,
        failureReason: failureReasonOf(index.lastError, tRef.current),
      })
    }).catch((cause: unknown) => {
      // The catalog already answered with progress; an unread index only costs the failure count.
      if (!cancelled) console.error('better-quotes: reading the translation standing failed', cause)
    })
    return () => { cancelled = true }
    // A catalog reread is a settlement the original layer must see, so the entries, not the entry, key it.
  }, [translationEntries, translationIndex, variant])

  const pdfReader = usePdfReader({ pages: pdfPages, bodyRef, selectionActive: selection !== undefined })

  // A PDF's translation is drawn over the pages themselves — the same cards, each paragraph replaced where it
  // sits. A text document has no page geometry, so its translation keeps the reflowed projection.
  const inPlaceActive = variant !== undefined && load.kind === 'ready' && load.format === 'pdf' && pdfReader !== undefined
  const inPlaceSource = useMemo<InPlaceSource | undefined>(() => {
    if (!inPlaceActive || variant === undefined || load.kind !== 'ready' || load.pages === undefined) return undefined
    const index = translationData?.index
    if (index === undefined) return undefined
    const bodies = translationData?.bodies
    const offsets = pageOffsets(load.pages.map(page => ({ text: page.kind === 'text' ? page.text : '' })))
    const unitsOfPage = (pageNumber: number): typeof index.units => index.units.filter(unit => unit.page === pageNumber)
    return {
      unitsOf: (pageNumber) => unitsOfPage(pageNumber).map(unit => ({
        id: unit.id,
        status: unit.status === 'ready' && bodies?.get(unit.id) !== undefined
          ? 'ready' as const
          : unit.status === 'failed' ? 'failed' as const : 'missing' as const,
        text: bodies?.get(unit.id),
      })),
      rangesOf: (pageNumber) => {
        const start = offsets[pageNumber - 1] ?? 0
        return unitsOfPage(pageNumber).map(unit => ({
          id: unit.id,
          start: unit.sourceOffset - start,
          end: unit.sourceOffset + unit.sourceLength - start,
        }))
      },
    }
  }, [inPlaceActive, variant, load, translationData])

  // The original layer keeps the shared location current as the reader pages through the document, so
  // the translation opens on the page they were on. A page is all this layer knows: a unit named by the
  // translation belongs to the page it came from, so a move to another page starts without one. Cards
  // that cannot be navigated yet report nothing: the page they show is where they were mounted, and the
  // recorded page is still to be put back under the reader.
  useEffect(() => {
    if ((variant !== undefined && !inPlaceActive) || pdfReader?.mode !== 'live') return
    const page = pdfReader.currentPage
    if (location?.page === page) return
    actions.setLocation({ page })
  }, [actions, location?.page, pdfReader, pdfReader?.currentPage, variant])

  // The original layer's page cards mount onto the top of the document: after a translation is closed,
  // when the reader comes back to the reading view, or when the same document loads again. The recorded
  // page is put back when they mount — page one too, because the scroll offset the body happens to have
  // is not where the reader was. A page this document has no cards for — or no pages at all, for a text
  // document — moves nothing. Until the reader has rasterized one page the cards stand at the assumed
  // page size, and every card changes height when the document's real size lands, so a page put back
  // before that is put back again then.
  const cardsShown = useRef(false)
  // The in-place translation layer draws over the original layer's cards without unmounting them, so a
  // return finds them exactly where the reader left them: the scroll position is already the reader's.
  const cardsKept = useRef(false)
  const unmeasuredPage = useRef<number | undefined>(undefined)
  // The layout the recorded page was last put back against.
  const appliedGeometry = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    const shown = pdfReader?.mode === 'live' && variant === undefined
    if (pdfReader?.mode === 'live' && variant !== undefined && inPlaceActive) cardsKept.current = true
    const mounted = shown && !cardsShown.current
    cardsShown.current = shown
    if (!shown || pdfReader === undefined) {
      unmeasuredPage.current = undefined
      return
    }
    // Cards settle in two steps: the reading column's width gives them their display size, and the first
    // raster gives them the document's own height. A page put back against a moment's layout is displaced
    // by every later step, so the recorded page is remembered and put back whenever either step changes.
    const key = readingGeometryKey(pdfReader)
    if (mounted && cardsKept.current) {
      // The in-place return kept the cards where the reader left them: nothing to put back now, but a
      // layout step that lands later still re-anchors the recorded page.
      cardsKept.current = false
      unmeasuredPage.current = pdfReader.pageSize === undefined ? locationRef.current?.page : undefined
      appliedGeometry.current = key
      return
    }
    if (mounted) unmeasuredPage.current = locationRef.current?.page
    const page = unmeasuredPage.current
    if (page === undefined) return
    if (!restoresGeometry(appliedGeometry.current, key, mounted)) return
    appliedGeometry.current = key
    pdfReader.goToPage(page)
    if (pdfReader.pageSize !== undefined) unmeasuredPage.current = undefined
  }, [inPlaceActive, pdfReader, variant])

  /**
   * Record the reader's position, when it moved.
   *
   * A scroll fires once per frame, and the store is what a layer switch reads: rewriting the place the
   * reader has not left would re-render the panel for nothing.
   * @param next - the place just measured.
   */
  const recordLocation = (next: ReadingLocation): void => {
    const current = locationRef.current
    if (current?.page === next.page && current?.unitId === next.unitId) return
    actions.setLocation(next)
  }

  /**
   * Record where the reader is in the translated flow: the unit anchoring the scroll and the page it is
   * on. Those two are the location the other language layer opens at.
   * @param root - the scrolling document body showing the flow.
   */
  const trackTranslationFlow = (root: HTMLElement): void => {
    const anchor = translationScrollAnchor(root)
    if (anchor === undefined) return
    translationScroll.current = anchor
    const current = locationRef.current
    recordLocation({ page: current?.page, unitId: anchor.unitId })
  }

  // The column's own page boundary is what the reader is looking at, not the PDF text layer's page.
  // Before the flow re-renders, the first visible unit is remembered; after it does, that unit is put
  // back under the reader's eyes, because a pending paragraph or a batch above changes the height.
  useLayoutEffect(() => {
    const root = bodyRef.current
    if (variant === undefined || root === null) {
      translationScroll.current = undefined
      translationPlaced.current = false
      return
    }
    const anchor = translationScroll.current
    if (anchor !== undefined) {
      restoreTranslationScrollAnchor(root, anchor)
    } else if (!translationPlaced.current) {
      // The layer opens at the page or paragraph the reader left the other one at, not at the top of
      // the document. The flow is only there once the index has been read, so an earlier paint with no
      // unit to reveal has not placed it and the next one tries again.
      translationPlaced.current = scrollTranslationToLocation(root, locationRef.current)
    }
    trackTranslationFlow(root)
  }, [translationData, variant])

  // Bounded parallel auto-fill. The projection index is the only truth about what is left, so every pass
  // packs from it: units the index settled or a request still covers never pack again, and a unit that
  // spent every attempt stops asking. A pass sends at most the free slots' worth of batches, which is
  // what bounds concurrency; slots free up when a request settles and the next pass fills them.
  useEffect(() => {
    if (variant === undefined || load.kind !== 'ready' || translationData === undefined || translationPaused) return
    const index = translationData.index
    const unitsById = new Map(index.units.map(unit => [unit.id, unit]))
    translationInFlight.current = translationInFlight.current.filter((batch) => {
      // Every unit landed as ready: the batch's work is written, whatever its request still reports.
      if (batch.unitIds.every(id => unitsById.get(id)?.status === 'ready')) return false
      // A rejected request is over, and no answer will arrive for it.
      if (batch.failed) return false
      // A settled request keeps its units out of packing until the index has been read again, because
      // its answer may still be on its way to the projection file; those units then either render or
      // return as failed ones the queue may retry.
      return !(batch.settled
        && translationData !== batch.indexAtDispatch
        && batch.unitIds.every(id => unitsById.get(id)?.status !== 'missing'))
    })
    const freeSlots = TRANSLATION_MAX_IN_FLIGHT - translationInFlight.current.filter(batch => !batch.settled).length
    if (freeSlots <= 0) return
    const plans = packTranslationBatches({
      units: index.units,
      visiblePage: pdfReader?.currentPage,
      inFlight: translationInFlight.current.flatMap(batch => batch.unitIds),
      attempts: translationAttempts.current,
      freeSlots,
      maxUnitsPerBatch: TRANSLATION_MAX_UNITS_PER_BATCH,
      maxCharsPerBatch: TRANSLATION_MAX_CHARS_PER_BATCH,
      maxAttempts: TRANSLATION_MAX_ATTEMPTS,
      paused: translationPaused,
    })
    if (plans.length === 0) return
    for (const plan of plans) {
      const units: TranslationPlannedUnit[] = []
      for (const id of plan.unitIds) {
        const unit = unitsById.get(id)
        if (unit === undefined) continue
        translationAttempts.current.set(id, (translationAttempts.current.get(id) ?? 0) + 1)
        units.push({
          ...unit,
          sourceText: load.text.slice(unit.sourceOffset, unit.sourceOffset + unit.sourceLength),
        })
      }
      if (units.length === 0) continue
      const batch: TranslationInFlightBatch = {
        unitIds: units.map(unit => unit.id),
        indexAtDispatch: translationData,
        startedAt: Date.now(),
        settled: false,
        failed: false,
      }
      translationInFlight.current.push(batch)
      void translateBatch({
        sessionId: index.engineSessionId,
        translationId: index.translationId,
        languageLabel: index.languageLabel,
        units,
      }).then(() => {
        batch.settled = true
        if (variantRef.current?.translationId !== index.translationId) return
        setTranslationLastResponseMs(Date.now() - batch.startedAt)
        setQueueTick(current => current + 1)
      }, (cause: unknown) => {
        batch.settled = true
        batch.failed = true
        if (variantRef.current?.translationId !== index.translationId) return
        setTranslationLastResponseMs(Date.now() - batch.startedAt)
        setQueueTick(current => current + 1)
        console.error('better-quotes: translating a batch failed', cause)
      })
    }
    // Sending mutated the queue's refs, which no render watches; the tick is what makes the next pass
    // see the slots it spent and fill whatever the index still leaves missing.
    setQueueTick(current => current + 1)
  }, [variant, load, translationData, translationPaused, queueTick, translateBatch, pdfReader?.currentPage])

  // A quota stop is not a transient batch failure: every further batch would fail the same way and
  // mark more paragraphs failed. Pause once per engine failure; a manual resume is the reader's call.
  useEffect(() => {
    const failure = translationData?.index.lastError
    if (failure === undefined || autoPausedFailure.current === failure.updatedAt) return
    if (!isQuotaFailure(failure)) return
    autoPausedFailure.current = failure.updatedAt
    setTranslationPaused(true)
  }, [translationData])

  const addressText = address === undefined ? undefined : contentAddressText(address.address)
  const documentTitle = titleOfAddress(addressText)
  const [translateOpen, setTranslateOpen] = useState(false)
  const [translateGroups, setTranslateGroups] = useState<readonly TranslationModelGroup[] | undefined>(undefined)
  const [translateLoading, setTranslateLoading] = useState(false)
  const [translateFailure, setTranslateFailure] = useState<string | undefined>(undefined)
  const [translateLanguage, setTranslateLanguage] = useState<TranslationLanguage>('zh')
  const [translateModelKey, setTranslateModelKey] = useState<string | undefined>(undefined)
  const [translateBusy, setTranslateBusy] = useState(false)

  const openTranslateDialog = (): void => {
    setTranslateOpen(true)
    setTranslateFailure(undefined)
    if (translateGroups !== undefined) return
    setTranslateLoading(true)
    void translationModels().then((groups) => {
      setTranslateGroups(groups)
      const group = groups.find(candidate => candidate.models.length > 0)
      const model = group?.models[0]
      if (group !== undefined && model !== undefined) {
        setTranslateModelKey(current => current ?? JSON.stringify([group.id, model.id]))
      }
      setTranslateLoading(false)
    }, (cause: unknown) => {
      setTranslateFailure(cause instanceof Error ? cause.message : String(cause))
      setTranslateLoading(false)
    })
  }

  const startTranslation = (): void => {
    if (load.kind !== 'ready' || translateModelKey === undefined || translateBusy) return
    if (address === undefined || addressText === undefined) return
    let provider = ''
    let model = ''
    try {
      [provider, model] = JSON.parse(translateModelKey) as [string, string]
    } catch {
      return
    }
    const rootDocumentId = String(address.rootDocumentId)
    const translationIdOfDocument = String(translationIdOf(rootDocumentId, load.contentHash, translateLanguage))
    const modelName = (translateGroups ?? [])
      .find(group => group.id === provider)?.models.find(candidate => candidate.id === model)?.name ?? model
    const languageLabel = translateLanguage === 'en' ? t('translation.language.en') : t('translation.language.zh')
    // The plan is over the committed document: one unit per layout segment of each PDF page — the segment's
    // line boxes are where its translation is put back — or per blank-line block of a text document. The
    // PDF plan reads the document's own layout, so it settles a moment after the dialog's confirm.
    const plan: Promise<readonly TranslationPlannedUnit[]> = load.format !== 'pdf'
      ? Promise.resolve(planTextUnits(load.text))
      : load.pages === undefined
        ? Promise.resolve([])
        : pdfReader?.document === undefined
          ? Promise.resolve(planPdfUnits(load.pages))
          : planPdfDocumentUnits(load.pages, pdfReader.document)
    setTranslateBusy(true)
    setTranslateFailure(undefined)
    void plan.then((units) => {
      // The first prompt covers the first segment of the page the reader is on.
      const currentPage = pdfReader?.currentPage
      const visible = currentPage === undefined ? undefined : units.find(unit => unit.page === currentPage)
      const firstUnitId = (visible ?? units[0])?.id
      if (firstUnitId === undefined) {
        setTranslateBusy(false)
        return
      }
      return openTranslation({
        documentPath: addressText,
        rootDocumentId,
        contentHash: load.contentHash,
        translationId: translationIdOfDocument,
        language: translateLanguage,
        languageLabel,
        provider,
        model,
        modelName,
        units,
        firstUnitId,
      }).then(() => {
        // The translation is a reading variant of the committed document, not a conversation: opening it
        // switches the main panel and leaves the right split as it was. It opens on the page the reader
        // started the translation from, which is the page they were reading.
        setTranslateOpen(false)
        actions.openTranslation({ translationId: translationIdOfDocument }, { page: currentPage })
      })
    }).catch((cause: unknown) => {
      setTranslateFailure(t('translation.failed', { reason: cause instanceof Error ? cause.message : String(cause) }))
    }).finally(() => { setTranslateBusy(false) })
  }

  // The variant header offers the same catalog the dialog does. It loads with the variant instead of
  // with the dialog, and an unreadable catalog only costs the select: translating still continues.
  useEffect(() => {
    if (variant === undefined || translateGroups !== undefined) return
    let cancelled = false
    void translationModels().then((groups) => {
      if (!cancelled) setTranslateGroups(groups)
    }, (cause: unknown) => {
      if (!cancelled) console.error('better-quotes: reading the model catalog failed', cause)
    })
    return () => { cancelled = true }
  }, [variant, translateGroups, translationModels])

  const modelOptions = useMemo<readonly { readonly key: string; readonly label: string }[] | undefined>(() => {
    if (translateGroups === undefined) return undefined
    const options = translationModelOptions(translateGroups)
    if (translationData === undefined) return options
    // A catalog that no longer names the recorded route still has to show it: the index is what the
    // engine session runs until another model is chosen.
    const current = modelKeyOf(translationData.index)
    return options.some(option => option.key === current)
      ? options
      : [...options, { key: current, label: translationData.index.modelName }]
  }, [translateGroups, translationData])

  /**
   * Switch the engine session's model. The selection is a session event, so the Host records it and the
   * next batch uses it; a batch already sent keeps the model it was sent with.
   * @param key - the chosen route, as `JSON.stringify([provider, model])`.
   */
  const selectVariantModel = (key: string): void => {
    if (translationData === undefined) return
    let provider = ''
    let model = ''
    try {
      [provider, model] = JSON.parse(key) as [string, string]
    } catch {
      return
    }
    setModelOverride(key)
    setTranslationError(undefined)
    const translationId = translationData.index.translationId
    void selectTranslationModel({
      sessionId: translationData.index.engineSessionId,
      provider,
      model,
    }).catch((cause: unknown) => {
      if (variantRef.current?.translationId !== translationId) return
      // The route did not move, so the select goes back to the one the index records.
      setModelOverride(undefined)
      setTranslationError(cause instanceof Error ? cause.message : String(cause))
    })
  }

  // Margin markers answer for the fragments the current surface renders; the tree does not.
  const markers = useMemo<readonly MarginaliaMarker[]>(() => {
    if (nodeId === undefined) return NO_MARKERS
    const edges = childrenOf(nodeId)
    if (edges.length === 0) return NO_MARKERS
    const measurement = measure(edges.map(edge => ({
      childSessionId: edge.childSessionId,
      exact: edge.anchor.exact,
      offsetHint: edge.anchor.offsetHint,
    } satisfies FragmentAnchorCandidate)))
    return marginaliaMarkers({
      nodeId,
      viewport: measurement.viewport,
      anchors: measurement.anchors,
      reads: { childrenOf, treeOf },
    })
    // The revision re-derives markers after scrolling and after the browser commits a new document.
  }, [childrenOf, lineageState, measure, nodeId, scrollRevision, text, treeOf])

  /** The relationship tree: the document root, the chain to the current node, and its subtree. */
  const tree = useMemo(() => {
    if (address === undefined) return { nodes: [] as readonly LineageTreeNode[], unavailable: undefined }
    return lineageTree({
      rootDocumentId: address.rootDocumentId,
      currentNodeId: variant?.translationId ?? nodeId ?? String(address.rootDocumentId),
      context: 'document',
      reads: { childrenOf, treeOf, parentOf },
      translations: translationEntries,
      displayTitle: (childSessionId: string) => summaries[SessionId(childSessionId)]?.displayTitle,
      documentTitle,
      discussable: true,
    })
    // Titles and tombstones follow the bridge, so a rewritten file re-derives the same rows.
  }, [address, childrenOf, documentTitle, lineageState, nodeId, parentOf, summaries, treeOf, translationEntries, variant])

  // A new document is absent from the DOM during its own render; measure it only after that render commits.
  useLayoutEffect(() => {
    if (nodeId === undefined || childrenOf(nodeId).length === 0) return
    setScrollRevision(current => current + 1)
  }, [childrenOf, lineageState, nodeId, text])

  useLayoutEffect(() => {
    if (load.kind !== 'ready' || request?.locate === undefined) return
    // The locate request names the normalized tree root; compare it to the committed root id, not the
    // host's raw path spelling (a Windows `C:\…` absolute path differs from its `C:/…` normalized id).
    if (address?.address.kind !== 'document' || String(address.rootDocumentId) !== request.path) return
    const root = bodyRef.current
    if (root !== null) scrollToAnchor(root, request.locate.exact, request.locate.offsetHint)
  }, [address, load, request])

  useEffect(() => {
    // A new projection invalidates the previous document's fragment mirror; beginLoad already dropped
    // the stored draft, and the token an in-flight attempt binds to must not outlive its document.
    draftFragment.current = undefined
    translationSelection.current = undefined
    setSelectionLayer(undefined)
    setFailure(undefined)
    setCrossUnitSelection(false)
    const root = bodyRef.current
    if (root === null) return
    if (variant !== undefined) {
      // A translated projection carries its own anchor unit: the fragment is measured inside the unit it
      // lies in, while the offsets the popup and the highlight use stay in the flow's own projection. A
      // selection crossing two units names no single unit and is dropped here instead of clipped; it is
      // also named to the reader, because a drag over two paragraphs looks like a selection that took.
      actions.clearSelection()
      return observeTranslationSelection(root, (measured) => {
        const next = measured === null
          ? undefined
          : measured.kind === 'unit'
          ? { text: measured.fragment.text, start: measured.fragment.globalStart, end: measured.fragment.globalEnd }
          : measured.fragment
        if (!sameFragment(draftFragment.current, next)) {
          draftFragment.current = next
          // A failure belongs to the fragment it happened on; a newly selected one never attempted it.
          setFailure(undefined)
        }
        if (measured === null || next === undefined) {
          translationSelection.current = undefined
          setSelectionLayer(undefined)
          actions.clearSelection()
          return
        }
        // A quotable fragment answers the notice: it was about a drag that named no unit.
        setCrossUnitSelection(false)
        if (measured.kind === 'source') {
          // The layer kept this passage untranslated: its words are the document's, and so is its quote.
          translationSelection.current = undefined
          setSelectionLayer('original')
          actions.setSelection(next)
          return
        }
        const unit = measured.fragment
        const body = translationDataRef.current?.bodies.get(unit.unitId)
        translationSelection.current = body === undefined
          ? undefined
          : {
              unitId: unit.unitId,
              start: unit.start,
              end: unit.end,
              text: unit.text,
              unitTextHash: translationTextHash(body),
            }
        setSelectionLayer('translation')
        actions.setSelection(next)
      }, () => { setCrossUnitSelection(true) })
    }
    return observeSelection(root, (range: FragmentRange | null) => {
      const next = range ?? undefined
      if (!sameFragment(draftFragment.current, next)) {
        draftFragment.current = next
        // A failure belongs to the fragment it happened on; a newly selected one never attempted it.
        setFailure(undefined)
      }
      if (range === null) actions.clearSelection()
      else actions.setSelection(range)
    })
  }, [actions, text, variant])

  useEffect(() => {
    if (selection === undefined) return
    const root = bodyRef.current
    if (root === null) return
    paintHighlight(textRange(root, selection.start, selection.end))
    return () => { paintHighlight(null) }
  }, [paintHighlight, selection])

  // The popup is fixed-positioned, so where it opens is a measurement, not a layout: the quoted fragment's
  // own box places it, and the header and the window clamp it. A fragment that reports no box — one that is
  // no longer rendered — keeps the popup at the header's lower edge instead of the window's corner.
  useLayoutEffect(() => {
    if (selection === undefined) {
      setPopupPosition(undefined)
      return
    }
    const headerBottom = readingRef.current?.querySelector('[data-bq-reading-header]')
      ?.getBoundingClientRect().bottom ?? 0
    const box = fragmentBox(bodyRef.current, selection)
    setPopupPosition(clampPopupPosition(
      box ?? { top: headerBottom, bottom: headerBottom, left: 0 },
      { width: window.innerWidth, height: window.innerHeight },
      { width: SELECTION_POPUP_WIDTH, height: SELECTION_POPUP_HEIGHT, headerBottom },
    ))
  }, [selection])

  /** Drop the stored draft, with the identity an attempt in flight is bound to. */
  const clearDraft = (): void => {
    draftFragment.current = undefined
    translationSelection.current = undefined
    setSelectionLayer(undefined)
    actions.clearSelection()
    paintHighlight(null)
  }

  /** Report a confirmed draft's failure against the fragment it was confirmed for. */
  const settleFailure = (attempt: FragmentRange | undefined, cause: unknown): void => {
    setPending(false)
    // The failure is the confirmed draft's, reported where it happened.
    if (draftFragment.current !== attempt) return
    setFailure(cause instanceof Error ? cause.message : String(cause))
  }

  /**
   * Quote a fragment of the translated body into a child of its translation node.
   *
   * The child hangs under the translation, so the reader stays on the translated page; the unit and the
   * body hash it was measured against travel with the quote, which is what lets a later re-translation
   * mark the relation stale instead of moving it onto different text. A body that moved while the popup
   * was open is refused here, before any session exists.
   * @param attempt - the fragment the draft on screen belongs to.
   */
  const confirmTranslationQuote = (attempt: FragmentRange | undefined): void => {
    const chosen = translationSelection.current
    const current = translationDataRef.current
    const translationId = variant?.translationId
    if (translationId === undefined || chosen === undefined || current === undefined || selection === undefined) return
    const unit = current.index.units.find(candidate => candidate.id === chosen.unitId)
    const body = current.bodies.get(chosen.unitId)
    if (unit === undefined || body === undefined || translationTextHash(body) !== chosen.unitTextHash) {
      setFailure(t('translation.staleSelection'))
      return
    }
    // The quote names the answer that produced the unit; without one there is no message to anchor on, and
    // inventing a locator would claim a source the session log does not hold.
    if (unit.engineMessageId === undefined || unit.engineSeq === undefined) {
      setFailure(t('translation.quoteUnavailable'))
      return
    }
    setPending(true)
    setFailure(undefined)
    void confirmTranslationQuoteFork({
      translationId,
      unitId: chosen.unitId,
      unitTextHash: chosen.unitTextHash,
      engineSessionId: current.index.engineSessionId,
      messageId: unit.engineMessageId,
      seq: unit.engineSeq,
      rootDocumentId: String(address?.rootDocumentId ?? ''),
      quote: chosen.text,
      start: chosen.start,
      end: chosen.end,
      question,
    }).then(
      (result) => {
        setPending(false)
        // The fork consumed the draft it was confirmed for; one selected while it was in flight stays.
        if (draftFragment.current !== attempt) return
        const quote = attempt?.text ?? selection.text
        clearDraft()
        actions.setQuestion('')
        toastKey.current += 1
        setToast({ key: toastKey.current, quote, childSessionId: result.childSessionId, fromTranslation: true })
      },
      (cause: unknown) => { settleFailure(attempt, cause) },
    )
  }

  const confirm = (): void => {
    // A web fragment's quote-fork needs the web source's snapshot leg, so the reading view offers none
    // until that leg ships: the selection stays, and nothing is claimed about it.
    if (pending || selection === undefined || address === undefined || load.kind !== 'ready') return
    if (address.address.kind !== 'document') return
    const attempt = draftFragment.current
    if (selectionLayer === 'translation') {
      confirmTranslationQuote(attempt)
      return
    }
    setPending(true)
    setFailure(undefined)
    void confirmQuoteFork({
      documentPath: address.address.path,
      renderedText: bodyRef.current?.textContent ?? '',
      sourceText: load.kind === 'ready' ? load.text : '',
      start: selection.start,
      end: selection.end,
      question,
    }).then(
      (result) => {
        setPending(false)
        // The fork consumed the draft it was confirmed for; one selected while it was in flight stays.
        if (draftFragment.current !== attempt) return
        const quote = attempt?.text ?? selection.text
        clearDraft()
        actions.setQuestion('')
        toastKey.current += 1
        setToast({ key: toastKey.current, quote, childSessionId: result.childSessionId, fromTranslation: false })
      },
      (cause: unknown) => { settleFailure(attempt, cause) },
    )
  }

  const cancel = (): void => {
    setFailure(undefined)
    setCrossUnitSelection(false)
    // The DOM selection outlives the draft: a later keyup or selectionchange would report the same
    // fragment and reopen the popup, so cancelling drops the browser selection with the draft.
    window.getSelection()?.removeAllRanges()
    clearDraft()
  }
  // Escape is the keyboard's way out of the draft, the same gesture as the popup's Cancel. The listener is
  // armed once per draft rather than once per render, so it reaches the current gesture through the ref.
  cancelRef.current = cancel
  useEffect(() => {
    if (selection === undefined) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      cancelRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [selection])

  const locate = (node: LineageTreeNode): void => {
    const root = bodyRef.current
    if (root === null || nodeId === undefined || node.kind !== 'session') return
    const edge = childrenOf(nodeId).find(candidate => candidate.childSessionId === String(node.id))
    if (edge === undefined) return
    scrollToAnchor(root, edge.anchor.exact, edge.anchor.offsetHint)
  }

  /** Enter a tree row: a session opens its conversation; the document root is already on screen. */
  const openNode = (node: LineageTreeNode): void => {
    if (node.kind === 'session' && node.openable) jumpToChild(String(node.id))
    // A translation opened from the tree is the reader's own language layer over the page they are on.
    if (node.kind === 'translation' && node.openable) {
      actions.openTranslation({ translationId: String(node.id) }, { page: pdfReader?.currentPage })
    }
  }

  // The translation layer draws its own words over the page, so the selectable text layer — the
  // original's words — belongs to the original layer only.
  const inPlaceReader: PdfReader | undefined = pdfReader === undefined || !inPlaceActive ? pdfReader : { ...pdfReader, textLayer: false }

  /**
   * Return the body to the original document, keeping the reading location.
   *
   * The flow's page and the paragraph anchoring it are recorded first: the original layer opens on the
   * page they came from, and a later return to the translation lands on the same paragraph.
   */
  const returnToOriginal = (): void => {
    const current = locationRef.current
    const unitId = translationScroll.current?.unitId
    recordLocation({
      page: current?.page,
      unitId: unitId ?? current?.unitId,
    })
    actions.openOriginal()
  }

  /**
   * Switch the language layer from the header's segmented control.
   *
   * Both layers are projections of one document at one position, so the switch never reloads anything:
   * the original layer records where the translation was read and reopens there, and the translation
   * layer opens at the position the original layer kept. A document with no translation yet has no layer
   * to open, so the same gesture asks for one.
   * @param next - layer the reader picked.
   */
  const switchLayer = (next: ReadingLayer): void => {
    if (next === 'original') {
      if (variant !== undefined) returnToOriginal()
      return
    }
    if (variant !== undefined) return
    // Before the document is readable there is no projection to switch, and no text to plan a
    // translation over: the switch is not an entry into the dialog until the body exists.
    if (load.kind !== 'ready') return
    if (translationEntry === undefined) {
      openTranslateDialog()
      return
    }
    actions.openTranslation({ translationId: translationEntry.translationId }, locationRef.current)
  }

  /**
   * Copy the document's full address. The clipboard is the browser's; a rejection is the header's to
   * report, so this never resolves as a copy that did not happen.
   * @param path - full address shown in the header menu.
   * @returns completion of the clipboard write.
   */
  const copyPath = async (path: string): Promise<void> => {
    const clipboard = navigator.clipboard
    if (clipboard === undefined) throw new Error('clipboard is unavailable')
    await clipboard.writeText(path)
  }

  // Pages past the extraction image cap render nothing only when no open document can rasterize them on
  // demand; their notice sits outside the body, because the body's text is the projection an anchor measures.
  const unrendered = pdfReader?.mode === 'live' ? 0 : pdfPages?.filter(page => page.kind === 'unrendered').length ?? 0

  /** Focus one fragment: the store holds the focus, the apply world embeds its newest child. */
  const focus = (quote: string, offsetHint: number): void => {
    if (nodeId === undefined) return
    actions.focusFragment({ quote, offsetHint })
    focusFragment({ nodeId, quote, offsetHint })
  }

  /**
   * Accept a drag that carries a document address.
   *
   * A dragover event must be answered with `preventDefault` for the drop to fire at all, and it is
   * answered only for the formats a path can be read from: a drop of bytes with no path never becomes a
   * target, so it cannot land as a document.
   */
  const dragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (dropsPath(event.dataTransfer)) event.preventDefault()
  }

  /** Open the document the drop carries; a payload with no path leaves the view as it was. */
  const drop = (event: DragEvent<HTMLDivElement>): void => {
    if (!dropsPath(event.dataTransfer)) return
    event.preventDefault()
    const path = droppedPath(event.dataTransfer)
    if (path !== undefined) openDroppedPath(path)
  }

  /**
   * Retry the paragraphs the queue gave up on.
   *
   * A unit stops packing once it spent every attempt, so clearing those counts and ticking is what puts
   * it back in the next pass. The click also resumes a paused queue: retrying is the work the reader
   * asked for, and a pause is only about what goes out next.
   */
  const retryFailedTranslation = (): void => {
    for (const unit of translationData?.index.units ?? []) {
      const spent = (translationAttempts.current.get(unit.id) ?? 0) >= TRANSLATION_MAX_ATTEMPTS
      if (unit.status === 'failed' || spent) translationAttempts.current.delete(unit.id)
    }
    setTranslationPaused(false)
    setQueueTick(current => current + 1)
  }

  // D13: the progress chip counts units, which reads the same whether a batch is slow or stuck. The
  // activity line names the batches still out, the wait since the last answer, and the paragraphs the
  // queue left to the reader, so a stalled translation is visible as such.
  const translationUnits = translationData?.index.units ?? []
  const translationReady = translationUnits.filter(unit => unit.status === 'ready').length
  const translationComplete = translationUnits.every(unit => unit.status === 'ready')
  // A transport failure leaves the index entry missing; once its attempts are spent the queue will not
  // ask again, so the line must name it as failed instead of leaving a silent gap in the document.
  const translationFailedIds = new Set(
    translationUnits
      .filter(unit => unit.status === 'failed'
        || (unit.status !== 'ready' && (translationAttempts.current.get(unit.id) ?? 0) >= TRANSLATION_MAX_ATTEMPTS))
      .map(unit => unit.id),
  )
  const translationFailed = translationFailedIds.size
  const inFlightBatches = translationInFlight.current.filter(batch => !batch.settled).length
  const activityParts: string[] = []
  if (inFlightBatches > 0) activityParts.push(t('translation.activity', { count: inFlightBatches }))
  // The wait since the last answer is what tells a slow batch from a stuck one; once every paragraph
  // has landed there is nothing left to wait for, and the line would only report the past.
  if (translationLastResponseMs !== undefined && !translationComplete) {
    activityParts.push(t('translation.activityRecent', { seconds: secondsOf(translationLastResponseMs) }))
  }
  if (activityParts.length === 0 && !translationComplete) activityParts.push(t('translation.preparing'))
  if (translationPaused) activityParts.push(t('translation.activityPaused'))
  const activityLabel = activityParts.join(' · ')
  const failedLabel = translationFailed > 0
    ? t('translation.failedCount', { count: translationFailed })
    : undefined
  const lastError = translationData?.index.lastError
  const failureReason = failureReasonOf(lastError, t)

  // The header reports one standing on both layers: the index the translation layer reads, or — on the
  // original layer — the same index read without opening it, falling back to the catalog while that read
  // is in flight. Quota and other reasons reach both layers from this one index.
  const originalReady = standing?.ready ?? translationEntry?.ready
  const originalTotal = standing?.total ?? translationEntry?.total
  const translationStatus: ReadingTranslationStatus | undefined = variant !== undefined && translationData !== undefined
    ? { ready: translationReady, total: translationUnits.length, complete: translationComplete }
    : originalReady === undefined || originalTotal === undefined
      ? undefined
      : {
          ready: originalReady,
          total: originalTotal,
          complete: originalReady === originalTotal,
          ...(standing === undefined || standing.failed === 0 ? {} : { failed: standing.failed }),
          ...(standing?.failureReason === undefined ? {} : { failureReason: standing.failureReason }),
          ...(translationPausedState?.translationId === translationEntry?.translationId
            && translationPausedState?.paused === true ? { paused: true } : {}),
        }

  return (
    <div
      className="bq-reading"
      data-bq-reading=""
      ref={readingRef}
      onDragOver={dragOver}
      onDrop={drop}
      style={{ '--bq-reading-detail-width': `${detailWidth}%` } as CSSProperties}
    >
      <div className="bq-reading-main">
        <ReadingHeader
          title={documentTitle}
          addressText={addressText}
          pdfControls={pdfReader === undefined ? undefined : <PdfToolbar reader={pdfReader} showTextLayer={!inPlaceActive} t={t} />}
          seed={request?.seed === true ? request.path : undefined}
          seedKey={request?.seed === true ? request.key : undefined}
          onOpen={openDocument}
          onBrowse={pickDocument}
          layer={variant === undefined ? 'original' : 'translation'}
          onLayerSwitch={switchLayer}
          translationExists={variant !== undefined || translationEntry !== undefined}
          status={translationStatus}
          translation={variant === undefined ? undefined : {
            // The model is its own control beside the language, so the line carries the language only.
            languageLabel: translationData === undefined ? '' : translationData.index.languageLabel,
            paused: translationPaused,
            onTogglePause: () => { setTranslationPaused(!translationPaused) },
            models: modelOptions,
            modelKey: translationData === undefined
              ? undefined
              : modelOverride ?? modelKeyOf(translationData.index),
            modelLabel: t('translation.model'),
            modelNote: modelOverride === undefined ? undefined : t('translation.modelNextBatch'),
            onSelectModel: selectVariantModel,
            activity: activityLabel === '' && failedLabel === undefined ? undefined : {
              label: activityLabel,
              ...(failedLabel === undefined ? {} : { failedLabel }),
              ...(lastError === undefined ? {} : { failedTitle: lastError.message }),
              ...(translationFailed > 0
                ? { retryLabel: t('translation.retry'), onRetry: retryFailedTranslation }
                : {}),
            },
          }}
          onBack={closeDocument}
          onCopyPath={copyPath}
          t={t}
        />
        {!highlightSupported && <span className="bq-reading-notice">{t('reading.highlightUnsupported')}</span>}
        {translationError !== undefined && load.kind === 'ready' && (
          <span className="bq-reading-notice" role="status">{translationError}</span>
        )}
        {failureReason !== undefined && translationFailed > 0 && (
          <span className="bq-reading-notice bq-reading-alert" role="status" data-bq-translation-failure="">
            {t('translation.failedWithReason', { count: translationFailed, reason: failureReason })}
          </span>
        )}
        {variant !== undefined && load.kind === 'ready' && load.format === 'pdf' && translationData === undefined && translationError === undefined && (
          <span className="bq-reading-notice" role="status">{t('translation.loadingIndex')}</span>
        )}
        {crossUnitSelection && (
          <span className="bq-reading-notice" role="status">{t('translation.crossUnitSelection')}</span>
        )}
        {unrendered > 0 && (
          <span className="bq-reading-notice">{t('reading.pdfImagesSkipped', { count: unrendered })}</span>
        )}
        <div className="bq-reading-surface">
          <Marginalia markers={markers} focusedQuote={focused?.quote} onFocus={(marker) => {
            focus(marker.quote, marker.offsetHint)
          }} t={t} />
          {/* Status notices live outside the measured body: they are chrome, not document text a
              fragment selection or a lineage anchor may quote. */}
          {load.kind === 'failed' && (
            <span className="bq-reading-failure" role="alert">
              {failureText(load.failure, t)}
            </span>
          )}
          {load.kind === 'loading' && <span className="bq-reading-notice">{t('reading.loading')}</span>}
          {load.kind === 'idle' && (
            <div className="bq-reading-idle" data-bq-reading-idle="">
              <span className="bq-reading-notice">{t('reading.idle')}</span>
              <button type="button" className="bq-reading-button bq-reading-open-file" onClick={pickDocument}>
                {t('reading.openFile')}
              </button>
            </div>
          )}
          <div
            className={pdfReader === undefined ? 'bq-reading-body' : 'bq-reading-body bq-reading-body-pdf'}
            ref={bodyRef}
            data-bq-reading-body=""
            onScroll={() => {
              const root = bodyRef.current
              if (root !== null && variant !== undefined && !inPlaceActive) trackTranslationFlow(root)
              setScrollRevision(current => current + 1)
            }}
          >
            {load.kind === 'ready' && (variant !== undefined
              ? (load.format === 'pdf' && load.pages !== undefined
                  ? renderBody(load, labels, t, inPlaceReader, inPlaceSource)
                  : translationData !== undefined
                  ? (
                    <TranslatedPages
                      units={translationData.index.units.map(unit => ({
                        meta: unit,
                        text: translationData.bodies.get(unit.id),
                      }))}
                      // A unit whose translation has not landed keeps its own source passage on screen,
                      // sliced from the committed projection the plan was measured against.
                      sourceText={unit => load.text.slice(unit.sourceOffset, unit.sourceOffset + unit.sourceLength)}
                      t={t}
                    />
                  )
                  : <span className="bq-reading-notice" role="status">{t('translation.loadingIndex')}</span>)
              : renderBody(load, labels, t, pdfReader))}
          </div>
        </div>
        {selection !== undefined && (
          <SelectionPopup
            quote={selection.text}
            question={question}
            // The popup names the layer the fragment came from: a quotation of translated text must not read
            // like a quotation of the document.
            layerLabel={t(selectionLayer === 'translation' ? 'selection.layerTranslation' : 'selection.layerOriginal')}
            pending={pending}
            failure={failure}
            position={popupPosition}
            onQuestion={actions.setQuestion}
            onConfirm={confirm}
            onCancel={cancel}
            t={t}
          />
        )}
      </div>
      <div
        className="bq-reading-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label={t('reading.resizeDetail')}
        aria-valuemin={20}
        aria-valuemax={70}
        aria-valuenow={Math.round(detailWidth)}
        tabIndex={0}
        data-bq-reading-resizer=""
        onPointerDown={startDetailResize}
        onDoubleClick={() => { setDetailWidth(47) }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') { event.preventDefault(); resizeDetailBy(4) }
          else if (event.key === 'ArrowRight') { event.preventDefault(); resizeDetailBy(-4) }
          else if (event.key === 'Home') { event.preventDefault(); setDetailWidth(clampDetailWidth(0)) }
          else if (event.key === 'End') { event.preventDefault(); setDetailWidth(clampDetailWidth(100)) }
        }}
      />
      <DiscussionPane
        nodes={tree.nodes}
        unavailable={tree.unavailable}
        backAvailable={false}
        failure={lineageState.failure?.message}
        placeholder={address === undefined ? t('reading.lineageIdle') : undefined}
        focusedQuote={focused?.quote}
        discussion={discussion}
        pin={{ sourcePin, openDocument, locateSource, openSession }}
        onJump={openNode}
        onLocate={locate}
        onBack={() => {}}
        onDiscuss={(node) => { discussChild(String(node.id)) }}
        onSummonMindmap={() => { openMindmap(address?.rootDocumentId) }}
        SessionProvider={SessionProvider}
        renderSlot={renderSlot}
        renderSelection={renderSlot}
        t={t}
      />
      {translateOpen && (
        <TranslationDialog
          groups={translateGroups}
          loading={translateLoading}
          failure={translateFailure}
          language={translateLanguage}
          modelKey={translateModelKey}
          busy={translateBusy}
          onLanguage={setTranslateLanguage}
          onModel={setTranslateModelKey}
          onStart={startTranslation}
          onCancel={() => { setTranslateOpen(false) }}
          t={t}
        />
      )}
      {toast !== undefined && (
        <Toast
          key={toast.key}
          tone="success"
          text={t('reading.forkCreated', { quote: excerptQuote(toast.quote) })}
          actions={[toast.fromTranslation
            ? {
                label: t('translation.viewOriginal'),
                // The comparison the reader wants is the original passage, not the child conversation: the
                // translation stays where it is and only the body switches back.
                onClick: () => {
                  setToast(undefined)
                  returnToOriginal()
                },
              }
            : {
                label: t('reading.viewChild'),
                onClick: () => {
                  setToast(undefined)
                  openChild(toast.childSessionId)
                },
              }]}
          holdMs={6000}
          onDone={() => { setToast(current => current?.key === toast.key ? undefined : current) }}
        />
      )}
    </div>
  )
}

/** A one-line excerpt of the created child's quote, for the success toast. */
function excerptQuote(quote: string): string {
  const compact = quote.replace(/\s+/g, ' ').trim()
  return compact.length <= 32 ? compact : `${compact.slice(0, 31)}…`
}

/** The route one translation index records, in the spelling the model select uses. */
function modelKeyOf(index: TranslationIndex): string {
  return JSON.stringify([index.provider, index.model])
}

/**
 * Why the paragraph queue's last batch failed, in the reader's words.
 *
 * Both language layers report it from the translation index's own last error, so a quota stop reads the
 * same whichever layer the reader is on.
 * @param lastError - the index's most recent engine failure, if any.
 * @param t - dictionary of this domain.
 * @returns the readable reason, or undefined when no batch failed.
 */
function failureReasonOf(lastError: TranslationFailure | undefined, t: ReadingViewProps['t']): string | undefined {
  if (lastError === undefined) return undefined
  return isQuotaFailure(lastError) ? t('translation.failureQuota') : t('translation.failureRequest')
}

/**
 * One wait in seconds, as the activity line reports it.
 * @param ms - milliseconds the last batch took.
 * @returns one decimal below ten seconds, whole seconds above, so a batch reads "1.5" and a long one
 * "22" rather than "22.0".
 */
function secondsOf(ms: number): string {
  const seconds = Math.max(0, ms) / 1000
  return seconds < 10 ? seconds.toFixed(1).replace(/\.0$/, '') : String(Math.round(seconds))
}

/** The title the reading header shows: a file's name, or a web address's host. */
function titleOfAddress(addressText: string | undefined): string {
  return addressText === undefined ? '' : documentName(addressText)
}

/** Scroll to the recorded occurrence when its offset still matches; otherwise search the current text. */
function scrollToAnchor(root: HTMLElement, exact: string, offsetHint: number): void {
  const projected = root.textContent ?? ''
  const start = projected.slice(offsetHint, offsetHint + exact.length) === exact
    ? offsetHint
    : projected.indexOf(exact)
  if (start < 0) return
  const box = textRange(root, start, start + exact.length)?.getBoundingClientRect()
  if (box !== undefined && box.height > 0) root.scrollTop += box.top - root.getBoundingClientRect().top
}

/**
 * The window box one fragment occupies.
 *
 * The browser lays the range out and reports its box. A DOM without range layout — jsdom, which has no
 * such method at all — yields undefined, and the caller then places the popup from the header's lower
 * edge instead of inventing a position. The other silent case is a fragment the projection no longer
 * holds: `textRange` answers null for offsets past its text.
 * @param root - element whose text content is the projection the offsets index.
 * @param selection - fragment measured in that projection.
 * @returns the fragment's box, or undefined when nothing was laid out for it.
 */
function fragmentBox(root: HTMLElement | null, selection: FragmentRange): DOMRect | undefined {
  if (root === null) return undefined
  const range = textRange(root, selection.start, selection.end)
  if (range === null) return undefined
  return typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : undefined
}

/**
 * The body one loaded content renders.
 *
 * The format is the content source's answer about what it actually produced, so the branch is on it and
 * never on the address's spelling. A format the view cannot render is refused with a notice rather than
 * shown as an empty document: `html` is refused as a web body, whose projection renderer is not part of
 * this view yet, and anything else under the reader's own "unsupported format" words.
 * @param load - the committed content.
 * @param labels - markdown chrome copy.
 * @param t - dictionary of this domain.
 * @param pdfReader - reader state for a PDF; absent for every other format.
 * @returns the body, or the refusal notice.
 */
function renderBody(
  load: Extract<ReadingLoadState, { kind: 'ready' }>,
  labels: MarkdownLabels,
  t: ReadingViewProps['t'],
  pdfReader: PdfReader | undefined,
  inplace?: InPlaceSource | undefined,
): ReactNode {
  if (load.format === 'pdf' && load.pages !== undefined) return <PdfPages pages={load.pages} reader={pdfReader} inplace={inplace} t={t} />
  if (load.format === 'markdown') return <MarkdownText text={load.text} labels={labels} />
  if (load.format === 'text') return <pre className="bq-reading-text">{load.text}</pre>
  if (load.format === 'html') return <span className="bq-reading-failure" role="alert">{t('reading.webBodyUnavailable')}</span>
  return <span className="bq-reading-failure" role="alert">{t('reading.unsupportedFormat')}</span>
}

/**
 * The copy one failed load reports.
 *
 * The refusals this domain can name itself get their own copy: a format the view cannot render, an
 * address no source answers for, and an address that is not one at all. Everything else is the read's own
 * reason, passed through.
 * @param failure - the recorded failure.
 * @param t - dictionary of this domain.
 * @returns the notice to show.
 */
function failureText(failure: ReadingLoadFailure, t: ReadingViewProps['t']): string {
  if (failure.code === 'unsupported-format') return t('reading.unsupportedFormat')
  if (failure.code === 'content-source-unavailable') return t('reading.sourceUnavailable')
  if (failure.code === 'unsupported-address') return failure.message
  return t('reading.readFailed', { reason: failure.message })
}

/** Failure code of one failed read, when the failure carries one. */
function codeOf(cause: unknown): string {
  if (cause instanceof Error && 'code' in cause && typeof cause.code === 'string') return cause.code
  return 'read-failed'
}

/**
 * Whether two measurements are the same draft.
 *
 * A pointer or key release re-measures the selection that has not moved, so a draft keeps its identity
 * while it names the same fragment of the rendered projection.
 * @param current - fragment the draft on screen belongs to, or undefined when the draft is cleared.
 * @param next - fragment just measured, or undefined when the selection no longer forms one.
 * @returns whether the draft already holds this fragment.
 */
function sameFragment(current: FragmentRange | undefined, next: FragmentRange | undefined): boolean {
  if (current === next) return true
  if (current === undefined || next === undefined) return false
  return current.start === next.start && current.end === next.end && current.text === next.text
}

/**
 * The address an entry spelled, or undefined when it is not one the reading view can open.
 *
 * A scheme the view cannot read (`file:`, `ftp:`, `javascript:`) is refused here rather than handed to a
 * source as a path: the reader is told, instead of being shown a failed read of the wrong thing.
 * @param raw - the address as the entry spelled it.
 * @returns the content address, or undefined when the spelling is refused.
 */
function addressOf(raw: string): ContentAddress | undefined {
  try {
    return parseContentAddress(raw)
  } catch {
    return undefined
  }
}
