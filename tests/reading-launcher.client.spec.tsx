// @vitest-environment jsdom
/**
 * The reading view's root entry: a sidebar panel row and a default shortcut, both usable with no session.
 *
 * The file-tree action the domain already contributed lives inside a session-scoped tab, and the native
 * dialog is Desktop-only, so a browser reader with no session had no way to reach the reading view at all.
 * These cases drive the production registration and pin the replacement: one root-scoped list row whose
 * id is the main panel key (which is what makes the sidebar's own click select this panel), and a default
 * binding for the reading command. Both open the panel with no session and no address, and the panel it
 * opens is the real one rendering its idle state.
 */
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerInteraction } from '../src/client/interaction.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { READING_PANEL_ID, ReadingView, type ReadingViewProps } from '../src/client/reading/ReadingView.tsx'
import { createStubRuntime, pendingReadingRequest, registeredReadingProps, type StubRuntime } from './interaction-fixture.client.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    Tag: ({ children }: { children?: unknown }) => createElement('span', null, children as never),
    Tooltip: ({ children }: { children?: unknown }) => children,
    IconListPenOutlineRegular: ({ size }: { size: number }) => createElement('svg', { 'data-launcher-glyph': String(size) }),
  }
})

/** A browser with no session open: the state the launcher has to work in. */
const NO_SESSION = { sessionId: undefined } as const

const NO_SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }

const runtimes: StubRuntime[] = []

afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  cleanup()
})

/**
 * Register the domain the way the plugin does, on a browser with no session.
 * @returns the started registration.
 */
function start(): StubRuntime {
  const runtime = createStubRuntime(NO_SESSION)
  registerInteraction(runtime.ctx)
  runtimes.push(runtime)
  return runtime
}

describe('reading view root entry', () => {
  it('opens the reading view from the sidebar panel row with no session', () => {
    const runtime = start()

    // The row is a list contribution whose id is the main panel key: the sidebar addresses the panel by
    // it, shows the registration's name, and its own click calls the layout with that id.
    const row = runtime.registration('sidebar.panellist', READING_PANEL_ID)
    expect(row?.id).toBe(READING_PANEL_ID)
    expect(row?.label()).toBe(interactionZh['reading.launcher'])
    expect(runtime.panels).toEqual([READING_PANEL_ID])

    // The click the sidebar performs. It only resolves because the panel is registered under that key:
    // the stub layout refuses an id no main panel answers for.
    runtime.selectPanel(READING_PANEL_ID)
    expect(runtime.selections).toEqual([READING_PANEL_ID])

    // What the reader then sees: the real panel, with no session bound and no address asked for. The idle
    // state and its path input are the entry a reader without a session uses.
    const props = registeredReadingProps(runtime, NO_SESSIONS) as unknown as ReadingViewProps
    const ui = render(createElement(ReadingView, props))
    expect(ui.container.textContent).toContain(interactionZh['reading.idle'])
    // The idle split explains itself and offers no parent control; there is no node to go back from.
    expect(ui.getByText(interactionZh['reading.lineageIdle'])).toBeTruthy()
    expect(ui.queryByRole('button', { name: interactionZh['lineage.back'] })).toBeNull()
    expect(ui.queryByText(interactionZh['lineage.backUnavailable'])).toBeNull()
    // The address entry lives in the overflow menu; a reader without a session opens it from there.
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.more'] }))
    expect(ui.getByLabelText(interactionZh['reading.pathLabel'])).toBeDefined()
    // Nothing claims a read happened: no file was paged and no address was refused.
    expect(runtime.pageReads).toEqual([])
    expect(ui.container.querySelector('[role="alert"]')).toBeNull()
  })

  it('binds a default shortcut to the reading command and keeps it callable without a session', () => {
    const runtime = start()

    const command = runtime.commands.find(candidate => candidate.id === 'betterQuotes.readDocument')
    // A keyboard path exists in every profile this plugin ships; web Linux is absent on purpose, because
    // the shortcut registry admits only three combinations there and throws on any other default.
    expect(Object.keys(command?.defaults ?? {})).toEqual([
      'desktop:macos', 'desktop:windows', 'desktop:linux', 'web:macos', 'web:windows',
    ])
    expect(command?.defaults['desktop:macos']).toEqual({ code: 'KeyD', modifiers: ['primary', 'shift'] })
    // The binding is this plugin's alone: no other command it registers claims the same combination.
    const claimed = runtime.commands
      .filter(candidate => candidate.id !== 'betterQuotes.readDocument')
      .flatMap(candidate => Object.entries(candidate.defaults ?? {}))
    expect(claimed.some(([profile, binding]) => profile === 'desktop:macos'
      && binding.code === 'KeyD'
      && binding.modifiers.join('+') === 'primary+shift')).toBe(false)

    // Opening the view is the whole command, so it stays available with no session.
    const resolved = command?.resolve()
    expect(resolved?.status).toBe('handled')
    resolved?.run?.()
    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(pendingReadingRequest(runtime)).toMatchObject({ path: '' })
  })

  it('removes the sidebar row and the shortcut on disposal', () => {
    const runtime = start()
    expect(runtime.registration('sidebar.panellist', READING_PANEL_ID)).toBeDefined()
    expect(runtime.commands.map(command => command.id)).toContain('betterQuotes.readDocument')

    runtime.dispose()

    expect(runtime.registration('sidebar.panellist', READING_PANEL_ID)).toBeUndefined()
    expect(runtime.commands.map(command => command.id)).not.toContain('betterQuotes.readDocument')
  })
})
