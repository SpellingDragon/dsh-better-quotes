// @vitest-environment jsdom
/**
 * The URL leg of document acquisition: one address entry, one dispatch, and a loud refusal when no web
 * source exists.
 *
 * A URL is not a second reading view. It is an address the same panel opens, so these cases drive the
 * production registration and the panel it seats, and assert that the address reached a content source and
 * committed — and that with no web source registered the panel reports the origin as unavailable rather
 * than reading the URL as a path or showing an empty document.
 *
 * The fixture source stands in for the web adapter this change does not ship: it answers web addresses and
 * produces text, so the dispatch and commit are observable. The adapter's own HTML projection is a
 * separate piece of work, and nothing here claims it exists.
 */
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { cleanup, render, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ContentSource } from '../src/client/content-source/content-source.ts'
import { webSourceIdentity } from '../src/client/content-source/web-content-source.ts'
import { createBrowserBridgeContentSource } from '../src/client/web/browser-bridge-adapter.ts'
import { registerInteraction } from '../src/client/interaction.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { ReadingView, type ReadingViewInjected, type ReadingViewProps } from '../src/client/reading/ReadingView.tsx'
import { createStubRuntime, page, registeredReadingProps, type StubRuntime } from './interaction-fixture.client.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    Tag: ({ children }: { children?: unknown }) => createElement('span', null, children as never),
    Tooltip: ({ children }: { children?: unknown }) => children,
    IconContextInjectionOutlineRegular: () => null,
  }
})

const NO_SESSIONS: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }

const ARTICLE = 'https://Example.COM:443/article?x=1#section'

const runtimes: StubRuntime[] = []

afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  cleanup()
})

/**
 * Register the domain and render the panel it seated.
 * @param contentSources - sources registered beside the local file source.
 * @returns the rendered panel, the runtime, and a way to ask it for an address.
 */
function start(contentSources: readonly ContentSource[] = []) {
  const runtime = createStubRuntime({ byPath: { '/notes.txt': [page('local body')] } })
  registerInteraction(runtime.ctx, { contentSources })
  runtimes.push(runtime)
  const props = registeredReadingProps(runtime, NO_SESSIONS) as unknown as ReadingViewProps
  const ui = render(createElement(ReadingView, props))
  const face = runtime.face<ReadingViewInjected>('main')
  /**
   * Ask the panel for one address, the way an entry does: through the registration's own open verb,
   * which publishes the request into the observable the panel reads.
   * @param address - a local path or a URL.
   */
  const open = (address: string): void => { face.openDocument(address) }
  return { runtime, ...ui, open, face }
}

describe('url entry', () => {
  it('opens a pasted url through the registered content source dispatch', async () => {
    const loads: string[] = []
    const web: ContentSource = {
      kind: 'web',
      snapshotPolicy: 'persist',
      identity: address => webSourceIdentity(address),
      async load(address) {
        loads.push(address.kind === 'web' ? address.url : '')
        return { text: 'article body', version: '', format: 'text', contentHash: 'h'.repeat(64) }
      },
    }
    const { container, open, runtime } = start([web])

    open(ARTICLE)

    // The address reached the web source exactly as it was spelled, and its body is what the panel shows.
    await waitFor(() => { expect(container.querySelector('.bq-reading-text')?.textContent).toBe('article body') })
    expect(loads).toEqual([ARTICLE])
    expect(container.querySelector<HTMLElement>('.bq-reading-title')?.title).toBe(ARTICLE)
    // The local file read never ran: a URL is not a path and no read was invented for it.
    expect(runtime.pageReads.filter(read => read.path === ARTICLE)).toEqual([])
  })

  it('fails loud on a url when no web content source is registered', async () => {
    const { container, open, runtime } = start()

    open(ARTICLE)

    await waitFor(() => {
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(interactionZh['reading.sourceUnavailable'])
    })
    // No fallback read of the URL as a path, and no empty body standing in for the article.
    expect(runtime.pageReads.map(read => read.path)).not.toContain(ARTICLE)
    expect(container.querySelector('.bq-reading-text')).toBeNull()
    expect(container.querySelector('[data-markdown]')).toBeNull()
  })

  it('opens the local file path through the same entry and keeps the local read', async () => {
    const { container, open, runtime } = start()

    open('/notes.txt')

    await waitFor(() => { expect(container.querySelector('.bq-reading-text')?.textContent).toBe('local body') })
    expect(runtime.pageReads.map(read => read.path)).toContain('/notes.txt')
  })

  it('refuses an address carrying another scheme instead of reading it as a path', async () => {
    const { container, open, runtime } = start()

    open('javascript:alert(1)')

    await waitFor(() => {
      expect(container.querySelector('[role="alert"]')?.textContent)
        .toBe(interactionZh['reading.unsupportedAddress'].replace('{address}', 'javascript:alert(1)'))
    })
    expect(runtime.pageReads.map(read => read.path)).not.toContain('javascript:alert(1)')
  })

  it('reports a bridged page body it cannot render instead of showing an empty article', async () => {
    // The adapter this plugin can register: a bridge to the reader's own browser, standing in here with a
    // driver. Its answer is the page's HTML, which the reading view has no projection renderer for yet.
    const reads: string[] = []
    const bridged = createBrowserBridgeContentSource({
      read: async (url) => {
        reads.push(url)
        return { html: '<article><p>Alpha beta</p></article>' }
      },
    })
    const { container, open } = start([bridged])

    open('https://Example.COM:443/article#frag')

    // The address reached the bridge normalized, and what the reader is told is that the page body has no
    // projection yet — not that some file was of an unsupported kind, and not an empty document.
    await waitFor(() => {
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(interactionZh['reading.webBodyUnavailable'])
    })
    expect(reads).toEqual(['https://example.com/article'])
    expect(container.querySelector('.bq-reading-text')).toBeNull()
    expect(container.querySelector('[data-markdown]')).toBeNull()
    expect(container.textContent).not.toContain('Alpha beta')
  })
})
