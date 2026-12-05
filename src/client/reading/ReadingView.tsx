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
import { PdfPages } from '../pdf/PdfPages.tsx'
import { PdfToolbar } from '../pdf/PdfToolbar.tsx'
import { usePdfReader, type PdfReader } from '../pdf/use-pdf-reader.ts'
import {
  contentAddressText,
  contentRootId,
  parseContentAddress,
  type ContentAddress,
} from '../content-source/content-address.ts'
import type { ContentFormat } from '../content-source/content-source.ts'
import { documentName } from '../document-title.ts'
import type { FragmentAnchorCandidate, LineagePanelInjected } from '../panel/LineagePanel.tsx'
import { lineageTree, type LineageTreeNode } from '../panel/lineage-tree.ts'
import { ReadingHeader } from './ReadingHeader.tsx'
import { INTERACTION_NS } from '../locales.interaction.ts'
import { observeSelection } from '../selection/observe-selection.ts'
import type { FragmentRange } from '../selection/range-text.ts'
import { clampPopupPosition, type PopupPosition } from '../selection/popup-position.ts'
import { SelectionPopup } from '../selection/SelectionPopup.tsx'
import type { SourcePinInjected } from '../selection/SourcePin.tsx'
import { textRange } from '../selection/text-range.ts'
import { DiscussionPane, DISCUSSION_SLOT } from './DiscussionPane.tsx'
import type { ReadingDiscussion } from './discussion.ts'
import { droppedPath, dropsPath } from './drop-path.ts'
import { marginaliaMarkers, type MarginaliaMarker } from './marginalia-model.ts'
import { Marginalia } from './Marginalia.tsx'
import type { ReadingLoadFailure, ReadingLoadState, ReadingStoreHandle } from './reading-store.ts'
import type { DocumentRequest } from './request.ts'

/** `main` slot key of the reading view; distinct from every other center-panel owner. */
export const READING_PANEL_ID = 'better-quotes-reading' as MainPanelId

/** The fragment popup's width, as its stylesheet declares it. */
const SELECTION_POPUP_WIDTH = 320

/**
 * The popup's height, as the tallest content it renders: a quoted paragraph at the 6em cap, the question
 * input, and the action row. The clamp only needs the box to decide whether the popup fits under the
 * fragment, so the bound is deliberately generous.
 */
const SELECTION_POPUP_HEIGHT = 200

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
  & PropsRenderSlots<typeof DISCUSSION_SLOT>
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
    pickDocument, confirmQuoteFork, openChild, highlightSupported, paintHighlight, childrenOf, treeOf,
    parentOf, measure, jumpToChild, discussChild, focusFragment, sourcePin, locateSource,
    openSession, openMindmap, SessionProvider, renderSlot, t,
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
  const location = useStore(state => state.location)
  // The layout effect reads the location without re-running on every move, so the current value reaches
  // it through this mirror.
  const locationRef = useRef(location)
  locationRef.current = location
  const discussion = props.useDiscussion(value => value)
  const summaries = useSessions(state => state.byId)
  const [scrollRevision, setScrollRevision] = useState(0)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  // Where the quote popup opens. It is measured, not derived: only the browser knows where the fragment
  // it quotes ended up on screen.
  const [popupPosition, setPopupPosition] = useState<PopupPosition | undefined>(undefined)
  const [toast, setToast] = useState<{
    readonly key: number
    readonly quote: string
    readonly childSessionId: string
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
  const pdfReader = usePdfReader({ pages: pdfPages, bodyRef, selectionActive: selection !== undefined })

  // Whether the recorded page is still waiting for a measured layout to be put back.
  const restoring = useRef(false)
  // The view keeps the shared location current as the reader pages through a live document. Cards that
  // cannot be navigated yet report nothing: the page they show is where they were mounted, and the
  // recorded page is still to be put back under the reader. While that put-back is pending, the reader's
  // initial page is not a position the reader chose.
  useEffect(() => {
    if (pdfReader?.mode !== 'live') return
    if (restoring.current) {
      // While the recorded page is still being put back, the reader's initial page is not a choice; a
      // move away from that page, though, is the reader's own — a document that never reports its size
      // (rasterized image pages, a failed first raster) would otherwise hold this wait forever.
      if (pdfReader.currentPage === unmeasuredPage.current) return
      restoring.current = false
    }
    const page = pdfReader.currentPage
    if (location?.page === page) return
    actions.setLocation({ page })
  }, [actions, location?.page, pdfReader, pdfReader?.currentPage])

  // The page cards mount onto the top of the document: when the reader comes back to the reading view,
  // or when the same document loads again. The recorded page is put back when they mount — page one too,
  // because the scroll offset the body happens to have is not where the reader was. A page this document
  // has no cards for — or no pages at all, for a text document — moves nothing. Until the reader has
  // rasterized one page the cards stand at the assumed page size, and every card changes height when the
  // document's real size lands, so a page put back before that is put back again then.
  const cardsShown = useRef(false)
  const unmeasuredPage = useRef<number | undefined>(undefined)
  // The layout the recorded page was last put back against.
  const appliedGeometry = useRef<string | undefined>(undefined)
  // The toolbar's page control is the reader's own move: it records the page and drops a put-back still
  // waiting for its layout, because that put-back would drag the reader back to the page they left.
  const toolbarReader = useMemo(() => pdfReader === undefined ? undefined : {
    ...pdfReader,
    goToPage: (page: number) => {
      restoring.current = false
      unmeasuredPage.current = undefined
      pdfReader.goToPage(page)
      actions.setLocation({ page })
    },
  }, [actions, pdfReader])
  useLayoutEffect(() => {
    const shown = pdfReader?.mode === 'live'
    const mounted = shown && !cardsShown.current
    cardsShown.current = shown
    if (!shown || pdfReader === undefined) {
      unmeasuredPage.current = undefined
      restoring.current = false
      return
    }
    // Cards settle in two steps: the reading column's width gives them their display size, and the first
    // raster gives them the document's own height. A page put back against a moment's layout is displaced
    // by every later step, so the recorded page is remembered and put back whenever either step changes.
    const key = readingGeometryKey(pdfReader)
    if (mounted) unmeasuredPage.current = locationRef.current?.page
    const page = unmeasuredPage.current
    if (page === undefined) {
      restoring.current = false
      return
    }
    if (!restoresGeometry(appliedGeometry.current, key, mounted)) {
      restoring.current = true
      return
    }
    appliedGeometry.current = key
    pdfReader.goToPage(page)
    if (pdfReader.pageSize !== undefined) {
      unmeasuredPage.current = undefined
      restoring.current = false
    } else {
      restoring.current = true
    }
  }, [pdfReader])

  const addressText = address === undefined ? undefined : contentAddressText(address.address)
  const documentTitle = titleOfAddress(addressText)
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
      currentNodeId: nodeId ?? String(address.rootDocumentId),
      context: 'document',
      reads: { childrenOf, treeOf, parentOf },
      displayTitle: (childSessionId: string) => summaries[SessionId(childSessionId)]?.displayTitle,
      documentTitle,
      discussable: true,
    })
    // Titles and tombstones follow the bridge, so a rewritten file re-derives the same rows.
  }, [address, childrenOf, documentTitle, lineageState, nodeId, parentOf, summaries, treeOf])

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
    if (root === null) return
    return scrollToAnchor(root, request.locate.exact, request.locate.offsetHint)
  }, [address, load, request])

  useEffect(() => {
    // A new projection invalidates the previous document's fragment mirror; beginLoad already dropped
    // the stored draft, and the token an in-flight attempt binds to must not outlive its document.
    draftFragment.current = undefined
    setFailure(undefined)
    const root = bodyRef.current
    if (root === null) return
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
  }, [actions, text])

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

  const confirm = (): void => {
    // A web fragment's quote-fork needs the web source's snapshot leg, so the reading view offers none
    // until that leg ships: the selection stays, and nothing is claimed about it.
    if (pending || selection === undefined || address === undefined || load.kind !== 'ready') return
    if (address.address.kind !== 'document') return
    const attempt = draftFragment.current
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
        setToast({ key: toastKey.current, quote, childSessionId: result.childSessionId })
      },
      (cause: unknown) => { settleFailure(attempt, cause) },
    )
  }

  const cancel = (): void => {
    setFailure(undefined)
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
          pdfControls={toolbarReader === undefined ? undefined : <PdfToolbar reader={toolbarReader} t={t} />}
          seed={request?.seed === true ? request.path : undefined}
          seedKey={request?.seed === true ? request.key : undefined}
          onOpen={openDocument}
          onBrowse={pickDocument}
          onBack={closeDocument}
          onCopyPath={copyPath}
          t={t}
        />
        {!highlightSupported && <span className="bq-reading-notice">{t('reading.highlightUnsupported')}</span>}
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
            onScroll={() => { setScrollRevision(current => current + 1) }}
          >
            {load.kind === 'ready' && renderBody(load, labels, t, pdfReader)}
          </div>
        </div>
        {selection !== undefined && (
          <SelectionPopup
            quote={selection.text}
            question={question}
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
        t={t}
      />
      {toast !== undefined && (
        <Toast
          key={toast.key}
          tone="success"
          text={t('reading.forkCreated', { quote: excerptQuote(toast.quote) })}
          actions={[{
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

/** The title the reading header shows: a file's name, or a web address's host. */
function titleOfAddress(addressText: string | undefined): string {
  return addressText === undefined ? '' : documentName(addressText)
}

/**
 * Scroll to the recorded occurrence when its offset still matches; otherwise search the current text.
 *
 * The page under the occurrence may still be rendering at the assumed size when the reader asks to
 * locate, so the first alignment is taken against a layout that is about to change. The returned
 * dispose stops a bounded re-alignment that follows the settling layout, so the occurrence ends up at
 * the top of the reading column instead of just above it.
 * @param root - element whose text is the projection the offsets index.
 * @param exact - the recorded fragment text.
 * @param offsetHint - the fragment's offset in the projection when it was quoted.
 * @returns a function that stops the re-alignment.
 */
function scrollToAnchor(root: HTMLElement, exact: string, offsetHint: number): () => void {
  const projected = root.textContent ?? ''
  const start = projected.slice(offsetHint, offsetHint + exact.length) === exact
    ? offsetHint
    : projected.indexOf(exact)
  if (start < 0) return () => {}
  const align = (): boolean => {
    const box = textRange(root, start, start + exact.length)?.getBoundingClientRect()
    // A page that has not been laid out yet answers with no box (or a zero one); the layout is still
    // settling, so the next attempt asks again until the budget runs out.
    if (box === undefined || box.height <= 0) return false
    const offset = box.top - root.getBoundingClientRect().top
    if (Math.abs(offset) <= 1) return true
    root.scrollTop += offset
    return false
  }
  align()
  let tries = 0
  const timer = window.setInterval(() => {
    tries += 1
    if (align() || tries >= 8) window.clearInterval(timer)
  }, 250)
  // The reader moving the page themselves ends the reveal: a correction must never drag them back.
  const stop = (): void => { window.clearInterval(timer) }
  const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
  for (const type of events) root.addEventListener(type, stop, { passive: true, once: true })
  return () => {
    window.clearInterval(timer)
    for (const type of events) root.removeEventListener(type, stop)
  }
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
): ReactNode {
  if (load.format === 'pdf' && load.pages !== undefined) return <PdfPages pages={load.pages} reader={pdfReader} t={t} />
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
