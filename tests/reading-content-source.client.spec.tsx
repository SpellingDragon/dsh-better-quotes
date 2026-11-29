// @vitest-environment jsdom
/**
 * The reading view through a content source: one panel, one acquisition seam, one format branch.
 *
 * These cases drive the production registration and the panel it seats, so what is pinned is the shipped
 * path — the reading view asks a content source, the source pages the workspace-file Remote, and the body
 * renders from the format the source reported. The one local read has no second path of its own any more.
 */
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { cleanup, render, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ContentSource } from '../src/client/content-source/content-source.ts'
import { RootDocumentId } from '../src/lineage/types.ts'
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

const runtimes: StubRuntime[] = []

afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  cleanup()
})

/**
 * Register the domain and render the panel it seated.
 * @param contentSources - sources registered beside the local file source.
 * @returns the rendered panel and a way to ask it for an address.
 */
function start(contentSources: readonly ContentSource[] = []) {
  const runtime = createStubRuntime({
    byPath: {
      '/docs/guide.md': [page('# Guide\n\nfirst paragraph')],
      '/notes.txt': [page('plain body')],
    },
  })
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
  return { runtime, ...ui, open }
}

describe('reading view content source', () => {
  it('renders a local document through the registered content source', async () => {
    const { runtime, container, open } = start()

    open('/docs/guide.md')

    // The body came from the source's load, which paged the workspace-file Remote: one path, no bypass.
    await waitFor(() => { expect(container.querySelector('[data-markdown]')?.textContent).toContain('first paragraph') })
    // The lineage bridge pages the same reader; only the document's own path answers this case.
    expect(runtime.pageReads.filter(read => read.path === '/docs/guide.md'))
      .toEqual([{ path: '/docs/guide.md', offset: 1 }])
    expect(container.querySelector<HTMLElement>('.bq-reading-title')?.title).toBe('/docs/guide.md')
  })

  it('renders markdown and text through the content source format branch', async () => {
    const { container, open } = start()

    open('/docs/guide.md')
    await waitFor(() => { expect(container.querySelector('[data-markdown]')).not.toBeNull() })

    open('/notes.txt')
    await waitFor(() => { expect(container.querySelector('.bq-reading-text')?.textContent).toBe('plain body') })
    // The markdown renderer is gone with the address: the branch follows the format, not the history.
    expect(container.querySelector('[data-markdown]')).toBeNull()
  })

  it('fails loud on an unknown content format instead of rendering empty', async () => {
    // A source answering web addresses with a format the reading view has no renderer for.
    const unknown: ContentSource = {
      kind: 'web',
      snapshotPolicy: 'none',
      identity: () => RootDocumentId('https://example.com/a'),
      load: async () => ({ text: 'article body', version: '', format: 'json' as never, contentHash: 'h'.repeat(64) }),
    }
    const { container, open } = start([unknown])

    open('https://example.com/a')

    await waitFor(() => {
      expect(container.querySelector('[role="alert"]')?.textContent).toBe(interactionZh['reading.unsupportedFormat'])
    })
    // Nothing was rendered as if it were the article, and no empty document passed as a success.
    expect(container.querySelector('.bq-reading-text')).toBeNull()
    expect(container.textContent).not.toContain('article body')
  })
})
