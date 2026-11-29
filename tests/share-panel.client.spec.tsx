// @vitest-environment jsdom
/**
 * The share panel the registration seats: the tree it draws, the packaged nodes it opens, and the read-only
 * guarantees its DOM states.
 *
 * Every case renders the component the real `registerShare` registered, with the store and inject face that
 * registration seated, so the cases state what a recipient's panel does rather than what a hand-built props
 * object can be made to show.
 */
import { act, createElement, useSyncExternalStore, type ComponentType } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SharePanelProps } from '../src/client/share/SharePanel.tsx'
import type { ShareState } from '../src/client/share/share-store.ts'
import {
  createShareStub,
  NOTES_ROOT,
  OTHER_ROOT,
  SHARE_SESSION,
  sharePackageBytes,
  translate,
  zh,
} from './share/client-stub.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => {
  const Button = ({ children, onClick, icon, disabled, 'aria-label': ariaLabel, variant }: {
    children?: React.ReactNode
    onClick?: () => void
    icon?: React.ReactNode
    disabled?: boolean
    'aria-label'?: string
    variant?: string
  }) => createElement('button', { type: 'button', onClick, disabled, 'aria-label': ariaLabel, 'data-variant': variant }, icon, children)
  const Icon = () => null
  return {
    Button,
    MarkdownText: ({ text }: { text: string }) => createElement('p', { 'data-markdown': '' }, text),
    IconChevronLeftOutlineRegular: Icon,
    IconShareOutlineRegular: Icon,
  }
})

afterEach(cleanup)

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Render the panel the registration seated. */
function mountPanel() {
  const stub = createShareStub()
  const store = stub.store()
  const instance = store.create()
  const props = {
    // The renderer binds this seat as a subscribing selector hook; the panel writes through the same
    // instance the inject face does, so a case sees the store the registration actually seated.
    useStore: <S,>(selector: (state: ShareState) => S): S => useSyncExternalStore(
      (notify: () => void) => instance.subscribe(notify),
      () => selector(instance.getSnapshot()),
    ),
    actions: instance.actions,
    ...stub.face(),
    t: translate,
  } as unknown as SharePanelProps
  const component = stub.entry('main').component as ComponentType<SharePanelProps>
  const ui = render(createElement(component, props))
  return { stub, instance, ui, face: stub.face() }
}

/** Open the packaged fixture through the registered inject face. */
async function openFixturePackage(stub: ReturnType<typeof createShareStub>, bytes = sharePackageBytes()) {
  await act(async () => {
    await stub.face().openPackage(bytes.buffer as ArrayBuffer)
  })
}

describe('share panel', () => {
  it('opens a share package and renders the lineage tree from the snapshot forest', async () => {
    const { stub, ui } = mountPanel()

    await openFixturePackage(stub)

    // One row per packaged root document, in root id order, plus the drawn nodes of the first tree.
    const rows = [...ui.container.querySelectorAll('.bq-share-tree-name')].map(row => row.textContent)
    expect(rows).toEqual(['notes.md', 'other.md'])
    expect(ui.container.querySelector(`[data-node="${NOTES_ROOT}"]`)).not.toBeNull()
    expect(ui.container.querySelector(`[data-node="${SHARE_SESSION}"]`)).not.toBeNull()
    expect(ui.container.querySelectorAll('.bq-share-connector')).toHaveLength(1)
    stub.dispose()
  })

  it('opens a read only transcript when a session node is clicked', async () => {
    const { stub, ui } = mountPanel()
    await openFixturePackage(stub)

    fireEvent.click(ui.container.querySelector<HTMLElement>(`[data-node="${SHARE_SESSION}"]`)!)

    // The transcript is the package's own log: provenance, the quote card, and the events that are not
    // messages, with no composer and no send action anywhere in the pane.
    expect(ui.container.querySelector('[data-reading="transcript"]')).not.toBeNull()
    expect(ui.getByText(/child-1/u)).toBeTruthy()
    expect(ui.container.querySelector('[data-block="quote"]')?.textContent).toContain('first quote')
    expect(ui.container.querySelector('[data-event="tool/call"]')).not.toBeNull()
    expect(ui.container.querySelector('textarea, input[type="text"], [data-send]')).toBeNull()
    stub.dispose()
  })

  it('renders the packaged document with quote location status', async () => {
    const { stub, ui } = mountPanel()
    await openFixturePackage(stub)

    fireEvent.click(ui.container.querySelector<HTMLElement>(`[data-node="${NOTES_ROOT}"]`)!)

    const pane = ui.container.querySelector('[data-reading="document"]')
    expect(pane).not.toBeNull()
    expect(pane?.textContent).toContain('The first quote lives here.')
    // The quote the tree records is located in the packaged text itself.
    expect(pane?.querySelector('[data-location="located"]')?.textContent).toContain('first quote')
    stub.dispose()
  })

  it('does not open a tombstone node', async () => {
    const { stub, ui } = mountPanel()
    await openFixturePackage(stub)

    const tombstone = ui.container.querySelector<HTMLButtonElement>('[data-tombstone]')
    expect(tombstone).not.toBeNull()
    expect(tombstone?.disabled).toBe(true)

    fireEvent.click(tombstone!)

    // Nothing opened: the tree is still what the panel shows.
    expect(ui.container.querySelector('[data-reading]')).toBeNull()
    expect(ui.container.querySelector('.bq-share-sidebar')).not.toBeNull()
    stub.dispose()
  })

  it('shows the read only banner and no resume affordance', async () => {
    const { stub, ui } = mountPanel()
    await openFixturePackage(stub)

    expect(ui.getByRole('note').textContent).toBe(zh['share.banner'])
    // No affordance continues a session: no resume, no analysis, no composer, no send.
    const labels = [...ui.container.querySelectorAll('[aria-label]')].map(node => node.getAttribute('aria-label') ?? '')
    expect(labels.some(label => /续跑|resume|continue|分析|analysis/u.test(label))).toBe(false)
    expect(ui.container.querySelector('[aria-label="开启分析"]')).toBeNull()
    stub.dispose()
  })

  it('shows a visible failure when the package is invalid', async () => {
    const { stub, ui } = mountPanel()

    await act(async () => {
      await stub.face().openPackage(new Uint8Array([1, 2, 3, 4]).buffer as ArrayBuffer)
    })

    const alert = ui.getByRole('alert')
    expect(alert.textContent).toBe(translate('share.failure.load', { code: 'not-a-package', message: alert.textContent?.split('：')[1] ?? '' }))
    expect(alert.textContent).toContain('not-a-package')
    // No empty forest is published for a file that is not a package.
    expect(ui.container.querySelector('.bq-share-sidebar')).toBeNull()
    stub.dispose()
  })

  it('labels the panel from the locale dictionary', async () => {
    const { stub, ui } = mountPanel()

    expect(ui.getByRole('heading').textContent).toBe(zh['share.title'])
    expect(ui.getByLabelText(zh['share.action.open'])).toBeTruthy()
    expect(ui.getByLabelText(zh['share.action.close'])).toBeTruthy()
    // The registration registered the namespace it renders from.
    expect(stub.locales.map(locale => locale.name)).toEqual(['betterQuotes.share'])
    stub.dispose()
  })

  it('selects the packaged tree whose row was clicked', async () => {
    const { stub, instance, ui } = mountPanel()
    await openFixturePackage(stub)

    const rows = [...ui.container.querySelectorAll<HTMLElement>('.bq-share-tree')]
    fireEvent.click(rows[1]!)

    await waitFor(() => { expect(String(instance.getSnapshot().selected)).toBe(OTHER_ROOT) })
    expect(ui.container.querySelector(`[data-tree="${OTHER_ROOT}"]`)).not.toBeNull()
    stub.dispose()
  })
})

/** The catalog shape the panel's composed props declare; the viewer never reads it. */
export type UnusedCatalog = SessionListState
