// @vitest-environment jsdom
/**
 * Drag and drop onto the reading view (leaf 2.26): the payload a file manager's drag carries names a
 * document, and a payload that names none is ignored rather than addressed.
 *
 * Both halves of the gesture are covered, because each decides something different: `dragover` is what
 * makes a drop possible at all (a drag the view does not accept never fires `drop`), and `drop` is where
 * the payload becomes a path. The payload itself is resolved by the pure `drop-path` module, so its
 * decoding rules are asserted here directly instead of only through an event.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, type RenderResult } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { registerInteraction } from '../src/client/interaction.ts'
import { droppedPath, dropsPath } from '../src/client/reading/drop-path.ts'
import { ReadingView, READING_PANEL_ID, type ReadingViewInjected, type ReadingViewProps } from '../src/client/reading/ReadingView.tsx'
import {
  createStubRuntime,
  pendingReadingRequest,
  registeredReadingProps,
  type StubRuntime,
} from './interaction-fixture.client.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    IconContextInjectionOutlineRegular: () => null,
  }
})

const SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }

const runtimes: StubRuntime[] = []

afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  vi.restoreAllMocks()
  cleanup()
})

/** One drag payload as a `DataTransfer` reports it: advertised formats and their text. */
function carrier(types: readonly string[], data: Readonly<Record<string, string>> = {}): DataTransfer {
  return {
    types,
    getData: (format: string) => data[format] ?? '',
  } as unknown as DataTransfer
}

/**
 * Dispatch one drag event at an element, with the payload the browser would attach.
 * @param of - element the gesture targets.
 * @param type - DOM event name.
 * @param payload - the drag payload, or null for an event that carries none.
 * @returns the dispatched event, so a case can read `defaultPrevented`.
 */
function drag(of: Element, type: 'dragover' | 'drop', payload: DataTransfer | null): Event {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(event, { dataTransfer: payload })
  of.dispatchEvent(event)
  return event
}

/**
 * Mount the reading panel the registration installed, over the inject face it installed.
 * @returns the panel, its drop zone, and the started registration.
 */
function mount(): { ui: RenderResult; zone: Element; runtime: StubRuntime } {
  const runtime = createStubRuntime({})
  registerInteraction(runtime.ctx)
  runtimes.push(runtime)
  const props = registeredReadingProps(runtime, SESSIONS)
  const ui = render(<ReadingView {...(props as unknown as ReadingViewProps)} />)
  const zone = ui.container.querySelector('[data-bq-reading]')
  if (zone === null) throw new Error('the reading panel rendered no drop zone')
  return { ui, zone, runtime }
}

describe('reading drag and drop', () => {
  it('opens the reading view at the path carried by a file drop', () => {
    const { zone, runtime } = mount()
    // The comment line and the blank line belong to the format, not to the address.
    const payload = carrier(['text/uri-list'], {
      'text/uri-list': '# dragged from the file manager\r\n\r\nfile:///Users/reader/Papers/a%20b.md\r\n',
    })

    const over = drag(zone, 'dragover', payload)
    expect(over.defaultPrevented).toBe(true)

    const dropped = drag(zone, 'drop', payload)
    expect(dropped.defaultPrevented).toBe(true)
    // The gesture reaches the document through the registered inject face, exactly as an entry does.
    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(pendingReadingRequest(runtime))
      .toMatchObject({ path: '/Users/reader/Papers/a b.md', seed: false })
  })

  it('ignores a content only drop that carries no workspace path', () => {
    const { zone, runtime } = mount()
    // A file dragged out of a web page advertises its bytes and no address; a text selection carries
    // text that is not a path.
    const bytes = carrier(['Files'])
    const prose = carrier(['text/plain'], { 'text/plain': 'a paragraph dragged between applications' })

    const overBytes = drag(zone, 'dragover', bytes)
    const overProse = drag(zone, 'dragover', prose)
    expect(overBytes.defaultPrevented).toBe(false)
    expect(overProse.defaultPrevented).toBe(true)

    drag(zone, 'drop', bytes)
    drag(zone, 'drop', prose)

    // Nothing was addressed: no panel selected, no document requested, no path invented.
    expect(runtime.selections).toEqual([])
    expect(pendingReadingRequest(runtime)).toBeUndefined()
  })
})

describe('dropped path', () => {
  it('reads a local file URI, an absolute text path, and a Windows drive path', () => {
    expect(droppedPath(carrier(['text/uri-list'], { 'text/uri-list': 'file:///notes/my%20notes.md' })))
      .toBe('/notes/my notes.md')
    expect(droppedPath(carrier(['text/plain'], { 'text/plain': '  /notes/plain.md\n' }))).toBe('/notes/plain.md')
    expect(droppedPath(carrier(['text/uri-list'], { 'text/uri-list': 'file:///C:/notes/draft.md' })))
      .toBe('C:/notes/draft.md')
    expect(droppedPath(carrier(['text/uri-list'], { 'text/uri-list': 'file://server/share/draft.md' })))
      .toBe('//server/share/draft.md')
  })

  it('resolves nothing from a link, a relative name, or a malformed payload', () => {
    expect(dropsPath(null)).toBe(false)
    expect(droppedPath(null)).toBeUndefined()
    expect(droppedPath(carrier(['text/uri-list'], { 'text/uri-list': 'https://example.test/notes.md' })))
      .toBeUndefined()
    expect(droppedPath(carrier(['text/plain'], { 'text/plain': 'notes.md' }))).toBeUndefined()
    expect(droppedPath(carrier(['text/uri-list'], { 'text/uri-list': 'file:///notes/bad%zz.md' })))
      .toBeUndefined()
    // A format the view does not read is not a path either, even when it holds one.
    expect(droppedPath(carrier(['application/x-custom'], { 'application/x-custom': '/notes/x.md' })))
      .toBeUndefined()
  })
})
