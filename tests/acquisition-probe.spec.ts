// @vitest-environment jsdom
/**
 * Acquisition probe (leaf 2.24): the three surfaces D16.4's document acquisition was planned on, checked
 * one-hand against dsh at `dsh-v0.2.1-rc.3` instead of assumed.
 *
 * What the surfaces are, read from the installed declarations:
 * - `ctx.remote.fileReferences.list(sessionId, query, signal)` answers path-only candidates
 *   (`api-session-controller/typert.remote-client.d.ts` → `FileReferenceCandidate { path, kind }`), served
 *   on the Host by `fileReferences/list` over the composed provider. The dsh web profile mounts that
 *   provider (`packages/bundle/web-app/cordis.patch.yml` `file-reference-local`), so the namespace is a
 *   live surface and not an empty one.
 * - `shell.overlay` is `{ kind: 'list', scope: 'root' }` (`ui-layout/client` SlotMap): a frame-wide
 *   floating list a plugin joins with a fresh id.
 * - `conversation.chat.turnTail` is `{ kind: 'list', scope: 'session' }` whose owner is
 *   `{ turn, seq, openFile }` (`ui-chat/client/contract/slots.ts`); the shipped tail renders exactly those
 *   owner props and nothing else, so a Turn's attachments are read through the Chat standard kit instead.
 * - `FileAttachmentRef` is `{ attachmentId, name, bytes }` — content addressed, with no path member.
 *
 * Two findings decide the leaves that follow this probe, and both are recorded in
 * `changes/02-interaction/tasks.md`: the native file dialog (`betterQuotes.openAnyFile`, D17) already opens
 * any host file, which supersedes the workspace-only quick-open picker (2.25); and a Turn's file
 * attachments are reachable through `useChat` → `nodes.turnDataSource(turn, 'user')`, not through the turn
 * tail's owner props (2.27).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/remote'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { SessionId as sessionIdOf } from '@deepseek-ai/dsh-session/types'
import type { SlotMap } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { registerInteraction } from '../src/client/interaction.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { READING_PANEL_ID, type ReadingViewInjected } from '../src/client/reading/ReadingView.tsx'
import { createStubRuntime, page, pendingReadingRequest, type StubRuntime } from './interaction-fixture.client.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react')
  return {
    MarkdownText: ({ text }: { text: string }) => createElement('div', { 'data-markdown': '' }, text),
    IconContextInjectionOutlineRegular: () => null,
  }
})

/**
 * The two slot declarations the acquisition entries were planned on, pinned to their rc.3 values: a
 * changed `kind` or `scope` stops compiling here rather than at a runtime that already shipped.
 */
const TURN_TAIL_SLOT: Pick<SlotMap['conversation.chat.turnTail'], 'kind' | 'scope'> =
  { kind: 'list', scope: 'session' }
const OVERLAY_SLOT: Pick<SlotMap['shell.overlay'], 'kind' | 'scope'> = { kind: 'list', scope: 'root' }

/** One candidate list the Remote answers with: paths and kinds, never content. */
type FileReferenceList = Context['remote']['fileReferences']['list']

/** The candidate records `fileReferences/list` answers with, as rc.3 declares them. */
type FileReferenceCandidates = Extract<Awaited<ReturnType<FileReferenceList>>, { ok: true }>['value']

const CANDIDATES: FileReferenceCandidates = [
  { path: '/Users/reader/notes.md', kind: 'file' },
  { path: '/Users/reader/Papers/', kind: 'directory' },
]

const runtimes: StubRuntime[] = []

afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose()
  Object.assign(globalThis, { __DSH_HOST_PATHS__: undefined })
  vi.restoreAllMocks()
})

/**
 * Start the registration and install the file-reference Remote on the context's remote face.
 * @returns the started registration and the recorded calls its remote answered.
 */
function start(): { runtime: StubRuntime; calls: { sessionId: string; query: string; signal: boolean }[] } {
  const runtime = createStubRuntime({ pages: [page('notes body')] })
  const calls: { sessionId: string; query: string; signal: boolean }[] = []
  const remote = (runtime.ctx as unknown as { remote: Record<string, unknown> }).remote
  remote['fileReferences'] = {
    list: async (sessionId: SessionId, query: string, signal?: AbortSignal) => {
      calls.push({ sessionId: String(sessionId), query, signal: signal !== undefined })
      return { ok: true, value: CANDIDATES }
    },
  }
  registerInteraction(runtime.ctx)
  runtimes.push(runtime)
  return { runtime, calls }
}

describe('acquisition probe', () => {
  it('lists file reference candidates through the remote and opens the selected document', async () => {
    const { runtime, calls } = start()
    const ctx = runtime.ctx as unknown as Context
    const controller = new AbortController()

    expect(typeof ctx.remote.fileReferences.list).toBe('function')
    const result = await ctx.remote.fileReferences.list(sessionIdOf('session-1'), 'pap', controller.signal)

    // The Remote answers path-only candidates, in the shape the picker would have listed them.
    if (!result.ok) throw new Error(`the file-reference remote failed: ${result.error.message}`)
    expect(result.value.map(candidate => candidate.kind)).toEqual(['file', 'directory'])
    expect(calls).toEqual([{ sessionId: 'session-1', query: 'pap', signal: true }])

    // Selecting a file candidate reaches the document through the production acquisition path.
    const selected = result.value.find(candidate => candidate.kind === 'file')
    if (selected === undefined) throw new Error('the remote answered no file candidate')
    const face = runtime.face<ReadingViewInjected>('main')
    face.openDocument(selected.path)
    const document = await face.loadDocument(selected.path)

    expect(runtime.selections).toEqual([READING_PANEL_ID])
    expect(pendingReadingRequest(runtime)).toMatchObject({ path: '/Users/reader/notes.md' })
    expect(document.path).toBe('/Users/reader/notes.md')
    expect(runtime.pageReads.filter(read => read.path === '/Users/reader/notes.md'))
      .toEqual([{ path: '/Users/reader/notes.md', offset: 1 }])

    // The slot declarations the other two acquisition entries were planned on hold at rc.3.
    expect(TURN_TAIL_SLOT).toEqual({ kind: 'list', scope: 'session' })
    expect(OVERLAY_SLOT).toEqual({ kind: 'list', scope: 'root' })
    // The turn tail entry the probe's second finding turned on is contributed by the registration.
    expect(runtime.registration('conversation.chat.turnTail', 'better-quotes-attachment-entry')).toBeDefined()
  })

  it('reports the quick open command blocked when the desktop remote inject is unavailable', () => {
    // A context whose remote face carries no file references: the surface a workspace picker searches
    // through is not injected, which is the state the desktop remote-inject defect leaves behind.
    const runtime = createStubRuntime({})
    const ctx = runtime.ctx as unknown as Context
    expect(ctx.remote.fileReferences).toBeUndefined()

    // Loading the plugin survives it: no contribution needs that Remote at registration time.
    expect(() => { registerInteraction(runtime.ctx) }).not.toThrow()
    runtimes.push(runtime)

    // The acquisition command that needs a desktop dependency reports the blockage with owned copy
    // instead of crashing, and asks for no dialog: nothing is opened and no path is invented.
    const command = runtime.commands.find(candidate => candidate.id === 'betterQuotes.openAnyFile')
    const resolved = command?.resolve()
    expect(resolved?.status).toBe('blocked')
    expect(resolved?.reason).toBe(interactionZh['reading.commandOpenAnyBlocked'])
    expect(document.querySelector('[data-bq-document-input]')).toBeNull()
    expect(runtime.selections).toEqual([])
    expect(pendingReadingRequest(runtime)).toBeUndefined()
  })
})
