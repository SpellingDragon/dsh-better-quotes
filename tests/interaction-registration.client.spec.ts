// @vitest-environment jsdom
/** The registered surfaces: center panel, document entry, quote-fork path, lineage tab, and card. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { AttachmentId } from '@deepseek-ai/dsh-attachment'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { captureDocumentAnchor, contentHash } from '../src/lineage/anchor.ts'
import { parseLineageMetadata } from '../src/lineage/metadata.ts'
import {
  TRANSLATION_ENGINE_CLOSE,
  TRANSLATION_ENGINE_OPEN,
  parseTranslationBatch,
  parseTranslationEnvelope,
  type TranslationEngineManifest,
} from '../src/lineage/translation.ts'
import { LINEAGE_BRIDGE_FILE } from '../src/lineage/transport.ts'
import type { LineageBridge } from '../src/lineage/types.ts'
import { registerInteraction } from '../src/client/interaction.ts'
import type { LineageBridgeView } from '../src/client/lineage-bridge.ts'
import type { ContentSource } from '../src/client/content-source/content-source.ts'
import { webSourceIdentity } from '../src/client/content-source/web-content-source.ts'
import { INTERACTION_NS, interactionZh } from '../src/client/locales.interaction.ts'
import { QUOTE_FORK_RULE_ID } from '../src/client/quote-fork-rule.ts'
import { AttachmentEntry, type AttachmentEntryInjected } from '../src/client/reading/AttachmentEntry.tsx'
import { READING_PANEL_ID, ReadingView, type ReadingViewInjected, type ReadingViewProps } from '../src/client/reading/ReadingView.tsx'
import { planTextUnits, type TranslationOpenRequest } from '../src/client/reading/translation.ts'
import { DISCUSSION_SLOT, EmbeddedDiscussion, TRANSLATION_SELECTION_SLOT } from '../src/client/reading/DiscussionPane.tsx'
import type { LineagePanelInjected } from '../src/client/panel/LineagePanel.tsx'
import { LineageTab, type LineageTabInjected, type LineageTabProps } from '../src/client/panel/LineageTab.tsx'
import type { DocumentEntryInjected } from '../src/client/reading/DocumentEntry.tsx'
import type { QuoteForkSourceInjected } from '../src/client/QuoteForkSource.tsx'
import { SourcePinHeader, type SourcePinHeaderInjected } from '../src/client/selection/SourcePin.tsx'
import type { SessionSelectionInjected } from '../src/client/selection/SessionSelection.tsx'
import { FRAGMENT_HIGHLIGHT_NAME } from '../src/client/styles.interaction.ts'
import { createStubRuntime, hookOfSource, page, pendingReadingRequest, registeredReadingProps, translate, type StubRuntime } from './interaction-fixture.client.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    Tag: ({ children }: { children?: unknown }) => createElement('span', null, children as never),
    Tooltip: ({ children }: { children?: unknown }) => children,
    IconContextInjectionOutlineRegular: () => null,
    Toast: ({ text, actions }: {
      text: string
      actions?: readonly { label: string; onClick: () => void }[]
    }) => createElement(
      'div',
      { 'data-toast': '' },
      createElement('span', null, text),
      ...(actions ?? []).map((action, index) => createElement(
        'button', { key: index, type: 'button', onClick: action.onClick }, action.label,
      )),
    ),
  }
})

const runtimes: StubRuntime[] = []

/** DOM a case appended outside React, removed again with the range layout. */
const attached: HTMLElement[] = []

/** Stand-in for the browser's `Highlight` constructor: it only records the ranges it was handed. */
class FakeHighlight {
  constructor(...ranges: readonly Range[]) {
    this.ranges = ranges
  }
  readonly ranges: readonly Range[]
}

/** The browser's highlight registry, so a fragment selection's mark is observable. */
const highlights = new Map<string, unknown>()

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
  Object.assign(globalThis, { Highlight: undefined, CSS: undefined, __DSH_HOST_PATHS__: undefined, localStorage: undefined })
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  vi.restoreAllMocks()
  removeRangeLayout()
  for (const node of attached.splice(0)) node.remove()
  cleanup()
})

/** No session summaries: a case that needs display titles supplies them itself. */
const NO_SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }

/**
 * Give `Range` the two layout methods jsdom omits, so the production fragment measurement can run.
 *
 * Both are removed again after the case; they exist only because a browser reports boxes and jsdom
 * reports none.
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

function start(options: Parameters<typeof createStubRuntime>[0] = {}): StubRuntime {
  const runtime = createStubRuntime(options)
  registerInteraction(runtime.ctx)
  runtimes.push(runtime)
  return runtime
}

/** The fragment the reading view submits: the anchor is captured over the rendered projection. */
const projected = 'Alpha beta gamma'
const fragment = { start: 6, end: 10 }

/** Seat the remote session face the fixture omits; the translation engine selects its model through it. */
function seatRemoteSession(runtime: StubRuntime): { readonly selectModel: ReturnType<typeof vi.fn> } {
  const selectModel = vi.fn(async () => ({ ok: true as const }))
  ;(runtime.ctx as unknown as { remote: { session: unknown } }).remote.session = { selectModel }
  return { selectModel }
}

/** The engine keys' storage, seated for a case: jsdom as vitest loads it exposes no localStorage. */
const engineStore = new Map<string, string>()

/** Seat a localStorage the production storage helpers can read and write. */
function seatLocalStorage(): void {
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string): string | null => engineStore.get(key) ?? null,
      setItem: (key: string, value: string): void => { engineStore.set(key, value) },
      removeItem: (key: string): void => { engineStore.delete(key) },
    },
  })
}

/** The translation the engine cases ask to open: a two-block document keyed as one translation id. */
function translationRequest(): TranslationOpenRequest {
  return {
    documentPath: '/notes.md',
    rootDocumentId: '/notes.md',
    contentHash: 'a'.repeat(64),
    translationId: 'tr-1',
    language: 'zh',
    languageLabel: '中文',
    provider: 'zai',
    model: 'glm-5.3',
    modelName: 'GLM-5.3',
    units: planTextUnits('# Title\n\nbody'),
    firstUnitId: 'block-1',
  }
}

/**
 * One bridge whose document quotes the same fragment three times: two live children and, as the newest
 * edge, a tombstoned one whose session is gone.
 */
function readingBridge(): LineageBridge {
  const anchor = { exact: 'beta', prefix: 'Alpha ', suffix: ' gamma', offsetHint: 6 }
  return {
    version: 1,
    generatedAt: '2026-04-01T00:00:00.000Z',
    forest: [{
      root: { kind: 'document', path: '/notes.txt', contentHash: 'hash-1' },
      nodes: [
        { id: '/notes.txt', kind: 'document' },
        { id: 'child-1', kind: 'session', title: 'First fork' },
        { id: 'child-2', kind: 'session', title: 'Second fork' },
        { id: 'child-3', kind: 'session', title: 'Deleted fork', tombstone: true },
      ],
      edges: [
        { from: '/notes.txt', to: 'child-1', quote: 'beta', anchor },
        { from: '/notes.txt', to: 'child-2', quote: 'beta', anchor },
        { from: '/notes.txt', to: 'child-3', quote: 'beta', anchor },
      ],
    }],
  }
}

/**
 * Answer the two boxes jsdom has no layout for: the reading scrollport and the quoted fragment in it.
 *
 * The production measurement runs in the registered panel, so a case that expects margin markers and
 * viewport rows has to report boxes the way a browser would.
 */
function installReadingLayout(): void {
  const box = (top: number, bottom: number): DOMRect =>
    ({ top, left: 0, bottom, right: 200, width: 200, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(box(0, 400))
  installRangeLayout(box(10, 30))
}

/**
 * One layout box, in the shape the browser reports it.
 * @param top - top edge in the surface's coordinates.
 * @param bottom - bottom edge in the same coordinates.
 * @param right - right edge; wide enough for one line of a transcript row.
 * @returns the rectangle jsdom does not compute.
 */
function boxOf(top: number, bottom: number, right = 200): DOMRect {
  return { top, left: 0, bottom, right, width: right, height: bottom - top, x: 0, y: top, toJSON: () => ({}) } as DOMRect
}

/**
 * Answer the boxes of a range, which jsdom never lays out.
 * @param lookup - boxes for one range, usually chosen by the text that range covers.
 */
function installRangeBoxes(lookup: (range: Range) => readonly DOMRect[]): void {
  const proto = Range.prototype as unknown as Record<string, unknown>
  proto.getClientRects = function (this: Range): readonly DOMRect[] { return lookup(this) }
  proto.getBoundingClientRect = function (this: Range): DOMRect { return lookup(this)[0] ?? boxOf(0, 0) }
}

/**
 * Install the transcript surface the lineage tab measures: the chat scrollport and one rendered chat row
 * per measured message.
 *
 * The production measurement asks the scrollport for its visible box and each row's quoted range for its
 * boxes, so both are answered here. A row's own box is never measured, and reports no area.
 * @param rows - rendered chat row text per message id.
 * @param viewport - visible box of the scrollport.
 */
function installTranscript(rows: Readonly<Record<string, string>>, viewport: DOMRect): void {
  const scrollport = document.createElement('div')
  scrollport.setAttribute('data-conversation-scroll', '')
  const boxes = new Map<Element, DOMRect>([[scrollport, viewport]])
  for (const [messageId, text] of Object.entries(rows)) {
    const row = document.createElement('div')
    row.dataset.chatNodeKey = messageId
    row.textContent = text
    scrollport.appendChild(row)
    boxes.set(row, boxOf(0, 0))
  }
  document.body.appendChild(scrollport)
  attached.push(scrollport)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element): DOMRect {
    return boxes.get(this) ?? boxOf(0, 0)
  })
}

/**
 * Every bridge read issued so far, with the session identity it was addressed under.
 * @param runtime - the started registration.
 * @returns the reads of the lineage bridge file, in read order.
 */
function bridgeReads(runtime: StubRuntime): { path: string; sessionId: string }[] {
  return runtime.readSessions.filter(entry => entry.path === LINEAGE_BRIDGE_FILE)
}

/**
 * The bridge view the registered lineage surfaces read.
 * @param runtime - the started registration.
 * @returns the published view, or undefined while no session is reconciled or the read failed.
 */
function lineageView(runtime: StubRuntime): LineageBridgeView | undefined {
  return runtime.face<LineageTabInjected>('sidebar.right.pane.tab', 'better-quotes-lineage').hooks.lineage.getSnapshot().view
}

/**
 * Props of the registered lineage tab, over the apply world's own inject face.
 *
 * The tab is the conversation-side landing place, so this is the production path from a render into the
 * shared bridge reads: the framework hook subscribes to the snapshot the apply world reconciled.
 * @param runtime - the started registration.
 * @param sessionId - session the tab is open in.
 * @param sessions - session summaries the framework hook answers with.
 * @returns the composed props of that tab.
 */
function registeredTabProps(runtime: StubRuntime, sessionId: string, sessions: SessionListState): LineageTabProps {
  const face = runtime.face<LineageTabInjected>('sidebar.right.pane.tab', 'better-quotes-lineage')
  return {
    sessionId: SessionId(sessionId),
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(sessions),
    ...face,
    useLineage: hookOfSource(face.hooks.lineage),
    t: translate,
  } as unknown as LineageTabProps
}

/** One quote-fork of the transcript's own session, anchored to a rendered chat row. */
interface TranscriptQuote {
  readonly to: string
  readonly title: string
  readonly messageId: string
  readonly exact: string
  readonly offsetHint: number
  readonly seq: number
}

/**
 * One bridge in which the transcript's session quote-forked its children out of rendered messages.
 * @param quoted - the quote-forks of `session-1`, in the order the Host wrote them.
 * @returns the bridge document the Host writes.
 */
function transcriptBridge(quoted: readonly TranscriptQuote[]): LineageBridge {
  return {
    version: 1,
    generatedAt: '2026-04-01T00:00:00.000Z',
    forest: [{
      root: { kind: 'document', path: '/notes.txt', contentHash: 'hash-1' },
      nodes: [
        { id: '/notes.txt', kind: 'document' },
        { id: 'session-1', kind: 'session', title: 'Parent session' },
        ...quoted.map(entry => ({ id: entry.to, kind: 'session' as const, title: entry.title })),
      ],
      edges: [
        { from: '/notes.txt', to: 'session-1', quote: 'Alpha', anchor: { exact: 'Alpha', prefix: '', suffix: '', offsetHint: 0 } },
        ...quoted.map(entry => ({
          from: 'session-1',
          to: entry.to,
          quote: entry.exact,
          anchor: { messageId: entry.messageId, seq: entry.seq, exact: entry.exact, offsetHint: entry.offsetHint },
        })),
      ],
    }],
  }
}

/**
 * One bridge in which a session quote-forked a child out of one of its own messages.
 * @returns the bridge document the Host writes.
 */
function sessionParentBridge(): LineageBridge {
  return {
    version: 1,
    generatedAt: '2026-04-01T00:00:00.000Z',
    forest: [{
      root: { kind: 'document', path: '/notes.txt', contentHash: 'hash-1' },
      nodes: [
        { id: '/notes.txt', kind: 'document' },
        { id: 'parent-1', kind: 'session', title: 'Parent session' },
        { id: 'child-9', kind: 'session', title: 'Nested fork' },
      ],
      edges: [
        { from: '/notes.txt', to: 'parent-1', quote: 'Alpha', anchor: { exact: 'Alpha', prefix: '', suffix: '', offsetHint: 0 } },
        {
          from: 'parent-1',
          to: 'child-9',
          quote: 'beta',
          anchor: { messageId: 'message-9', seq: 3, exact: 'beta', offsetHint: 6 },
        },
      ],
    }],
  }
}

/** Let a notification a released watch may still hold run to completion, then look again. */
async function settleNotifications(): Promise<void> {
  await new Promise<void>((resolve) => { setTimeout(resolve, 0) })
  await new Promise<void>((resolve) => { setTimeout(resolve, 0) })
}

/**
 * The source pin a full-screen child wears in its session header, over the registered contribution.
 *
 * The pin arrives through `conversation.session.header.actions`, which is the surface the client renders
 * above a child session opened on its own; its gestures are the registered apply-world callbacks.
 * @param runtime - the started registration.
 * @param sessionId - child session whose pin is wanted.
 * @returns the rendered header pin.
 */
function renderHeaderPin(runtime: StubRuntime, sessionId: string) {
  const header = runtime.face<SourcePinHeaderInjected>('conversation.session.header.actions')
  const props = {
    ...header,
    useLineage: hookOfSource(header.hooks.lineage),
    sessionId,
    t: translate,
  } as unknown as Parameters<typeof SourcePinHeader>[0]
  return render(createElement(SourcePinHeader, props))
}

describe('interaction registration', () => {
  it('registers the root scoped main panel and selects it when a document opens', () => {
    const runtime = start()

    const registration = runtime.registration('main')
    expect(registration?.key).toBe(READING_PANEL_ID)
    expect(pendingReadingRequest(runtime)).toBeUndefined()

    runtime.face<ReadingViewInjected>('main').openDocument('/notes.md')

    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(pendingReadingRequest(runtime)).toMatchObject({ path: '/notes.md', seed: false })
  })

  it('returns to the conversation through the registered panel inject face', () => {
    const runtime = start()
    const face = runtime.face<ReadingViewInjected>('main')

    face.openDocument('/notes.md')
    face.closeDocument()

    expect(runtime.selections).toEqual([READING_PANEL_ID, null])
  })

  it('removes the reading panel contribution and its styles on disposal', () => {
    const runtime = start({ pages: [page('text')] })
    expect(document.getElementById('dsh-better-quotes-interaction-styles')).not.toBeNull()

    runtime.dispose()

    expect(runtime.registration('main')).toBeUndefined()
    expect(document.getElementById('dsh-better-quotes-interaction-styles')).toBeNull()
  })

  it('reports a failure when no session identity can be obtained to open a document', async () => {
    // Nothing is selected, the catalog is empty, and the Host refuses the session a read would be issued
    // under: this is the one state where a document genuinely cannot be addressed.
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const runtime = start({ sessionId: undefined, createError: new Error('create refused') })
    const face = runtime.face<ReadingViewInjected>('main')

    face.openDocument('/notes.md')

    expect(runtime.selections).toEqual([READING_PANEL_ID])
    await expect(face.loadDocument('/notes.md')).rejects.toThrow(interactionZh['reading.noSession'])
    expect(runtime.pageReads).toEqual([])
  })

  it('opens a document without a selected session through the workspace catalogued session', async () => {
    const runtime = start({ sessionId: undefined, catalog: ['session-4'], byPath: { '/notes.txt': [page(projected)] } })
    const face = runtime.face<ReadingViewInjected>('main')

    face.openDocument('/notes.txt')
    const document = await face.loadDocument('/notes.txt')

    // The read is addressed under the workspace's own session, and no session had to exist for the reader
    // to open a document: the panel then renders the body the read returned.
    expect(document.sessionId).toBe('session-4')
    expect(runtime.readSessions).toContainEqual({ path: '/notes.txt', sessionId: 'session-4' })
    expect(runtime.sessions.create).not.toHaveBeenCalled()

    const props = registeredReadingProps(runtime, NO_SESSIONS) as unknown as ReadingViewProps
    const ui = render(createElement(ReadingView, props))
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(projected) })
  })

  it('provisions one reading session for a workspace that has none', async () => {
    const runtime = start({ sessionId: undefined, byPath: { '/notes.txt': [page(projected)] } })
    const face = runtime.face<ReadingViewInjected>('main')

    face.openDocument('/notes.txt')
    const first = await face.loadDocument('/notes.txt')
    const second = await face.loadDocument('/notes.txt')

    // One blank session for the workspace, reused by every read after it, and never opened as a chat.
    expect(runtime.sessions.create).toHaveBeenCalledOnce()
    expect(first.sessionId).toBe('child-1')
    expect(second.sessionId).toBe('child-1')
    expect(runtime.opened).toEqual([])
    expect(new Set(runtime.readSessions.map(entry => entry.sessionId))).toEqual(new Set(['child-1']))
  })

  it('opens a document through the registered panel inject face and pages the workspace file read', async () => {
    const runtime = start({
      pages: [page('first line', { lines: 1, eof: false }), page('second line', { offset: 2, lines: 1, eof: true })],
    })
    const face = runtime.face<ReadingViewInjected>('main')

    face.openDocument('/notes.md')
    const document = await face.loadDocument('/notes.md')

    expect(runtime.pageReads.filter(read => read.path === '/notes.md')).toEqual([
      { path: '/notes.md', offset: 1 },
      { path: '/notes.md', offset: 2 },
    ])
    expect(document.text).toBe('first line\nsecond line')
    expect(document.version).toBe('v1')
    expect(document.contentHash).toMatch(/^[0-9a-f]{64}$/)
    expect(document.sessionId).toBe('session-1')
  })

  it('seats one reading store handle shared by the panel registration', () => {
    const runtime = start()

    const main = runtime.registration('main')
    expect(main?.store).toBeDefined()
    expect(runtime.localeRegistrations).toEqual([INTERACTION_NS])
    expect(runtime.registration('sidebar.right.tab.files.actions')?.store).toBeUndefined()
  })

  it('registers the file tree document entry and the reading command', () => {
    const runtime = start()

    const entry = runtime.face<DocumentEntryInjected>('sidebar.right.tab.files.actions')
    entry.openReadingEntry('/workspace/docs')

    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(pendingReadingRequest(runtime)).toMatchObject({ path: '/workspace/docs', seed: true })

    const command = runtime.commands[0]
    expect(command?.id).toBe('betterQuotes.readDocument')
    const resolved = command?.resolve()
    expect(resolved?.status).toBe('handled')
    resolved?.run?.()
    expect(runtime.selections).toEqual([READING_PANEL_ID, READING_PANEL_ID])
  })

  it('opens the host file picked in the native dialog through the registered reading panel', () => {
    const runtime = start()
    Object.assign(globalThis, { __DSH_HOST_PATHS__: { pathFor: () => '/Users/reader/notes.md' } })
    const command = runtime.commands.find(candidate => candidate.id === 'betterQuotes.openAnyFile')
    expect(command).toBeDefined()

    const resolved = command?.resolve()
    expect(resolved?.status).toBe('handled')
    resolved?.run?.()

    // The dialog is the operating system's own, reached through the hidden file input the command asks for.
    const input = document.querySelector<HTMLInputElement>('[data-bq-document-input]')
    if (input === null) throw new Error('the open any file command created no file input')
    Object.defineProperty(input, 'files', {
      value: [new File(['body'], 'notes.md', { type: 'text/markdown' })],
      configurable: true,
    })
    input.dispatchEvent(new Event('change'))

    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(pendingReadingRequest(runtime)).toMatchObject({ path: '/Users/reader/notes.md', seed: false })
  })

  it('blocks the open any file command without the desktop host path bridge', () => {
    const runtime = start()
    const command = runtime.commands.find(candidate => candidate.id === 'betterQuotes.openAnyFile')

    const resolved = command?.resolve()

    expect(resolved?.status).toBe('blocked')
    expect(resolved?.reason).toBe(interactionZh['reading.commandOpenAnyBlocked'])
    expect(runtime.selections).toEqual([])
    // A browser without the bridge never reaches a dialog, so it never creates one either.
    expect(document.querySelector('[data-bq-document-input]')).toBeNull()
  })

  it('opens a dropped document path through the registered reading inject face', async () => {
    const runtime = start({ pages: [page('dropped body')] })
    const face = runtime.face<ReadingViewInjected>('main')

    // The path arrives resolved from the drop's own payload; the inject face is where every acquisition
    // entry meets, so this is the production open the gesture ends at.
    face.openDroppedPath('/Users/reader/Papers/a b.md')
    const document = await face.loadDocument('/Users/reader/Papers/a b.md')

    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(pendingReadingRequest(runtime))
      .toMatchObject({ path: '/Users/reader/Papers/a b.md', seed: false })
    expect(runtime.pageReads.filter(read => read.path === '/Users/reader/Papers/a b.md'))
      .toEqual([{ path: '/Users/reader/Papers/a b.md', offset: 1 }])
    expect(document.path).toBe('/Users/reader/Papers/a b.md')
    expect(document.text).toBe('dropped body')
  })

  it('reads an absolute path outside the workspace through the registered reading panel', async () => {
    const runtime = start({ pages: [page('outside the workspace')] })
    const face = runtime.face<ReadingViewInjected>('main')

    face.openDocument('/Users/reader/notes.md')
    const document = await face.loadDocument('/Users/reader/notes.md')

    // The path reaches the Remote exactly as the reader named it: the workspace root resolves only a
    // relative path, and a read is not confined to that workspace.
    expect(runtime.pageReads.filter(read => read.path === '/Users/reader/notes.md'))
      .toEqual([{ path: '/Users/reader/notes.md', offset: 1 }])
    expect(document.path).toBe('/Users/reader/notes.md')
    expect(document.text).toBe('outside the workspace')
  })

  it('captures a document anchor from a reading view selection through the registered inject face', async () => {
    const runtime = start({ pages: [page(projected)] })
    const face = runtime.face<ReadingViewInjected>('main')

    face.openDocument('/notes.md')
    await face.loadDocument('/notes.md')
    await face.confirmQuoteFork({ documentPath: '/notes.md', renderedText: projected, sourceText: projected, question: '', ...fragment })

    const prompt = runtime.sessions.prompts[0]?.text ?? ''
    const metadata = parseLineageMetadata(prompt)
    expect(metadata?.anchor).toEqual(captureDocumentAnchor(projected, fragment.start, fragment.end))
    expect(metadata?.quote).toBe('beta')
    expect(metadata?.source).toMatchObject({ kind: 'document', documentPath: '/notes.md' })
    expect(metadata?.parentChain).toEqual([{ kind: 'document', id: '/notes.md' }])
  })

  it('hashes the source text, not the rendered projection, for a markdown document', async () => {
    const source = '# Title\n\nAlpha beta gamma'
    const projection = 'Title\nAlpha beta gamma'
    const offset = projection.indexOf('beta')
    const runtime = start({ pages: [page(source)] })
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.md')
    await face.loadDocument('/notes.md')

    await face.confirmQuoteFork({ documentPath: '/notes.md', renderedText: projection, sourceText: source, start: offset, end: offset + 4, question: '' })

    const metadata = parseLineageMetadata(runtime.sessions.prompts[0]?.text ?? '')
    // D7: the identity hash covers the source bytes; the anchor stays on the projection.
    expect(metadata?.source).toMatchObject({ kind: 'document', contentHash: await contentHash(source) })
    expect(metadata?.source?.kind === 'document' && metadata.source.contentHash).not.toBe(await contentHash(projection))
    expect(metadata?.anchor).toEqual(captureDocumentAnchor(projection, offset, offset + 4))
  })

  it('does not let an in-flight document fork swallow a session fork confirm', async () => {
    const runtime = start({
      sessionId: 'parent-1',
      byPath: { '/notes.md': [page(projected)], [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(sessionParentBridge()))] },
    })
    // Hold sessions.create open so the document confirm stays in flight while the session surface confirms.
    let releaseCreate!: () => void
    const gate = new Promise<void>((resolve) => { releaseCreate = resolve })
    const create = vi.fn(async () => { await gate; return 'child-1' })
    ;(runtime.ctx as unknown as { sessions: { create: unknown } }).sessions.create = create
    const docFace = runtime.face<ReadingViewInjected>('main')
    docFace.openDocument('/notes.md')
    await docFace.loadDocument('/notes.md')
    const docConfirm = docFace.confirmQuoteFork({ documentPath: '/notes.md', renderedText: projected, sourceText: projected, question: '', ...fragment })

    const sessionFace = runtime.face<SessionSelectionInjected>('conversation.input.overlay', 'better-quotes-session-fragment')
    const sessionConfirm = sessionFace.confirmSessionFork({
      sessionId: 'parent-1',
      anchor: { messageId: 'message-9', seq: 3, exact: 'beta', offsetHint: 6 },
      quote: 'beta',
      question: '',
    })
    // The session surface reaches create on its own; the shared guard would have dropped it at one call.
    // The bridge reload before it is asynchronous, so this waits for the second call instead of a tick.
    await waitFor(() => { expect(create).toHaveBeenCalledTimes(2) })
    releaseCreate()
    await Promise.all([docConfirm, sessionConfirm])
  })

  it('creates a quote fork without leaving the reading view through the registered inject face', async () => {
    const runtime = start({ pages: [page(projected)] })
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.md')
    await face.loadDocument('/notes.md')

    const result = await face.confirmQuoteFork({
      documentPath: '/notes.md', renderedText: projected, sourceText: projected, question: 'why?', ...fragment,
    })

    expect(result).toEqual({ childSessionId: 'child-1' })
    expect(runtime.sessions.create).toHaveBeenCalledOnce()
    expect(runtime.sessions.using).toHaveBeenCalledOnce()
    expect(runtime.sessions.prompts[0]?.text).toContain('why?')
    // The durable title is the fragment, not the protocol envelope the model reads.
    expect(runtime.sessions.renames).toEqual([{ sessionId: 'child-1', title: 'beta' }])
    expect(runtime.opened).toEqual([])
  })

  it('records a translation quote under the document root and keeps the reader on the translation', async () => {
    const runtime = start({ pages: [page(projected)] })
    const face = runtime.face<ReadingViewInjected>('main')

    const result = await face.confirmTranslationQuoteFork({
      translationId: 'tr-1',
      unitId: 'block-2',
      unitTextHash: 'body-hash',
      engineSessionId: 'engine-1',
      messageId: 'assistant-3',
      seq: 3,
      rootDocumentId: '/notes.md',
      quote: '译文片段',
      start: 1,
      end: 5,
      question: '为什么这样译？',
    })

    const prompt = runtime.sessions.prompts[0]?.text ?? ''
    const metadata = parseLineageMetadata(prompt)
    expect(result).toEqual({ childSessionId: 'child-1' })
    // The source is the engine answer the translated unit came from, and the marker names the unit with the
    // body hash the quote was measured against.
    expect(metadata?.source).toEqual({ kind: 'session', sessionId: 'engine-1', messageId: 'assistant-3', seq: 3 })
    expect(metadata?.anchor).toEqual({ messageId: 'assistant-3', seq: 3, exact: '译文片段', offsetHint: 1 })
    expect(metadata?.translation).toEqual({ translationId: 'tr-1', unitId: 'block-2', unitTextHash: 'body-hash' })
    // The parent chain starts at the document root: the quote hangs under the translation, never under the
    // engine session that produced it.
    expect(metadata?.parentChain).toEqual([{ kind: 'document', id: '/notes.md' }])
    expect(prompt).toContain('为什么这样译？')
    // Creating the child does not leave the translation: no session is opened and no lineage tab is raised.
    expect(runtime.opened).toEqual([])
    expect(runtime.tabsOpened).toEqual([])
  })

  it('asks the reader to reread the translation index while the variant is open', async () => {
    vi.useFakeTimers()
    try {
      // The engine writes the index after it answers; a watch on a path that does not exist yet never
      // sees it appear, so the reader is told to read again on a beat until the variant closes.
      const runtime = start()
      const onChange = vi.fn()
      const stop = runtime.face<ReadingViewInjected>('main').watchTranslation('tr-1', onChange)

      await vi.advanceTimersByTimeAsync(3000)
      expect(onChange).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(6000)
      expect(onChange).toHaveBeenCalledTimes(3)

      stop()
      await vi.advanceTimersByTimeAsync(9000)
      expect(onChange).toHaveBeenCalledTimes(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it('creates one engine session and selects the chosen model', async () => {
    const runtime = start()
    const { selectModel } = seatRemoteSession(runtime)
    seatLocalStorage()
    engineStore.clear()
    const request = translationRequest()

    const result = await runtime.face<ReadingViewInjected>('main').openTranslation(request)

    expect(result).toEqual({ childSessionId: 'child-1' })
    expect(runtime.sessions.create).toHaveBeenCalledOnce()
    // The engine is a session of its own, never a child of the document: the lineage tree lists
    // quotations, so the session that translates has no row under the document.
    expect(runtime.sessions.create).toHaveBeenCalledWith({})
    expect(selectModel).toHaveBeenCalledWith({ sessionId: 'child-1', provider: 'zai', model: 'glm-5.3' })
    expect(runtime.sessions.renames).toEqual([{ sessionId: 'child-1', title: '译文引擎 · 中文 · GLM-5.3' }])
    // The first message opens with the engine manifest and closes with the first unit's prompt.
    const prompt = runtime.sessions.prompts[0]?.text ?? ''
    expect(prompt.startsWith(TRANSLATION_ENGINE_OPEN)).toBe(true)
    const manifest = parseTranslationEnvelope(TRANSLATION_ENGINE_OPEN, TRANSLATION_ENGINE_CLOSE, prompt) as TranslationEngineManifest
    expect(manifest).toMatchObject({
      translationId: 'tr-1',
      documentPath: '/notes.md',
      rootDocumentId: '/notes.md',
      contentHash: 'a'.repeat(64),
      language: 'zh',
      languageLabel: '中文',
      provider: 'zai',
      model: 'glm-5.3',
      modelName: 'GLM-5.3',
    })
    // The manifest carries the whole plan; the unit texts stay out of it.
    expect(manifest.units).toEqual(request.units.map(({ sourceText: _text, ...entry }) => entry))
    // The first message closes with one single-unit batch over the first unit's source text.
    expect(parseTranslationBatch(prompt)).toEqual({ translationId: 'tr-1', unitIds: ['block-1'] })
    expect(prompt).toContain('{"units":[{"id":"<unit id>","translation":"<translation>"}]}')
    expect(prompt).toContain('翻译成中文')
    expect(prompt).toContain('\n# Title\n</translation_unit>')
  })

  it('does not create a second engine for the same translation id', async () => {
    const runtime = start()
    const { selectModel } = seatRemoteSession(runtime)
    seatLocalStorage()
    engineStore.clear()
    const face = runtime.face<ReadingViewInjected>('main')
    await face.openTranslation(translationRequest())

    const second = await face.openTranslation({ ...translationRequest(), firstUnitId: 'block-2' })

    expect(second).toEqual({ childSessionId: 'child-1' })
    expect(runtime.sessions.create).toHaveBeenCalledOnce()
    expect(selectModel).toHaveBeenCalledOnce()
    expect(runtime.sessions.renames).toEqual([{ sessionId: 'child-1', title: '译文引擎 · 中文 · GLM-5.3' }])
    // Reopening a translation sends no prompt at all: the projection index tells the reading queue
    // which units are still missing, so the engine is never asked to redo a ready page.
    expect(runtime.sessions.prompts).toHaveLength(1)
  })

  it('sends one batch message for the units an existing engine session is asked to translate', async () => {
    const runtime = start()
    seatRemoteSession(runtime)
    seatLocalStorage()
    engineStore.clear()
    const face = runtime.face<ReadingViewInjected>('main')
    await face.openTranslation(translationRequest())

    await face.translateBatch({
      sessionId: 'child-1',
      translationId: 'tr-1',
      units: planTextUnits('# Title\n\nbody').slice(1),
      languageLabel: '中文',
    })

    const prompt = runtime.sessions.prompts[1]?.text ?? ''
    expect(prompt).toContain('{"units":[{"id":"<unit id>","translation":"<translation>"}]}')
    expect(parseTranslationBatch(prompt)).toEqual({ translationId: 'tr-1', unitIds: ['block-2'] })
    expect(prompt).toContain('\nbody\n</translation_unit>')
  })

  it('switches the model of an engine session through the registered face', async () => {
    const runtime = start()
    const { selectModel } = seatRemoteSession(runtime)
    const face = runtime.face<ReadingViewInjected>('main')

    await face.selectTranslationModel({ sessionId: 'child-1', provider: 'zai', model: 'glm-4.6' })

    // The route is the session's own property: no second session, no rename, no prompt.
    expect(selectModel).toHaveBeenCalledWith({ sessionId: 'child-1', provider: 'zai', model: 'glm-4.6' })
    expect(runtime.sessions.create).not.toHaveBeenCalled()
    expect(runtime.sessions.renames).toEqual([])
    expect(runtime.sessions.prompts).toEqual([])
  })

  it('reports a refused model switch instead of resolving it', async () => {
    const runtime = start()
    const { selectModel } = seatRemoteSession(runtime)
    selectModel.mockResolvedValueOnce({ ok: false, error: { code: 'model/unknown', message: 'no such model' } })

    await expect(runtime.face<ReadingViewInjected>('main')
      .selectTranslationModel({ sessionId: 'child-1', provider: 'zai', model: 'nope' }))
      .rejects.toThrow('model/unknown: no such model')
  })

  it('opens the lineage tab for the forked child after it becomes active', async () => {
    const runtime = start()

    runtime.face<ReadingViewInjected>('main').openChild('child-1')

    await waitFor(() => {
      expect(runtime.tabsOpened).toEqual([{ sessionId: 'child-1', kind: 'better-quotes-lineage' }])
    })
  })

  it('does not auto-open the lineage tab for a plain session navigation', () => {
    const runtime = start()
    const face = runtime.face<ReadingViewInjected>('main')

    face.openSession('child-9')

    expect(runtime.opened).toEqual(['child-9'])
    expect(runtime.tabsOpened).toEqual([])
  })

  it('does not invent a tree node before the bridge lists a forked child', async () => {
    const bridge: LineageBridge = {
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
    const runtime = start({
      byPath: {
        '/notes.txt': [page(projected)],
        [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(bridge))],
      },
    })
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.txt')
    await face.loadDocument('/notes.txt')
    await face.confirmQuoteFork({ documentPath: '/notes.txt', renderedText: projected, sourceText: projected, question: '', ...fragment })

    const props = registeredReadingProps(runtime, NO_SESSIONS) as unknown as ReadingViewProps
    const ui = render(createElement(ReadingView, props))
    await waitFor(() => { expect(ui.getByText('Child session')).toBeTruthy() })

    // The bridge still holds the one child it was read with; the newly created session is not placed in
    // the tree until the Host writes its edge. A client-side placeholder would make this three.
    expect(ui.container.querySelectorAll('[data-bq-lineage-node]')).toHaveLength(2)
  })

  it('reloads the bridge after a document fork', async () => {
    const bridge: LineageBridge = {
      version: 1,
      generatedAt: '2026-04-01T00:00:00.000Z',
      forest: [{
        root: { kind: 'document', path: '/notes.txt', contentHash: 'hash-1' },
        nodes: [{ id: '/notes.txt', kind: 'document' }],
        edges: [],
      }],
    }
    const runtime = start({
      byPath: {
        '/notes.txt': [page(projected)],
        [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(bridge))],
      },
    })
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.txt')
    await face.loadDocument('/notes.txt')
    await waitFor(() => { expect(bridgeReads(runtime).length).toBeGreaterThan(0) })
    const before = bridgeReads(runtime).length

    await face.confirmQuoteFork({ documentPath: '/notes.txt', renderedText: projected, sourceText: projected, question: '', ...fragment })

    // The fork asks for a fresh read; a session-catalog notification may ask for another, so only the
    // fact that the bridge was re-read is asserted.
    await waitFor(() => { expect(bridgeReads(runtime).length).toBeGreaterThan(before) })
  })

  it('keeps the reading view after a document fork instead of opening the child', async () => {
    const runtime = start({ pages: [page(projected)] })
    const face = runtime.face<ReadingViewInjected>('main')

    face.openDocument('/notes.md')
    await face.loadDocument('/notes.md')
    await face.confirmQuoteFork({ documentPath: '/notes.md', renderedText: projected, sourceText: projected, question: '', ...fragment })

    expect(runtime.sessions.create).toHaveBeenCalledOnce()
    expect(runtime.opened).toEqual([])
  })

  it('keeps the selection and reports a failure when quote fork creation fails', async () => {
    const runtime = start({ pages: [page(projected)], createError: new Error('create refused') })
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.md')
    await face.loadDocument('/notes.md')

    await expect(face.confirmQuoteFork({ documentPath: '/notes.md', renderedText: projected, sourceText: projected, question: '', ...fragment }))
      .rejects.toThrow('create refused')

    expect(runtime.opened).toEqual([])
    expect(runtime.sessions.prompts).toEqual([])
  })

  it('rejects a second confirm while a quote fork is in flight, keeping the draft', async () => {
    const runtime = start({ pages: [page(projected)] })
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.md')
    await face.loadDocument('/notes.md')

    const request = { documentPath: '/notes.md', renderedText: projected, sourceText: projected, question: '', ...fragment }
    // The busy guard rejects rather than resolving success: a remounted panel must not spend its draft
    // on a fork that never happened.
    const results = await Promise.allSettled([face.confirmQuoteFork(request), face.confirmQuoteFork(request)])

    expect(runtime.sessions.create).toHaveBeenCalledOnce()
    // A document fork never leaves the page; the busy guard is about creation, not navigation.
    expect(runtime.opened).toEqual([])
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1)
  })

  it('creates the child through sessions create and never through native fork', async () => {
    const runtime = start({ pages: [page(projected)] })
    const fork = vi.fn()
    ;(runtime.ctx as unknown as { sessions: { fork: unknown } }).sessions.fork = fork
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.md')
    await face.loadDocument('/notes.md')

    await face.confirmQuoteFork({ documentPath: '/notes.md', renderedText: projected, sourceText: projected, question: '', ...fragment })

    expect(runtime.sessions.create).toHaveBeenCalledOnce()
    expect(fork).not.toHaveBeenCalled()
  })

  it('mints the child in the workspace root the reading session owns and logs the enveloped message', async () => {
    const runtime = start({ pages: [page(projected)] })
    // The catalog row is what tells the registration which directory the reader's own reads resolve under.
    const catalogued = (runtime.ctx as unknown as { sessions: { list: { getSnapshot: () => SessionListState } } }).sessions.list
    const listed = catalogued.getSnapshot()
    catalogued.getSnapshot = () => ({
      ...listed,
      byId: { 'session-1': { cwd: '/Users/reader/workspace' } } as unknown as SessionListState['byId'],
    })
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.md')
    await face.loadDocument('/notes.md')

    await face.confirmQuoteFork({ documentPath: '/notes.md', renderedText: projected, sourceText: projected, question: '', ...fragment })

    // A child created in any other directory is read under that other directory, where the document and
    // the lineage bridge the Host writes for this reader's root do not exist.
    expect(runtime.sessions.create).toHaveBeenCalledWith({ cwd: '/Users/reader/workspace' })
    // The first message of that child carries the envelope the Host derives the lineage edge from.
    const metadata = parseLineageMetadata(runtime.sessions.prompts[0]?.text ?? '')
    expect(metadata?.quote).toBe('beta')
    expect(metadata?.source).toMatchObject({ kind: 'document', documentPath: '/notes.md' })
    expect(runtime.opened).toEqual([])
  })

  it('registers the quote fork source rule and its conversation user text node', () => {
    const runtime = start()

    expect(runtime.rules.map(rule => rule.id)).toEqual([QUOTE_FORK_RULE_ID])
    const card = runtime.face<QuoteForkSourceInjected>('conversation.user.text.node', QUOTE_FORK_RULE_ID)
    card.openDocument('/notes.md')
    expect(runtime.selections).toEqual([READING_PANEL_ID])
    card.openSession('parent-1')
    expect(runtime.opened).toEqual(['parent-1'])
  })

  it('registers the lineage tab type and its right sidebar pane contribution', () => {
    const runtime = start()

    expect(runtime.tabTypes).toMatchObject([{
      id: 'better-quotes-lineage',
      kind: 'better-quotes-lineage',
      guide: [{ id: 'lineage', order: 20 }],
    }])
    expect(runtime.registration('sidebar.right.pane.tab', 'better-quotes-lineage')).toBeDefined()
  })

  it('removes the lineage tab contribution on disposal', () => {
    const runtime = start()
    expect(runtime.registration('sidebar.right.pane.tab', 'better-quotes-lineage')).toBeDefined()

    runtime.dispose()

    expect(runtime.registration('sidebar.right.pane.tab', 'better-quotes-lineage')).toBeUndefined()
  })

  it('performs no registry write and no snapshot generation while browsing', () => {
    const runtime = start()
    const writes = vi.fn()
    ;(runtime.ctx as unknown as Record<string, unknown>).lineageRegistry = {
      recordFork: writes,
      tombstone: writes,
      rebuild: writes,
      exportSnapshot: writes,
    }
    const tab = runtime.face<LineageTabInjected>('sidebar.right.pane.tab', 'better-quotes-lineage')

    tab.jumpToChild('child-1')
    tab.childrenOf('session-1')
    tab.treeOf('/notes.md' as never)
    tab.parentOf('session-1')

    expect(writes).not.toHaveBeenCalled()
    expect(runtime.opened).toEqual(['child-1'])
  })

  it('reads children and the lineage root through the registered lineage tab inject face', () => {
    const runtime = start()
    const tab = runtime.face<LineageTabInjected>('sidebar.right.pane.tab', 'better-quotes-lineage')

    expect(tab.childrenOf('session-1')).toEqual([])
    expect(tab.parentOf('session-1')).toBeUndefined()
    expect(tab.rootOf('session-1')).toBeUndefined()
  })

  it('returns to the parent document through the registered lineage tab inject face', async () => {
    const bridge: LineageBridge = {
      version: 1,
      generatedAt: '2026-04-01T00:00:00.000Z',
      forest: [{
        root: { kind: 'document', path: '/notes.txt', contentHash: 'hash-1' },
        nodes: [{ id: '/notes.txt', kind: 'document' }, { id: 'session-1', kind: 'session' }],
        edges: [{
          from: '/notes.txt',
          to: 'session-1',
          quote: 'opening fragment',
          anchor: { exact: 'opening fragment', prefix: '', suffix: '', offsetHint: 0 },
        }],
      }],
    }
    const runtime = start({ byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(bridge))] } })
    await waitFor(() => { expect(lineageView(runtime)).toBeDefined() })
    const tab = runtime.face<LineagePanelInjected>('sidebar.right.pane.tab', 'better-quotes-lineage')

    tab.backToParent('session-1')

    // The document parent is shown through the same request every document entry uses.
    expect(runtime.selections).toContain(READING_PANEL_ID)
    expect(pendingReadingRequest(runtime)).toMatchObject({ path: '/notes.txt', seed: false })
  })

  it('jumps to a child session through the registered lineage panel inject face', () => {
    const runtime = start()
    const face = runtime.face<ReadingViewInjected>('main')

    face.jumpToChild('child-9')

    expect(runtime.opened).toEqual(['child-9'])
  })

  it('walks the fragment quote-fork interaction path from a reading view selection to the lineage panel jump', async () => {
    const bridge: LineageBridge = {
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
    const runtime = start({
      byPath: {
        '/notes.txt': [page(projected)],
        [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(bridge))],
      },
    })
    runtime.face<ReadingViewInjected>('main').openDocument('/notes.txt')

    const props = registeredReadingProps(runtime, NO_SESSIONS) as unknown as ReadingViewProps
    const ui = render(createElement(ReadingView, props))
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(projected) })

    // jsdom has no layout. The reading body is measured by the production code, so the two boxes it
    // asks for are answered here: the scrollport, and the box of the quoted fragment inside it.
    const scrollport = { top: 0, left: 0, bottom: 400, right: 200, width: 200, height: 400, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
    const fragmentBox = { top: 10, left: 0, bottom: 30, right: 200, width: 200, height: 20, x: 0, y: 10, toJSON: () => ({}) } as DOMRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(scrollport)
    installRangeLayout(fragmentBox)

    // A fragment selected in the rendered projection is measured, marked, and offered as a quote.
    const body = ui.container.querySelector('[data-bq-reading-body]')
    const text = body?.querySelector('.bq-reading-text')?.firstChild
    if (body === null || text === null || text === undefined) throw new Error('reading view rendered no document body')
    const range = document.createRange()
    range.setStart(text, fragment.start)
    range.setEnd(text, fragment.end)
    const selection = window.getSelection()
    if (selection === null) throw new Error('document has no selection')
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))

    await waitFor(() => { expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('beta') })
    expect(highlights.has(FRAGMENT_HIGHLIGHT_NAME)).toBe(true)

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))

    // Confirming creates the child session with the lineage envelope as its first message, and enters it.
    await waitFor(() => { expect(runtime.sessions.create).toHaveBeenCalledOnce() })
    const metadata = parseLineageMetadata(runtime.sessions.prompts[0]?.text ?? '')
    expect(metadata?.quote).toBe('beta')
    expect(metadata?.anchor).toEqual(captureDocumentAnchor(projected, fragment.start, fragment.end))
    expect(metadata?.source).toMatchObject({ kind: 'document', documentPath: '/notes.txt' })
    expect(metadata?.parentChain).toEqual([{ kind: 'document', id: '/notes.txt' }])
    // The document fork stays on the page; its child is offered by the toast and the tree.
    expect(runtime.opened).toEqual([])
    // The mark is dropped with the drafts the fork consumed.
    expect(highlights.has(FRAGMENT_HIGHLIGHT_NAME)).toBe(false)

    // The bridge the Host wrote now lists that child beside the fragment, and the row enters it. The
    // rows re-derive on a render; in production the session list notifies one, here the scroll does.
    fireEvent.scroll(body)
    await waitFor(() => { expect(ui.getByText('Child session')).toBeTruthy() })
    expect(ui.getByText('beta')).toBeTruthy()
    fireEvent.click(ui.getByText('Child session'))
    expect(runtime.opened).toEqual(['child-1'])
    // Entering a fork child raises its lineage tab once the workspace has switched to it.
    await waitFor(() => { expect(runtime.tabsOpened).toEqual([{ sessionId: 'child-1', kind: 'better-quotes-lineage' }]) })
  })

  it('seats the session provider discussion child under the reading main panel', () => {
    const runtime = start()

    // The declared session-scoped children are what make the renderer hand this root-scoped panel a
    // `SessionProvider` seat: the embedded discussion and the translation selection observer are bound
    // through it, never built here.
    expect(runtime.registration('main')?.children).toEqual({
      [DISCUSSION_SLOT]: { kind: 'single', scope: 'session' },
      [TRANSLATION_SELECTION_SLOT]: { kind: 'single', scope: 'session' },
    })
    expect(runtime.registration(DISCUSSION_SLOT)?.component).toBe(EmbeddedDiscussion)
  })

  it('embeds the focused child discussion through the registered reading inject face', async () => {
    const runtime = start({ byPath: { '/notes.txt': [page(projected)] } })
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.txt')

    face.discussChild('child-1')

    const props = registeredReadingProps(runtime, NO_SESSIONS) as unknown as ReadingViewProps
    const ui = render(createElement(ReadingView, props))
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(projected) })

    // One reference on the child, held by this plugin's own source, and the declared child slot dispatched.
    expect(runtime.retained).toMatchObject([{ sessionId: 'child-1', source: 'betterQuotesDiscussion' }])
    expect(ui.container.querySelector('[data-bq-discussion-embedded]')).not.toBeNull()
    // Embedding is not navigating: the document keeps the center column and no session was opened.
    expect(ui.container.querySelector('[data-bq-reading-body]')?.textContent).toBe(projected)
    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(runtime.opened).toEqual([])
  })

  it('focuses a fragment and embeds its newest child through the registered inject face', async () => {
    const runtime = start({ byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(readingBridge()))] } })
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.txt')

    await waitFor(() => { expect(face.childrenOf('/notes.txt')).toHaveLength(3) })

    face.focusFragment({ nodeId: '/notes.txt', quote: 'beta', offsetHint: 6 })

    // The newest matching edge is a tombstone: its session is gone, so the last live child is embedded.
    expect(runtime.retained.map(entry => entry.sessionId)).toEqual(['child-2'])
  })

  it('derives marginalia markers from the bridge and focuses a fragment through the registered inject face', async () => {
    const runtime = start({
      byPath: { '/notes.txt': [page(projected)], [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(readingBridge()))] },
    })
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.txt')

    const props = registeredReadingProps(runtime, NO_SESSIONS) as unknown as ReadingViewProps
    const ui = render(createElement(ReadingView, props))
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(projected) })

    installReadingLayout()
    await waitFor(() => { expect(face.childrenOf('/notes.txt')).toHaveLength(3) })
    const body = ui.container.querySelector<HTMLElement>('[data-bq-reading-body]')
    if (body === null) throw new Error('reading view rendered no body')
    fireEvent.scroll(body)

    await waitFor(() => { expect(ui.container.querySelector('[data-bq-marginalia-marker]')).not.toBeNull() })
    const marker = ui.container.querySelector('[data-bq-marginalia-marker]')
    if (marker === null) throw new Error('no margin marker')
    // One marker for the fragment its three children quote, with the deleted child reported.
    expect(marker.getAttribute('data-bq-marginalia-marker')).toBe('beta')
    expect(marker.querySelector('[data-bq-marginalia-count]')?.textContent).toBe('3')
    expect(marker.querySelector('[data-bq-marginalia-tombstone]')).not.toBeNull()

    fireEvent.click(marker)

    // The marker focuses the fragment: the apply world embeds that fragment's newest live child.
    expect(runtime.retained.map(entry => entry.sessionId)).toEqual(['child-2'])
  })

  it('renders narrow screen inline markers through the registered reading panel', async () => {
    const runtime = start({
      byPath: { '/notes.txt': [page(projected)], [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(readingBridge()))] },
    })
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.txt')

    const props = registeredReadingProps(runtime, NO_SESSIONS) as unknown as ReadingViewProps
    const ui = render(createElement(ReadingView, props))
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(projected) })

    installReadingLayout()
    await waitFor(() => { expect(face.childrenOf('/notes.txt')).toHaveLength(3) })
    const body = ui.container.querySelector<HTMLElement>('[data-bq-reading-body]')
    if (body === null) throw new Error('reading view rendered no body')
    fireEvent.scroll(body)

    await waitFor(() => { expect(ui.container.querySelector('[data-bq-marginalia-chip]')).not.toBeNull() })
    const chip = ui.container.querySelector('[data-bq-marginalia-chip]')
    if (chip === null) throw new Error('no inline chip')
    // The narrow column keeps the same marker model and the same gesture; only its place changes.
    expect(chip.getAttribute('data-bq-marginalia-chip')).toBe('beta')
    expect(chip.querySelector('[data-bq-marginalia-count]')?.textContent).toBe('3')
    fireEvent.click(chip)
    expect(runtime.retained.map(entry => entry.sessionId)).toEqual(['child-2'])

    // The breakpoint is the stylesheet this registration installed, not a second derivation.
    const css = document.getElementById('dsh-better-quotes-interaction-styles')?.textContent ?? ''
    expect(css).toMatch(/@media \(max-width: 767px\) \{[^}]*\.bq-marginalia-rail \{\s*display: none;/u)
  })

  it('registers the source pin header contribution and the embedded discussion banner', async () => {
    const runtime = start({ byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(readingBridge()))] } })
    const registration = runtime.registration('conversation.session.header.actions')
    const header = runtime.face<SourcePinHeaderInjected>('conversation.session.header.actions')
    expect(registration?.component).toBe(SourcePinHeader)
    // The header's single-occupant lineage cell belongs to the subagent breadcrumb; the pin joins the
    // ordered action list instead of claiming it.
    expect(runtime.registration('conversation.session.header.lineage')).toBeUndefined()

    // The pin derives from the child's creation edge over the shared bridge reader, not from a Host call.
    await waitFor(() => {
      expect(header.sourcePin('child-2')).toMatchObject({ quote: 'beta', documentPath: '/notes.txt' })
    })
    expect(header.sourcePin('session-without-edge')).toBeUndefined()

    // The registered component renders on the session the header seats it under, and only for a child.
    const registered = registration?.component as typeof SourcePinHeader
    const pinProps = (sessionId: string): Parameters<typeof SourcePinHeader>[0] =>
      ({ ...header, useLineage: hookOfSource(header.hooks.lineage), sessionId, t: translate }) as unknown as Parameters<typeof SourcePinHeader>[0]
    const pinned = render(createElement(registered, pinProps('child-2')))
    const compact = pinned.container.querySelector('[data-source-pin="compact"]')
    expect(compact?.textContent).toContain('notes.txt')
    expect(compact?.textContent).toContain('beta')
    pinned.unmount()
    const plain = render(createElement(registered, pinProps('session-without-edge')))
    expect(plain.container.querySelector('[data-source-pin]')).toBeNull()
    plain.unmount()

    // The embedded occurrence carries no session header, so the same face feeds the banner above it.
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument('/notes.txt')
    face.discussChild('child-2')
    const props = registeredReadingProps(runtime, NO_SESSIONS) as unknown as ReadingViewProps
    const ui = render(createElement(ReadingView, props))
    ui.rerender(createElement(ReadingView, props))
    await waitFor(() => { expect(ui.container.querySelector('[data-source-pin="banner"]')).not.toBeNull() })

    // Back to the document is the reading panel's own open path.
    fireEvent.click(ui.getByText(interactionZh['quoteFork.sourceDocument'].replace('{path}', '/notes.txt')))
    expect(runtime.selections).toEqual([READING_PANEL_ID, READING_PANEL_ID])
  })

  it('reveals a source pin when the Host writes its edge after the first empty bridge read', async () => {
    const empty = page(JSON.stringify({ version: 1, generatedAt: '', forest: [] }))
    const runtime = start({ pages: [empty] })
    const header = runtime.face<SourcePinHeaderInjected>('conversation.session.header.actions')
    const props = {
      ...header,
      useLineage: hookOfSource(header.hooks.lineage),
      sessionId: 'child-2',
      t: translate,
    } as unknown as Parameters<typeof SourcePinHeader>[0]
    const ui = render(createElement(SourcePinHeader, props))
    expect(ui.container.querySelector('[data-source-pin]')).toBeNull()
    await waitFor(() => { expect(header.hooks.lineage.getSnapshot().view).toBeDefined() })

    runtime.setPages([page(JSON.stringify(readingBridge()))])
    runtime.notifyFileChange(LINEAGE_BRIDGE_FILE)

    await waitFor(() => {
      const compact = ui.container.querySelector('[data-source-pin="compact"]')
      expect(compact?.textContent).toContain('notes.txt')
      expect(compact?.textContent).toContain('beta')
    })
  })

  it('loads beside a builtin already seated in the header lineage cell', () => {
    // The builtin subagent breadcrumb takes the header's single-occupant lineage cell first, as it does in
    // the shipped client; the real ledger is what makes a second occupant there throw and take the whole
    // plugin down. The seat is registry-backed here so that load-time rejection is the thing under test.
    const breadcrumb = (): null => null
    const runtime = start({
      byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(readingBridge()))] },
      builtin: [{ name: 'conversation.session.header.lineage', component: breadcrumb }],
    })

    expect(runtime.slotComponents('conversation.session.header.lineage')).toEqual([breadcrumb])
    expect(runtime.slotComponents('conversation.session.header.actions')).toEqual([SourcePinHeader])
  })

  it('registers the turn tail attachment entry through the registered conversation contribution', () => {
    const runtime = start()
    const registration = runtime.registration('conversation.chat.turnTail', 'better-quotes-attachment-entry')

    expect(registration?.component).toBe(AttachmentEntry)
    const face = runtime.face<AttachmentEntryInjected>('conversation.chat.turnTail', 'better-quotes-attachment-entry')
    const pageReads = runtime.pageReads.length
    const byteReads = runtime.byteReads.length
    face.openAttachment({ attachmentId: 'att-9f2c' as AttachmentId, name: 'paper.pdf', bytes: 2048 })

    // The reference is content addressed, so the entry opens the reading view and addresses nothing: the
    // attachment content source is 04-web's, and no read is issued for an identifier.
    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(pendingReadingRequest(runtime)).toBeUndefined()
    expect(runtime.pageReads).toHaveLength(pageReads)
    expect(runtime.byteReads).toHaveLength(byteReads)
  })

  it('registers the open url command and dispatches it through the content source', async () => {
    const loads: string[] = []
    // A source answering web addresses, standing in for the adapter this change does not ship.
    const web: ContentSource = {
      kind: 'web',
      snapshotPolicy: 'persist',
      identity: address => webSourceIdentity(address),
      async load(address) {
        loads.push(address.kind === 'web' ? address.url : '')
        return { text: 'article body', version: '', format: 'text', contentHash: 'h'.repeat(64) }
      },
    }
    const runtime = createStubRuntime({})
    registerInteraction(runtime.ctx, { contentSources: [web] })
    runtimes.push(runtime)

    // The command is a registered shortcut that opens the reading view for an address, beside the
    // document command rather than replacing it.
    const command = runtime.commands.find(candidate => candidate.id === 'betterQuotes.openUrl')
    expect(command?.id).toBe('betterQuotes.openUrl')
    const resolved = command?.resolve()
    expect(resolved?.status).toBe('handled')
    resolved?.run?.()
    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(runtime.commands.map(entry => entry.id)).toContain('betterQuotes.readDocument')

    // The address then reaches the registered source through the same load verb the panel uses.
    const loaded = await runtime.face<ReadingViewInjected>('main').loadDocument('https://Example.COM:443/a#frag')
    expect(loads).toEqual(['https://Example.COM:443/a#frag'])
    expect(loaded.format).toBe('text')
    expect(loaded.contentHash).toBe('h'.repeat(64))
  })

  it('releases the bridge when the current session becomes unavailable', async () => {
    const runtime = start({ byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(readingBridge()))] } })
    const tab = runtime.face<LineageTabInjected>('sidebar.right.pane.tab', 'better-quotes-lineage')
    await waitFor(() => { expect(tab.childrenOf('/notes.txt')).toHaveLength(3) })

    // Positive control: the bridge is live, so a change notification reaches the watch and re-reads.
    const watched = bridgeReads(runtime).length
    runtime.notifyFileChange(LINEAGE_BRIDGE_FILE)
    await waitFor(() => { expect(bridgeReads(runtime)).toHaveLength(watched + 1) })

    // The session the bridge was read under is gone and the catalog holds none: there is no target left.
    runtime.setSession(undefined)

    await waitFor(() => { expect(lineageView(runtime)).toBeUndefined() })
    expect(tab.hooks.lineage.getSnapshot().failure).toBeUndefined()
    // Nothing is answered from the released bridge: no rows, no parent, no tree.
    expect(tab.childrenOf('/notes.txt')).toEqual([])
    expect(tab.parentOf('child-1')).toBeUndefined()
    expect(tab.treeOf('/notes.txt' as never)).toBeUndefined()

    // The old watch no longer re-reads: the notification that reached the live bridge above reaches
    // nothing now, because the subscription and the reader were released with the target.
    const released = bridgeReads(runtime).length
    runtime.notifyFileChange(LINEAGE_BRIDGE_FILE)
    await settleNotifications()
    expect(bridgeReads(runtime)).toHaveLength(released)

    // A target arriving again is the only thing that reads: one read, under the new identity, and none
    // left over under the session the bridge was released for.
    const createSession = runtime.sessions.create as unknown as () => Promise<string>
    await createSession()
    await waitFor(() => { expect(lineageView(runtime)).toBeDefined() })
    expect(bridgeReads(runtime).slice(released).map(entry => entry.sessionId)).toEqual(['child-1'])
    expect(tab.childrenOf('/notes.txt')).toHaveLength(3)
  })

  it('does not create a bridge source from a read-only render', async () => {
    const runtime = start({
      sessionId: undefined,
      byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(transcriptBridge([
        { to: 'child-1', title: 'First fork', messageId: 'message-1', exact: 'quoted once', offsetHint: 0, seq: 4 },
      ])))] },
    })
    const props = registeredTabProps(runtime, 'session-1', NO_SESSIONS)
    installTranscript({ 'message-1': 'quoted once' }, boxOf(0, 400))
    installRangeBoxes(() => [boxOf(20, 40)])

    // Rendering the tab reads childrenOf, treeOf, parentOf, and measure. With no session reconciled there
    // is no target, and reading the face must not invent one: no bridge file is read at all.
    const ui = render(createElement(LineageTab, props))
    ui.rerender(createElement(LineageTab, props))
    expect(bridgeReads(runtime)).toEqual([])
    expect(props.childrenOf('session-1')).toEqual([])
    expect(props.parentOf('session-1')).toBeUndefined()
    expect(ui.container.querySelector('.bq-lineage-empty')).not.toBeNull()

    // The subscription on the session surface is what targets the bridge, once.
    runtime.setSession('session-1')
    await waitFor(() => { expect(lineageView(runtime)).toBeDefined() })
    expect(bridgeReads(runtime).map(entry => entry.sessionId)).toEqual(['session-1'])
    await waitFor(() => { expect(ui.getByText('First fork')).toBeTruthy() })

    // Further renders read the snapshot the apply world reconciled; none of them rebuilds a reader.
    const settled = bridgeReads(runtime).length
    ui.rerender(createElement(LineageTab, props))
    ui.rerender(createElement(LineageTab, props))
    expect(bridgeReads(runtime)).toHaveLength(settled)

    // A render never retargets either: the changed session is followed through the same subscription.
    runtime.setSession('session-2')
    await waitFor(() => { expect(bridgeReads(runtime).map(entry => entry.sessionId)).toEqual(['session-1', 'session-2']) })
    expect(bridgeReads(runtime)).toHaveLength(settled + 1)
    ui.rerender(createElement(LineageTab, props))
    expect(bridgeReads(runtime)).toHaveLength(settled + 1)
  })


  it('lists every quote-fork child even when its anchor is outside the chat scrollport', async () => {
    const runtime = start({
      byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(transcriptBridge([
        { to: 'child-here', title: 'Inside fork', messageId: 'message-a', exact: 'quoted here', offsetHint: 0, seq: 1 },
        { to: 'child-far', title: 'Outside fork', messageId: 'message-b', exact: 'quoted far away', offsetHint: 0, seq: 2 },
      ])))] },
    })
    await waitFor(() => { expect(lineageView(runtime)).toBeDefined() })

    const props = registeredTabProps(runtime, 'session-1', NO_SESSIONS)
    const ui = render(createElement(LineageTab, props))

    // The relationship tree is not a viewport report: both children belong to the session, so both stay
    // listed whatever the transcript is showing.
    expect(ui.getByText('Inside fork')).toBeTruthy()
    expect(ui.getByText('Outside fork')).toBeTruthy()
  })

  it('navigates to the source before locating it from a full-screen child', async () => {
    // A document parent: showing the fragment means entering the reading view, which reveals the anchor
    // after that document has committed — the pin's own open path, not a transcript search.
    const runtime = start({
      byPath: { '/notes.txt': [page(projected)], [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(readingBridge()))] },
    })
    const face = runtime.face<ReadingViewInjected>('main')
    await waitFor(() => { expect(face.parentOf('child-1')?.parentNode.kind).toBe('document') })

    // The gesture is the pin's own Show position button, in the header a full-screen child wears.
    const pin = renderHeaderPin(runtime, 'child-1')
    await waitFor(() => { expect(pin.queryByRole('button', { name: interactionZh['lineage.locate'] })).not.toBeNull() })
    fireEvent.click(pin.getByRole('button', { name: interactionZh['lineage.locate'] }))

    // Navigate first: the reading panel is selected and receives the fragment to reveal with the document.
    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(pendingReadingRequest(runtime)).toMatchObject({
      path: '/notes.txt',
      seed: false,
      locate: { exact: 'beta', offsetHint: 6 },
    })
    // Nothing was located in the conversation instead, and no session was opened over the document.
    expect(runtime.opened).toEqual([])
    expect(runtime.pageReads.filter(entry => entry.path === '/notes.txt')).toEqual([])

    // Locate second: the panel reveals the recorded offset once its own body has rendered the document.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(boxOf(0, 400))
    installRangeBoxes(() => [boxOf(120, 140)])
    const props = registeredReadingProps(runtime, NO_SESSIONS) as unknown as ReadingViewProps
    const ui = render(createElement(ReadingView, props))
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(projected) })
    const body = ui.container.querySelector<HTMLElement>('[data-bq-reading-body]')
    if (body === null) throw new Error('reading view rendered no body')
    await waitFor(() => { expect(body.scrollTop).toBe(120) })

    // The document surface and its pin leave with the document, so the session-parent pin below is the
    // only one mounted when its own gesture is fired.
    pin.unmount()
    ui.unmount()
    vi.restoreAllMocks()

    // A session parent: there is no document to reveal the fragment in, so the parent session is opened
    // first and only then is the recorded message located inside it.
    const nested = start({ byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(sessionParentBridge()))] } })
    const nestedPin = renderHeaderPin(nested, 'child-9')
    await waitFor(() => {
      expect(nestedPin.queryByRole('button', { name: interactionZh['lineage.locate'] })).not.toBeNull()
    })

    const scroller = document.createElement('div')
    scroller.style.overflowY = 'auto'
    Object.defineProperty(scroller, 'scrollHeight', { value: 1000 })
    Object.defineProperty(scroller, 'clientHeight', { value: 400 })
    const row = document.createElement('div')
    row.dataset.chatNodeKey = 'message-9'
    row.textContent = 'beta'
    const openedWhenMeasured: number[] = []
    scroller.getBoundingClientRect = () => { openedWhenMeasured.push(nested.opened.length); return boxOf(0, 400) }
    row.getBoundingClientRect = () => { openedWhenMeasured.push(nested.opened.length); return boxOf(800, 820) }
    scroller.appendChild(row)
    document.body.appendChild(scroller)
    attached.push(scroller)

    fireEvent.click(nestedPin.getByRole('button', { name: interactionZh['lineage.locate'] }))

    await waitFor(() => { expect(nested.opened).toEqual(['parent-1']) })
    expect(nested.selections).toEqual([])
    await waitFor(() => { expect(scroller.scrollTop).toBe(610) })
    // The parent session was already entered when the message was measured, never the other way round.
    expect(openedWhenMeasured.length).toBeGreaterThan(0)
    expect(openedWhenMeasured.every(opened => opened === 1)).toBe(true)
  })

  it('orders repeated quotes by their recorded positions', async () => {
    const runtime = start({
      byPath: { [LINEAGE_BRIDGE_FILE]: [page(JSON.stringify(transcriptBridge([
        { to: 'child-first', title: 'First fork', messageId: 'message-1', exact: 'beta', offsetHint: 0, seq: 1 },
        { to: 'child-last', title: 'Later fork', messageId: 'message-1', exact: 'beta', offsetHint: 9, seq: 1 },
      ])))] },
    })
    await waitFor(() => { expect(lineageView(runtime)).toBeDefined() })

    // End to end through the registered tab: both repeated quotes stay listed and keep their recorded
    // order, which the tree derives from the anchors rather than from their DOM measurement.
    const props = registeredTabProps(runtime, 'session-1', NO_SESSIONS)
    const ui = render(createElement(LineageTab, props))
    const first = ui.getByText('First fork').closest('[data-bq-lineage-node]')
    const later = ui.getByText('Later fork').closest('[data-bq-lineage-node]')
    expect(first).not.toBeNull()
    expect(later).not.toBeNull()
    if (first === null || later === null) throw new Error('lineage rows are missing')
    expect(first.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
