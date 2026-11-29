// @vitest-environment jsdom
/**
 * The document entries: the file tree's action and the registered command, both of which open the
 * reading view through the registration, and the session identity a read is issued under when the reader
 * selected none.
 *
 * The entries are driven through the real `registerInteraction`, so the assertions cover the
 * production path — the slot contribution's inject face and the registered shortcut command — rather
 * than a hand-wired component stand-in.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { LINEAGE_BRIDGE_FILE } from '../src/lineage/transport.ts'
import { registerInteraction } from '../src/client/interaction.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { DocumentEntry, type DocumentEntryInjected, type DocumentEntryProps } from '../src/client/reading/DocumentEntry.tsx'
import { READING_PANEL_ID, ReadingView, type ReadingViewInjected, type ReadingViewProps } from '../src/client/reading/ReadingView.tsx'
import { createStubRuntime, page, pendingReadingRequest, registeredReadingProps, translate, type StubRuntime } from './interaction-fixture.client.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
  }
})

const SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }
const EMPTY_BRIDGE = page(JSON.stringify({ version: 1, generatedAt: '', forest: [] }))

const runtimes: StubRuntime[] = []

afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  cleanup()
})

function start(options: Parameters<typeof createStubRuntime>[0] = {}): StubRuntime {
  const runtime = createStubRuntime(options)
  registerInteraction(runtime.ctx)
  runtimes.push(runtime)
  return runtime
}

/**
 * Render the file tree's action with the inject face the registration installed.
 * @param runtime - the started registration.
 * @param absolutePath - the directory the tree shows, the action's owner prop.
 * @returns the rendered action.
 */
function mountEntry(runtime: StubRuntime, absolutePath = '/workspace/docs') {
  const props = {
    absolutePath,
    ...runtime.face<DocumentEntryInjected>('sidebar.right.tab.files.actions'),
    t: translate,
  }
  return render(<DocumentEntry {...(props as unknown as DocumentEntryProps)} />)
}

/**
 * Render the reading panel the registration installed, over the store handle it created.
 *
 * The component is what consumes a request and seeds its path input, so this is the one place the
 * entry's seed becomes visible to the reader.
 * @param runtime - the started registration.
 * @returns the rendered panel and the input the reader typed into.
 */
function mountReading(runtime: StubRuntime) {
  const props = registeredReadingProps(runtime, SESSIONS)
  return render(<ReadingView {...(props as unknown as ReadingViewProps)} />)
}

describe('document entries', () => {
  it('opens the reading view from the file tree action and the registered command', () => {
    const runtime = start()
    const entry = mountEntry(runtime)

    fireEvent.click(entry.getByRole('button', { name: interactionZh['reading.openEntry'] }))

    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(pendingReadingRequest(runtime)).toMatchObject({ path: '/workspace/docs', seed: true })

    // The registered command is the second entry to the same panel; the reader's own path follows.
    const command = runtime.commands[0]
    expect(command?.id).toBe('betterQuotes.readDocument')
    const resolved = command?.resolve()
    expect(resolved?.status).toBe('handled')
    resolved?.run?.()

    expect(runtime.selections).toEqual([READING_PANEL_ID, READING_PANEL_ID])
    expect(pendingReadingRequest(runtime)).toMatchObject({ path: '', seed: false })
  })

  it('reads a document with no session selected under the first catalogued session', async () => {
    const runtime = start({
      sessionId: undefined,
      catalog: ['session-7'],
      byPath: { '/workspace/notes.txt': [page('catalogued body')], [LINEAGE_BRIDGE_FILE]: [EMPTY_BRIDGE] },
    })

    // Opening the view is not a session-bound act: a browser with no session selected reaches the panel
    // and its path input, which is the whole point of the sidebar panel row and this command.
    const resolved = runtime.commands[0]?.resolve()
    expect(resolved?.status).toBe('handled')
    resolved?.run?.()
    expect(runtime.selections).toEqual([READING_PANEL_ID])

    // The document then reads under the workspace's own session instead of a chat the reader had to
    // select first: the panel renders its body, and no session had to be created for it.
    runtime.face<ReadingViewInjected>('main').openDocument('/workspace/notes.txt')
    const ui = mountReading(runtime)
    await waitFor(() => {
      expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe('catalogued body')
    })
    expect(runtime.sessions.create).not.toHaveBeenCalled()
    // One identity answered both reads: the document, and the lineage bridge of the same panel.
    expect(new Set(runtime.readSessions.map(entry => entry.sessionId))).toEqual(new Set(['session-7']))
  })

  it('provisions a reading session when the workspace has none and reads the document', async () => {
    const runtime = start({
      sessionId: undefined,
      byPath: { '/workspace/notes.txt': [page('provisioned body')], [LINEAGE_BRIDGE_FILE]: [EMPTY_BRIDGE] },
    })

    runtime.face<ReadingViewInjected>('main').openDocument('/workspace/notes.txt')
    const ui = mountReading(runtime)
    await waitFor(() => {
      expect(ui.container.querySelector('.bq-reading-text')?.textContent).toBe('provisioned body')
    })

    // A workspace with no session at all still reads: one blank session is created for the workspace
    // root and never opened, so no conversation was started to reach the file.
    expect(runtime.sessions.create).toHaveBeenCalledOnce()
    expect(runtime.opened).toEqual([])
    expect(runtime.pageReads).toContainEqual({ path: '/workspace/notes.txt', offset: 1 })
    expect(new Set(runtime.readSessions.map(entry => entry.sessionId))).toEqual(new Set(['child-1']))
    // The document address carries the identity the read was issued under, not the empty id a load
    // that never settled would leave behind.
    expect(ui.container.querySelector<HTMLElement>('.bq-reading-title')?.title).toBe('/workspace/notes.txt')
    expect(ui.container.querySelector('[role="alert"]')).toBeNull()
  })

  it('reports the missing identity when no session can be obtained at all', async () => {
    const rejection = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const runtime = start({ sessionId: undefined, createError: new Error('create refused') })

    // The refusal belongs to the read, not to opening the view: nothing is selected, the catalog is
    // empty, and the Host refused the session a document read would be issued under.
    await expect(runtime.face<ReadingViewInjected>('main').loadDocument('/workspace/notes.md'))
      .rejects.toThrow(interactionZh['reading.noSession'])
    expect(runtime.pageReads).toEqual([])
    // The cause is kept for diagnosis rather than swallowed with the locale-owned sentence.
    expect(rejection).toHaveBeenCalledWith('better-quotes: creating the reading session failed', expect.any(Error))
  })

  it('seeds the reading path input from the file tree directory without reading it', async () => {
    const runtime = start({ pages: [page('Alpha beta gamma')] })
    const entry = mountEntry(runtime, '/workspace/docs')

    fireEvent.click(entry.getByRole('button', { name: interactionZh['reading.openEntry'] }))

    const ui = mountReading(runtime)
    await waitFor(() => {
      expect((ui.getByLabelText(interactionZh['reading.pathLabel']) as HTMLInputElement).value).toBe('/workspace/docs')
    })
    // A directory is where the reader starts editing, not a document: the entry issues no read and the
    // header names no document yet.
    expect(runtime.pageReads.filter(read => read.path === '/workspace/docs')).toEqual([])
    expect(ui.container.querySelector<HTMLElement>('.bq-reading-title')?.getAttribute('title')).toBeNull()
  })

  it('removes the document entry contributions on disposal', () => {
    const runtime = start()
    expect(runtime.registration('sidebar.right.tab.files.actions')).toBeDefined()
    expect(runtime.commands.map(command => command.id)).toContain('betterQuotes.readDocument')

    runtime.dispose()

    expect(runtime.registration('sidebar.right.tab.files.actions')).toBeUndefined()
    expect(runtime.commands).toEqual([])
  })
})
