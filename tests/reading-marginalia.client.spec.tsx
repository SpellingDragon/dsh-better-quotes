// @vitest-environment jsdom
/**
 * Marginalia: the fragments beside the reading column, their quote-fork child counts and states, and the
 * inline chip strip that replaces the rail when the column is narrow.
 *
 * The markers come from one pure derivation over a single measurement, so the two presentations cannot
 * disagree: a chip and a marker are the same marker, and narrowing the column only moves it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement, useSyncExternalStore, type ReactNode } from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { documentRootId } from '../src/lineage/anchor.ts'
import { bridgeView } from '../src/client/lineage-bridge.ts'
import type { LineageBridge } from '../src/lineage/types.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import type { ReadingDiscussion } from '../src/client/reading/discussion.ts'
import type { DocumentRequest } from '../src/client/reading/request.ts'
import { marginaliaMarkers } from '../src/client/reading/marginalia-model.ts'
import { createReadingStore, type ReadingState } from '../src/client/reading/reading-store.ts'
import { ReadingView, type ReadingViewProps } from '../src/client/reading/ReadingView.tsx'
import { installInteractionStyles } from '../src/client/styles.interaction.ts'
import { lineageHook, translate } from './interaction-fixture.client.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
  }
})

afterEach(() => { cleanup() })

const ROOT_PATH = '/docs/guide.txt'
const BODY = 'Alpha visible fragment beta.\nThen scrolled fragment moves away.\n'
const DOCUMENT = { text: BODY, version: 'v1', contentHash: 'a'.repeat(64), format: 'markdown' as const }

/** One document root: two fragments with children, one fragment without. */
const BRIDGE: LineageBridge = {
  version: 1,
  generatedAt: '2026-04-01T00:00:00.000Z',
  forest: [{
    root: { kind: 'document', path: ROOT_PATH, contentHash: 'hash-1' },
    nodes: [
      { id: ROOT_PATH, kind: 'document' },
      { id: 'child-a', kind: 'session', title: 'First fork' },
      { id: 'child-b', kind: 'session', title: 'Second fork' },
      { id: 'child-stale', kind: 'session', title: 'Stale fork' },
      { id: 'child-deleted', kind: 'session', title: 'Deleted fork', tombstone: true },
    ],
    edges: [
      {
        from: ROOT_PATH,
        to: 'child-a',
        quote: 'visible fragment',
        anchor: { exact: 'visible fragment', prefix: 'Alpha ', suffix: ' beta.', offsetHint: 6 },
      },
      {
        from: ROOT_PATH,
        to: 'child-b',
        quote: 'visible fragment',
        anchor: { exact: 'visible fragment', prefix: 'Alpha ', suffix: ' beta.', offsetHint: 6 },
      },
      {
        from: ROOT_PATH,
        to: 'child-stale',
        quote: 'visible fragment',
        anchor: { exact: 'visible fragment', prefix: 'Alpha ', suffix: ' beta.', offsetHint: 9 },
        stale: true,
      },
      {
        from: ROOT_PATH,
        to: 'child-deleted',
        quote: 'scrolled fragment',
        anchor: { exact: 'scrolled fragment', prefix: 'Then ', suffix: ' moves away.', offsetHint: 40 },
      },
    ],
  }],
}

const VIEW = bridgeView(BRIDGE)
const SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }

interface MountOptions {
  /** Child sessions whose fragment the reading viewport renders. */
  readonly inView: Set<string>
  /** Measured box of each in-view fragment, keyed by child session. */
  readonly boxes?: Record<string, { top: number; bottom: number }>
}

/**
 * Mount the reading panel over a committed document, with the apply world's measurement stubbed.
 * @param options - which fragments are in view and where their boxes sit.
 * @returns the rendered panel and the inject stubs it reached.
 */
function mount(options: MountOptions) {
  const instance = createReadingStore().create()
  instance.actions.beginLoad({ sessionId: SessionId('session-1'), address: { kind: 'document', path: ROOT_PATH }, rootDocumentId: documentRootId(ROOT_PATH) })
  instance.actions.commitDocument(DOCUMENT)

  const focusFragment = vi.fn()
  const discussChild = vi.fn()
  const props = {
    useStore: <S,>(selector: (state: ReadingState) => S): S => useSyncExternalStore(
      (notify: () => void) => instance.subscribe(notify),
      () => selector(instance.getSnapshot()),
    ),
    actions: instance.actions,
    useSessions: <S,>(selector: (state: SessionListState) => S): S => selector(SESSIONS),
    useDiscussion: <S,>(selector: (value: ReadingDiscussion | undefined) => S): S => selector(undefined),
    // No entry asked for a document in these cases: the panel renders the store's own state.
    useRequest: <S,>(selector: (value: DocumentRequest | undefined) => S): S => selector(undefined),
    useLineage: lineageHook(),
    openDocument: vi.fn(),
    loadDocument: vi.fn(),
    closeDocument: vi.fn(),
    confirmQuoteFork: vi.fn(),
    highlightSupported: true,
    paintHighlight: vi.fn(),
    childrenOf: VIEW.childrenOf,
    treeOf: VIEW.treeOf,
    parentOf: VIEW.parentOf,
    measure: (anchors: readonly { childSessionId: string }[]) => {
      const boxes = options.boxes ?? {
        'child-a': { top: 10, bottom: 30 },
        'child-b': { top: 10, bottom: 30 },
        'child-stale': { top: 10, bottom: 30 },
        'child-deleted': { top: 40, bottom: 60 },
      }
      return {
        viewport: { top: 0, left: 0, bottom: 400, right: 200 },
        anchors: anchors
          .filter(anchor => options.inView.has(anchor.childSessionId))
          .flatMap((anchor) => {
            const box = boxes[anchor.childSessionId]
            return box === undefined ? [] : [{ childSessionId: anchor.childSessionId, rect: { ...box, left: 0, right: 200 } }]
          }),
      }
    },
    jumpToChild: vi.fn(),
    backToParent: vi.fn(),
    discussChild,
    focusFragment,
    translationCatalog: vi.fn(async () => undefined),
    translationIndex: vi.fn(async () => { throw new Error('no translation fixture') }),
    translationUnitBody: vi.fn(async () => undefined),
    SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
    renderSlot: () => null,
    t: translate,
  }

  const ui = render(createElement(ReadingView, props as unknown as ReadingViewProps))
  return { ...ui, instance, focusFragment, discussChild }
}

describe('reading marginalia', () => {
  it('renders a margin marker per fragment with its child count and focuses the discussion on click', () => {
    const ui = mount({ inView: new Set(['child-a', 'child-b', 'child-stale']) })

    const rail = ui.container.querySelector('[data-bq-marginalia-rail]')
    if (rail === null) throw new Error('no margin rail')
    const markers = rail.querySelectorAll('[data-bq-marginalia-marker]')
    // One marker for the fragment, however many quote-forks quote it: three children, one fragment.
    expect(markers).toHaveLength(1)
    expect(markers[0]?.getAttribute('data-bq-marginalia-marker')).toBe('visible fragment')
    expect(markers[0]?.querySelector('[data-bq-marginalia-count]')?.textContent).toBe('3')
    // Its state dots report the stale child and no deleted one on this fragment.
    expect(markers[0]?.querySelector('[data-bq-marginalia-stale]')).not.toBeNull()
    expect(markers[0]?.querySelector('[data-bq-marginalia-tombstone]')).toBeNull()

    fireEvent.click(markers[0] as HTMLElement)

    expect(ui.focusFragment).toHaveBeenCalledWith({ nodeId: ROOT_PATH, quote: 'visible fragment', offsetHint: 6 })
    // Focusing is navigation inside the reading view: it does not open the child session.
    expect(ui.discussChild).not.toHaveBeenCalled()
  })

  it('omits a marker for a fragment without quote fork children', () => {
    // Only the tombstoned fragment of the second paragraph is in view; the first fragment's children are
    // scrolled away, and no fragment without children is in view at all.
    const ui = mount({ inView: new Set(['child-deleted']) })

    const markers = ui.container.querySelectorAll('[data-bq-marginalia-marker]')
    expect(markers).toHaveLength(1)
    expect(markers[0]?.getAttribute('data-bq-marginalia-marker')).toBe('scrolled fragment')
    // A tombstone child still marks its fragment: the relation survives the deleted session.
    expect(markers[0]?.querySelector('[data-bq-marginalia-tombstone]')).not.toBeNull()
    // Nothing marks a fragment the model never derived a group for.
    expect(ui.container.querySelectorAll('[data-bq-marginalia-marker]')).toHaveLength(1)

    // With no children in view, the document shows no marker at all.
    const empty = mount({ inView: new Set() })
    expect(empty.container.querySelector('[data-bq-marginalia-rail]')).toBeNull()
    expect(empty.container.querySelector('[data-bq-marginalia-chips]')).toBeNull()
  })

  it('degrades margin markers to inline chips on a narrow reading column', () => {
    const dispose = installInteractionStyles()
    const ui = mount({ inView: new Set(['child-a', 'child-b', 'child-stale']) })

    const chips = ui.container.querySelector('[data-bq-marginalia-chips]')
    if (chips === null) throw new Error('no inline chip strip')
    const chip = chips.querySelector('[data-bq-marginalia-chip]')
    if (chip === null) throw new Error('no inline chip')
    // The same marker, in the place the narrow column has room for it.
    expect(chip.getAttribute('data-bq-marginalia-chip')).toBe('visible fragment')
    expect(chip.querySelector('[data-bq-marginalia-count]')?.textContent).toBe('3')

    // The breakpoint is presentation only: the stylesheet hides the rail and shows the chips.
    const style = globalThis.document.getElementById('dsh-better-quotes-interaction-styles')
    const css = style?.textContent ?? ''
    expect(css).toContain('@media (max-width: 767px)')
    expect(css).toContain('.bq-reading-body')
    expect(css).toMatch(/@media \(max-width: 767px\) \{[^}]*\.bq-marginalia-rail \{\s*display: none;/u)

    dispose()
  })

  it('keeps the same marker model and click behavior in the inline degradation', () => {
    const ui = mount({ inView: new Set(['child-a', 'child-b', 'child-stale']) })

    const marker = ui.container.querySelector('[data-bq-marginalia-marker]')
    const chip = ui.container.querySelector('[data-bq-marginalia-chip]')
    if (marker === null || chip === null) throw new Error('both presentations must render')

    // One model, two presentations: same fragment, same count, same accessible name.
    expect(chip.getAttribute('data-bq-marginalia-marker')).toBeNull()
    expect(chip.getAttribute('data-bq-marginalia-chip')).toBe(marker.getAttribute('data-bq-marginalia-marker'))
    expect(chip.getAttribute('aria-label')).toBe(marker.getAttribute('aria-label'))
    expect(chip.getAttribute('aria-label')).toBe(interactionZh['marginalia.focus']
      .replace('{count}', '3')
      .replace('{quote}', 'visible fragment'))

    fireEvent.click(chip)
    expect(ui.focusFragment).toHaveBeenCalledWith({ nodeId: ROOT_PATH, quote: 'visible fragment', offsetHint: 6 })
    expect(ui.focusFragment).toHaveBeenCalledTimes(1)
  })
})

describe('marginalia model', () => {
  it('counts one marker per quoted fragment and orders them by height', () => {
    const markers = marginaliaMarkers({
      nodeId: ROOT_PATH,
      viewport: { top: 0, left: 0, bottom: 400, right: 200 },
      anchors: [
        { childSessionId: 'child-a', rect: { top: 50, left: 0, bottom: 70, right: 200 } },
        { childSessionId: 'child-b', rect: { top: 50, left: 0, bottom: 70, right: 200 } },
        { childSessionId: 'child-stale', rect: { top: 50, left: 0, bottom: 70, right: 200 } },
        { childSessionId: 'child-deleted', rect: { top: 10, left: 0, bottom: 30, right: 200 } },
      ],
      reads: VIEW,
    })

    expect(markers.map(marker => [marker.quote, marker.childCount, marker.staleCount, marker.tombstoneCount, marker.top]))
      .toEqual([
        ['scrolled fragment', 1, 0, 1, 10],
        ['visible fragment', 3, 1, 0, 50],
      ])
  })

  it('separates repeated quotes measured at different positions', () => {
    const markers = marginaliaMarkers({
      nodeId: ROOT_PATH,
      viewport: { top: 0, left: 0, bottom: 400, right: 200 },
      anchors: [
        { childSessionId: 'child-a', rect: { top: 50, left: 0, bottom: 70, right: 200 } },
        { childSessionId: 'child-b', rect: { top: 150, left: 0, bottom: 170, right: 200 } },
      ],
      reads: VIEW,
    })

    expect(markers.map(marker => [marker.quote, marker.childCount, marker.top]))
      .toEqual([['visible fragment', 1, 50], ['visible fragment', 1, 150]])
  })

  it('marks nothing for a fragment measured outside the viewport', () => {
    const markers = marginaliaMarkers({
      nodeId: ROOT_PATH,
      viewport: { top: 0, left: 0, bottom: 20, right: 200 },
      anchors: [{ childSessionId: 'child-a', rect: { top: 50, left: 0, bottom: 70, right: 200 } }],
      reads: VIEW,
    })

    expect(markers).toEqual([])
  })
})
