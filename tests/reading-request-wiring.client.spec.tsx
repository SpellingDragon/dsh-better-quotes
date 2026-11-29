// @vitest-environment jsdom
/**
 * The request wiring: a document a reader asks for reaches the panel that is already on screen.
 *
 * The registration publishes the open through the `hooks` compartment the renderer binds as `useRequest`,
 * because an entry's inject face is a snapshot taken once per registration. This spec mounts the panel the
 * registration seats *before* anything is asked for, exactly as the shell does, and then drives the
 * reader's own gestures: the address input's submit and an entry's open verb. What it pins is that the body
 * renders the document instead of staying idle — the failure a snapshot-carried request produced.
 */
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerInteraction } from '../src/client/interaction.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { READING_PANEL_ID, ReadingView, type ReadingViewProps } from '../src/client/reading/ReadingView.tsx'
import {
  createStubRuntime,
  page,
  pendingReadingRequest,
  registeredReadingProps,
  type StubRuntime,
} from './interaction-fixture.client.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    Tag: ({ children }: { children?: unknown }) => createElement('span', null, children as never),
    Tooltip: ({ children }: { children?: unknown }) => children,
    IconContextInjectionOutlineRegular: () => null,
  }
})

const SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }
const PATH = '/notes.txt'
const BODY = 'the body the reader asked for'

const runtimes: StubRuntime[] = []

afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  cleanup()
})

/**
 * Start the registration and mount the panel it seats, before any document is asked for.
 *
 * The props are built from the inject face once, the way the renderer takes it once per registration: a
 * request published after this point has no second face to travel through, so the panel sees it only if
 * the registration publishes into the observable its `useRequest` seat reads.
 * @returns the rendered panel and the started registration.
 */
function mountBeforeRequest() {
  const runtime = createStubRuntime({ byPath: { [PATH]: [page(BODY)] } })
  registerInteraction(runtime.ctx)
  runtimes.push(runtime)
  const props = registeredReadingProps(runtime, SESSIONS) as unknown as ReadingViewProps
  const ui = render(<ReadingView {...props} />)
  return { runtime, ...ui }
}

describe('reading request wiring', () => {
  it('loads the document a reader types into the address input after the view is already mounted', async () => {
    const { container, runtime, getByLabelText, getByRole } = mountBeforeRequest()

    // The view a reader gets first: its own header, its address input, and no document.
    expect(runtime.selections).toEqual([])
    expect(container.textContent).toContain(interactionZh['reading.idle'])
    expect(pendingReadingRequest(runtime)).toBeUndefined()

    fireEvent.click(getByRole('button', { name: interactionZh['reading.more'] }))
    fireEvent.change(getByLabelText(interactionZh['reading.pathLabel']), { target: { value: PATH } })
    fireEvent.click(getByRole('button', { name: interactionZh['reading.open'] }))

    // The submit asks the registration to open the path, the registration publishes the request, and the
    // panel reads it: the body shows the document instead of staying idle.
    await waitFor(() => { expect(container.querySelector('.bq-reading-text')?.textContent).toBe(BODY) })
    expect(container.textContent).not.toContain(interactionZh['reading.idle'])
    expect(pendingReadingRequest(runtime)).toMatchObject({ path: PATH, seed: false })
    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(runtime.pageReads.filter(read => read.path === PATH)).toEqual([{ path: PATH, offset: 1 }])
  })

  it('loads a document an entry opens while the panel is already mounted', async () => {
    const { container, runtime } = mountBeforeRequest()

    runtime.face<{ openDocument(address: string): void }>('main').openDocument(PATH)

    await waitFor(() => { expect(container.querySelector('.bq-reading-text')?.textContent).toBe(BODY) })
    expect(pendingReadingRequest(runtime)).toMatchObject({ path: PATH, seed: false })
  })

  it('reopens the same address when it is asked for twice', async () => {
    const { container, runtime } = mountBeforeRequest()
    const face = runtime.face<{ openDocument(address: string): void }>('main')

    face.openDocument(PATH)
    await waitFor(() => { expect(container.querySelector('.bq-reading-text')?.textContent).toBe(BODY) })
    const firstKey = pendingReadingRequest(runtime)?.key

    face.openDocument(PATH)

    // A second open of the same address is a new request, not a repeat the panel may skip.
    await waitFor(() => { expect(pendingReadingRequest(runtime)?.key).not.toBe(firstKey) })
    await waitFor(() => {
      expect(runtime.pageReads.filter(read => read.path === PATH)).toHaveLength(2)
    })
  })
})
