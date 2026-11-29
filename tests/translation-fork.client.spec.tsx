// @vitest-environment jsdom
/**
 * Translation fork: a fragment of the translated flow becomes a quote anchored on its unit and hung under
 * the translation node, a selection crossing two units names no unit, a re-translated body refuses the
 * submit instead of moving the quote onto new text, and the settled quote offers the original document
 * without opening the session.
 */
import { useSyncExternalStore, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { interactionZh } from '../src/client/locales.interaction.ts'
import type { ReadingDiscussion } from '../src/client/reading/discussion.ts'
import { createReadingStore, type ReadingState } from '../src/client/reading/reading-store.ts'
import { createReadingRequestSource } from '../src/client/reading/request.ts'
import {
  ReadingView,
  type LoadedReadingDocument,
  type QuoteForkRequest,
  type ReadingViewInjected,
  type ReadingViewProps,
  type TranslationQuoteForkRequest,
} from '../src/client/reading/ReadingView.tsx'
import { translationTextHash, type TranslationIndex } from '../src/lineage/translation.ts'
import { hookOfSource, lineageHook, translate } from './interaction-fixture.client.ts'

/** Every toast the stub was asked to render: its text and the actions it offered. */
const toasts = vi.hoisted(() => ({
  entries: [] as { text: string; actions: readonly { label: string; onClick: () => void }[] }[],
}))

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    Toast: ({ text, actions }: {
      text: string
      actions?: readonly { label: string; onClick: () => void }[]
    }) => {
      toasts.entries.push({ text, actions: actions ?? [] })
      return createElement(
        'div',
        { 'data-toast': '' },
        createElement('span', null, text),
        ...(actions ?? []).map((action, index) => createElement(
          'button', { key: index, type: 'button', onClick: action.onClick }, action.label,
        )),
      )
    },
  }
})

beforeEach(() => { toasts.entries.length = 0 })
afterEach(() => {
  removeRangeLayout()
  window.getSelection()?.removeAllRanges()
  cleanup()
})

const DOCUMENT = '/docs/plain.txt'
const SOURCE = 'Alpha beta gamma'
const TRANSLATION_ID = 'tr-x'
const UNIT_ONE = 'page-1-block-1'
const UNIT_TWO = 'page-1-block-2'
const FIRST = '第一段译文。'
const SECOND = '第二段译文。'
const SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }

/** The translation node the fixture renders: two ready units, each with the engine answer that produced it. */
function translationIndex(): TranslationIndex {
  return {
    version: 2, translationId: TRANSLATION_ID, documentPath: DOCUMENT, rootDocumentId: DOCUMENT,
    contentHash: 'a'.repeat(64), language: 'zh', languageLabel: '中文',
    provider: 'zai', model: 'glm-5.3', modelName: 'GLM-5.3',
    engineSessionId: 'engine-1', state: 'complete',
    units: [
      {
        id: UNIT_ONE, sourceHash: 'source-1', kind: 'block', sourceOffset: 0, sourceLength: 5,
        status: 'ready', textHash: translationTextHash(FIRST), engineSeq: 3, engineMessageId: 'assistant-3',
      },
      {
        id: UNIT_TWO, sourceHash: 'source-2', kind: 'block', sourceOffset: 6, sourceLength: 5,
        status: 'ready', textHash: translationTextHash(SECOND), engineSeq: 5, engineMessageId: 'assistant-5',
      },
    ],
    updatedAt: '2026-11-22T00:00:00.000Z',
  }
}

/**
 * Mount the reading panel over a live store and a stub inject face.
 * @returns the rendered panel, its store state, and the inject stubs to assert on.
 */
function mount() {
  const instance = createReadingStore().create()
  const requests = createReadingRequestSource()
  const documents: Record<string, LoadedReadingDocument> = {
    [DOCUMENT]: {
      sessionId: SessionId('session-1'),
      path: DOCUMENT,
      text: SOURCE,
      version: 'v1',
      contentHash: 'a'.repeat(64),
      format: 'text',
    },
  }
  const bodies = new Map<string, string>([[UNIT_ONE, FIRST], [UNIT_TWO, SECOND]])
  const loadDocument = vi.fn(async (path: string): Promise<LoadedReadingDocument> => {
    const document = documents[path]
    if (document === undefined) throw new Error(`cannot read ${path}`)
    return document
  })
  const confirmQuoteFork = vi.fn(async (_request: QuoteForkRequest): Promise<{ childSessionId: string }> => ({ childSessionId: 'original-child' }))
  const confirmTranslationQuoteFork = vi.fn(async (_request: TranslationQuoteForkRequest): Promise<{ childSessionId: string }> => ({ childSessionId: 'translation-child' }))
  const openChild = vi.fn()
  const paintHighlight = vi.fn()
  const openDocument = vi.fn()
  const watchers: (() => void)[] = []

  const base = {
    useStore: <S,>(selector: (state: ReadingState) => S): S => useSyncExternalStore(
      (notify: () => void) => instance.subscribe(notify),
      () => selector(instance.getSnapshot()),
    ),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(SESSIONS),
    useDiscussion: <S,>(selector: (value: ReadingDiscussion | undefined) => S): S => selector(undefined),
    useRequest: hookOfSource(requests),
    useLineage: lineageHook(),
    openDocument,
    loadDocument,
    closeDocument: vi.fn(),
    openDroppedPath: vi.fn(),
    pickDocument: vi.fn(),
    confirmQuoteFork,
    confirmTranslationQuoteFork,
    openChild,
    highlightSupported: true,
    paintHighlight,
    jumpToChild: vi.fn(),
    backToParent: vi.fn(),
    discussChild: vi.fn(),
    focusFragment: vi.fn(),
    childrenOf: () => [],
    treeOf: () => undefined,
    parentOf: () => undefined,
    measure: () => ({ viewport: { top: 0, left: 0, bottom: 0, right: 0 }, anchors: [] }),
    sourcePin: () => undefined,
    locateSource: vi.fn(),
    openSession: vi.fn(),
    openMindmap: vi.fn(),
    translationModels: vi.fn(async () => [{ id: 'zai', name: 'Z.ai', models: [{ id: 'glm-5.3', name: 'GLM-5.3' }] }]),
    openTranslation: vi.fn(async () => ({ childSessionId: 'engine-1' })),
    translateBatch: vi.fn(async () => {}),
    selectTranslationModel: vi.fn(async () => {}),
    translationCatalog: vi.fn(async () => undefined),
    translationIndex: vi.fn(async () => {
      const index = translationIndex()
      return {
        ...index,
        units: index.units.map(unit => {
          const text = bodies.get(unit.id)
          return text === undefined ? unit : { ...unit, textHash: translationTextHash(text) }
        }),
      }
    }),
    translationUnitBody: vi.fn(async (_translationId: string, unitId: string) => {
      const text = bodies.get(unitId)
      return text === undefined ? undefined : { text, textHash: translationTextHash(text), updatedAt: '2026-11-22T00:00:00.000Z' }
    }),
    watchTranslation: vi.fn((_translationId: string, onChange: () => void) => {
      watchers.push(onChange)
      return () => {}
    }),
    SessionProvider: ({ children }: { children?: ReactNode }) => children,
    renderSlot: () => null,
    t: translate,
  }

  const ui = render(<ReadingView {...(base as unknown as ReadingViewProps)} />)
  /** Open the document, as the registration's inject face does. */
  const open = (): void => { requests.request(DOCUMENT, false) }
  /** Show the translation node's projection over the committed document. */
  const openVariant = async (): Promise<void> => {
    // The variant is a view over a committed document: opening it before the read settles would be
    // dropped by the load that commits that document.
    await waitFor(() => { expect(ui.container.querySelector('.bq-reading-text')).not.toBeNull() })
    act(() => { instance.actions.openTranslation({ translationId: TRANSLATION_ID }) })
    await waitFor(() => { expect(ui.container.querySelector(`[data-bq-unit="${UNIT_TWO}"]`)).not.toBeNull() })
  }
  /** Report the Host's rewrite of the translation index, as its file watch does. */
  const reportIndexChange = async (): Promise<void> => {
    await act(async () => { watchers.at(-1)?.() })
  }
  return {
    ...ui,
    open,
    openVariant,
    reportIndexChange,
    bodies,
    loadDocument,
    confirmQuoteFork,
    confirmTranslationQuoteFork,
    openChild,
    paintHighlight,
    state: () => instance.getSnapshot(),
  }
}

/** Select characters `[start, end)` of one element's own text, as a reader dragging over it does. */
function selectWithin(of: Element, start: number, end: number): void {
  const text = of.firstChild
  if (text === null) throw new Error('selected element has no text')
  const range = document.createRange()
  range.setStart(text, start)
  range.setEnd(text, end)
  const selection = window.getSelection()
  if (selection === null) throw new Error('document has no selection')
  selection.removeAllRanges()
  selection.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
}

/** Select from inside one element to inside another, as a drag across a boundary does. */
function selectAcross(from: Element, fromOffset: number, to: Element, toOffset: number): void {
  const start = from.firstChild
  const end = to.firstChild
  if (start === null || end === null) throw new Error('selected elements have no text')
  const range = document.createRange()
  range.setStart(start, fromOffset)
  range.setEnd(end, toOffset)
  const selection = window.getSelection()
  if (selection === null) throw new Error('document has no selection')
  selection.removeAllRanges()
  selection.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
}

/** Place a caret at one child boundary of an element, as a click between two paragraphs does. */
function placeCaretIn(element: Element, offset: number): void {
  const range = document.createRange()
  range.setStart(element, offset)
  range.collapse(true)
  const selection = window.getSelection()
  if (selection === null) throw new Error('document has no selection')
  selection.removeAllRanges()
  selection.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
}

/** One rendered unit of the translated flow. */
function unitOf(container: HTMLElement, unitId: string): Element {
  const unit = container.querySelector(`[data-bq-unit="${unitId}"]`)
  if (unit === null) throw new Error(`the translation rendered no unit ${unitId}`)
  return unit
}

/** One layout box, in the shape the browser reports it. */
function boxOf(top: number, bottom: number, left: number, right: number): DOMRect {
  return {
    top, left, bottom, right, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}),
  } as DOMRect
}

/**
 * Answer the boxes jsdom has no layout for.
 *
 * The production placement measures the selected fragment and the header it must stay clear of, so a case
 * about where the popup opens reports one box per range and one for the header.
 * @param fragment - the box every measured range reports.
 * @param header - the box the reading header reports.
 */
function installLayout(fragment: DOMRect, header: DOMRect): void {
  const proto = Range.prototype as unknown as Record<string, unknown>
  proto.getClientRects = () => [fragment]
  proto.getBoundingClientRect = () => fragment
  const element = document.querySelector('[data-bq-reading-header]')
  if (element === null) throw new Error('the reading header did not render')
  element.getBoundingClientRect = () => header
}

/** Remove the layout methods {@link installLayout} installed. */
function removeRangeLayout(): void {
  const proto = Range.prototype as unknown as Record<string, unknown>
  delete proto.getClientRects
  delete proto.getBoundingClientRect
}

describe('translation fork', () => {
  it('maps a selection inside one unit to an anchor and quotes it', async () => {
    const ui = mount()
    ui.open()
    await ui.openVariant()

    // The fragment is inside the second unit: its anchor offsets are that unit's, while the popup and the
    // highlight keep the flow offsets the rest of this view already uses.
    selectWithin(unitOf(ui.container, UNIT_TWO), 1, 3)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('二段') })
    expect(ui.state().selection).toEqual({ text: '二段', start: FIRST.length + 1, end: FIRST.length + 3 })
    const painted = ui.paintHighlight.mock.calls.at(-1)?.[0] as Range | null
    expect(painted?.toString()).toBe('二段')

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))

    await waitFor(() => { expect(ui.confirmTranslationQuoteFork).toHaveBeenCalledOnce() })
    expect(ui.confirmTranslationQuoteFork.mock.calls[0]?.[0]).toEqual({
      translationId: TRANSLATION_ID,
      unitId: UNIT_TWO,
      unitTextHash: translationTextHash(SECOND),
      engineSessionId: 'engine-1',
      messageId: 'assistant-5',
      seq: 5,
      rootDocumentId: DOCUMENT,
      quote: '二段',
      start: 1,
      end: 3,
      question: '',
    })
    // The reader stays on the translation: no document fork, no session opened, and the body is unchanged.
    expect(ui.confirmQuoteFork).not.toHaveBeenCalled()
    expect(ui.openChild).not.toHaveBeenCalled()
    expect(ui.state().variant).toEqual({ translationId: TRANSLATION_ID })
    expect(unitOf(ui.container, UNIT_TWO).textContent).toBe(SECOND)
  })

  it('names the layer a quotation comes from and offers quotation copy instead of protocol words', async () => {
    const ui = mount()
    ui.open()
    // The quotation copy is the reader's, not the protocol's: the popup offers quoting a passage.
    expect(interactionZh['selection.confirm']).toBe('引用此段')

    // On the original layer the popup says so, beside the fragment of the document it quotes.
    const originalText = await waitFor(() => {
      const element = ui.container.querySelector('.bq-reading-text')
      expect(element).not.toBeNull()
      return element
    })
    if (originalText === null) throw new Error('the original layer rendered no body')
    selectWithin(originalText, 0, 5)
    const originalPopup = await waitFor(() => ui.getByLabelText(interactionZh['selection.title']))
    expect(originalPopup.querySelector('[data-bq-selection-layer]')?.textContent)
      .toBe(interactionZh['selection.layerOriginal'])
    expect(ui.getByRole('button', { name: interactionZh['selection.confirm'] }).textContent)
      .toBe(interactionZh['selection.confirm'])
    expect(originalPopup.textContent).not.toContain('quote-fork')

    // The translated layer names itself instead: one popup, two origins, never one mistaken for the other.
    await ui.openVariant()
    selectWithin(unitOf(ui.container, UNIT_TWO), 1, 3)
    const translatedPopup = await waitFor(() => {
      const element = ui.getByLabelText(interactionZh['selection.title'])
      expect(element.querySelector('[data-bq-selection-layer]')?.textContent)
        .toBe(interactionZh['selection.layerTranslation'])
      return element
    })
    expect(ui.getByRole('button', { name: interactionZh['selection.confirm'] }).textContent)
      .toBe('引用此段')
    expect(translatedPopup.textContent).not.toContain('quote-fork')
  })

  it('places the popup under the selection, clear of the header, and closes it with Escape', async () => {
    const ui = mount()
    ui.open()
    await ui.openVariant()

    // The fragment sits low in the window and the header ends at 120: the popup opens under the fragment,
    // and the header is the lower bound it may never cross.
    installLayout(boxOf(300, 320, 40, 240), boxOf(0, 120, 0, 1024))
    selectWithin(unitOf(ui.container, UNIT_TWO), 1, 3)

    await waitFor(() => {
      const popup = ui.container.querySelector('.bq-selection-popup') as HTMLElement | null
      expect(popup?.style.top).toBe('328px')
    })
    const popup = ui.container.querySelector('.bq-selection-popup') as HTMLElement
    expect(popup.style.left).toBe('40px')

    // Escape is the popup's Cancel from the keyboard: the draft and the selection both go. The keyup
    // that follows must not report the old DOM selection and reopen the popup.
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.keyUp(window, { key: 'Escape' })
    await waitFor(() => { expect(ui.queryByLabelText(interactionZh['selection.quote'])).toBeNull() })
    expect(ui.state().selection).toBeUndefined()

    // A fragment the layout places inside the header never lifts the popup over it: the header's lower edge
    // outranks the fragment, so the popup lands 8 pixels below it instead of on top of the controls.
    installLayout(boxOf(10, 20, 40, 240), boxOf(0, 120, 0, 1024))
    selectWithin(unitOf(ui.container, UNIT_ONE), 1, 3)
    await waitFor(() => {
      const next = ui.container.querySelector('.bq-selection-popup') as HTMLElement | null
      expect(next?.style.top).toBe('128px')
    })
  })

  it('names the popup a two-paragraph drag cannot open', async () => {
    const ui = mount()
    ui.open()
    await ui.openVariant()

    // A plain click leaves a caret — between two paragraphs, whose gap belongs to no unit, and inside one
    // paragraph. Neither is a rejected selection, so the notice stays quiet and the reader is not scolded
    // for clicking.
    const body = ui.container.querySelector('[data-bq-reading-body]')
    if (body === null) throw new Error('the reading body did not render')
    placeCaretIn(body, 0)
    await act(async () => {})
    expect(ui.queryByText(interactionZh['translation.crossUnitSelection'])).toBeNull()
    selectWithin(unitOf(ui.container, UNIT_TWO), 1, 1)
    await act(async () => {})
    expect(ui.queryByText(interactionZh['translation.crossUnitSelection'])).toBeNull()

    selectAcross(unitOf(ui.container, UNIT_ONE), 2, unitOf(ui.container, UNIT_TWO), 2)
    await waitFor(() => { expect(ui.getByText(interactionZh['translation.crossUnitSelection'])).toBeTruthy() })

    // A drag over two paragraphs looks deliberate, so the reader is told why it quoted nothing instead of
    // being left with a popup that never appeared.
    expect(ui.queryByLabelText(interactionZh['selection.quote'])).toBeNull()
    expect(ui.state().selection).toBeUndefined()

    // A quotable selection inside one paragraph answers the notice.
    selectWithin(unitOf(ui.container, UNIT_TWO), 1, 3)
    await waitFor(() => { expect(ui.queryByText(interactionZh['translation.crossUnitSelection'])).toBeNull() })
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('二段')
  })

  it('rejects a quote that crosses two units', async () => {
    const ui = mount()
    ui.open()
    await ui.openVariant()

    selectAcross(unitOf(ui.container, UNIT_ONE), 2, unitOf(ui.container, UNIT_TWO), 2)
    await act(async () => {})

    // Two units name no single anchor, so nothing is drafted and nothing can be quoted.
    expect(ui.queryByLabelText(interactionZh['selection.quote'])).toBeNull()
    expect(ui.state().selection).toBeUndefined()
    expect(ui.confirmTranslationQuoteFork).not.toHaveBeenCalled()
  })

  it('refuses the quote once the translated body moved', async () => {
    const ui = mount()
    ui.open()
    await ui.openVariant()

    selectWithin(unitOf(ui.container, UNIT_TWO), 1, 3)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('二段') })

    // The Host re-translates the unit the reader selected from, and the panel rereads the projection.
    ui.bodies.set(UNIT_TWO, '第二段重译。')
    await ui.reportIndexChange()
    await waitFor(() => { expect(unitOf(ui.container, UNIT_TWO).textContent).toBe('第二段重译。') })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))

    await waitFor(() => {
      expect(ui.getByRole('alert').textContent).toBe(
        interactionZh['selection.failed'].replace('{reason}', interactionZh['translation.staleSelection']),
      )
    })
    // The quote's recorded body is not the one on screen, so no child is created and the draft stays.
    expect(ui.confirmTranslationQuoteFork).not.toHaveBeenCalled()
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('二段')
  })

  it('returns to the original document from the settled quote without opening the session', async () => {
    const ui = mount()
    ui.open()
    await ui.openVariant()

    selectWithin(unitOf(ui.container, UNIT_TWO), 1, 3)
    await waitFor(() => { expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('二段') })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))

    const created = interactionZh['reading.forkCreated'].replace('{quote}', '二段')
    await waitFor(() => { expect(ui.getByText(created)).toBeTruthy() })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['translation.viewOriginal'] }))

    // The comparison is the original projection: the variant closes and no child session is opened.
    await waitFor(() => { expect(ui.state().variant).toBeUndefined() })
    expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe(SOURCE)
    expect(ui.openChild).not.toHaveBeenCalled()
  })
})
