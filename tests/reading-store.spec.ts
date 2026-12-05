/** Reading view store: view facts only, and body text published at the commit point alone. */
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { describe, expect, it } from 'vitest'
import { RootDocumentId } from '../src/lineage/types.ts'
import { createReadingStore, type ReadingState } from '../src/client/reading/reading-store.ts'

const sessionId = SessionId('session-1')
const PATH = '/docs/guide.md'
const address = { sessionId, address: { kind: 'document', path: PATH } as const, rootDocumentId: RootDocumentId(PATH) }
const document = { text: '# Guide\n\nbody paragraph', version: 'version-1', contentHash: 'hash-1', format: 'markdown' as const }

describe('createReadingStore', () => {
  it('keeps the reading location for the same document and drops it for another', () => {
    const store = createReadingStore().create()
    store.actions.beginLoad(address)
    store.actions.setLocation({ page: 3 })
    store.actions.beginLoad(address)
    expect(store.getSnapshot().location).toEqual({ page: 3 })

    store.actions.beginLoad({
      sessionId,
      address: { kind: 'document', path: '/docs/other.md' },
      rootDocumentId: RootDocumentId('/docs/other.md'),
    })
    expect(store.getSnapshot().location).toBeUndefined()
  })

  it('commits a loaded document only at the commit point', () => {
    const store = createReadingStore().create()
    const published: ReadingState[] = []
    store.subscribe(() => published.push(store.getSnapshot()))

    store.actions.beginLoad(address)
    const loading = store.getSnapshot()
    expect(loading.address).toEqual(address)
    expect(loading.load).toEqual({ kind: 'loading' })
    expect(published.every(state => state.load.kind === 'loading')).toBe(true)

    store.actions.commitDocument(document)
    const ready = store.getSnapshot()
    expect(ready.load).toEqual({ kind: 'ready', ...document })
    expect(published.at(-1)?.load).toEqual({ kind: 'ready', ...document })

    store.actions.beginLoad({ ...address, address: { kind: 'document', path: '/docs/other.md' } })
    expect(store.getSnapshot().load).toEqual({ kind: 'loading' })
    expect(JSON.stringify(store.getSnapshot())).not.toContain('body paragraph')
  })

  it('beginLoad drops the previous document selection, question, and focus', () => {
    const store = createReadingStore().create()
    store.actions.beginLoad(address)
    store.actions.commitDocument(document)
    store.actions.setSelection({ text: 'body paragraph', start: 9, end: 23 })
    store.actions.setQuestion('why?')

    store.actions.beginLoad({ ...address, address: { kind: 'document', path: '/docs/other.md' } })

    const next = store.getSnapshot()
    expect(next.selection).toBeUndefined()
    expect(next.question).toBe('')
    expect(next.focusedFragment).toBeUndefined()
  })

  it('records a failure code without publishing partial document text', () => {
    const store = createReadingStore().create()
    const published: ReadingState[] = []
    store.subscribe(() => published.push(store.getSnapshot()))

    store.actions.beginLoad(address)
    store.actions.failLoad({ code: 'workspace-file/not-text', message: `${PATH} is not decodable text` })

    const failed = store.getSnapshot()
    expect(failed.address).toEqual(address)
    expect(failed.load).toEqual({
      kind: 'failed',
      failure: { code: 'workspace-file/not-text', message: `${PATH} is not decodable text` },
    })
    expect(JSON.stringify(published)).not.toContain('body paragraph')
  })

  it('holds view facts only, with no session or lineage bridge mirror', () => {
    const handle = createReadingStore()

    expect(Object.keys(handle.create().getSnapshot()).sort()).toEqual([
      'address',
      'focusedFragment',
      'load',
      'location',
      'question',
      'selection',
    ])
    expect(Object.keys(handle.spec.actions).sort()).toEqual([
      'beginLoad',
      'clearFragmentFocus',
      'clearSelection',
      'commitDocument',
      'failLoad',
      'focusFragment',
      'setLocation',
      'setQuestion',
      'setSelection',
      'settleInterruptedLoad',
    ])
  })

  it('settles an interrupted load and drops the address and drafts', () => {
    const store = createReadingStore().create()
    store.actions.beginLoad(address)
    store.actions.setSelection({ text: 'body paragraph', start: 9, end: 23 })
    store.actions.setQuestion('why?')

    store.actions.settleInterruptedLoad()

    const next = store.getSnapshot()
    expect(next.address).toBeUndefined()
    expect(next.load).toEqual({ kind: 'idle' })
    expect(next.selection).toBeUndefined()
    expect(next.question).toBe('')
  })

  it('writes the fragment quote and the question', () => {
    const store = createReadingStore().create()
    const selection = { text: 'first paragraph', start: 11, end: 26 }

    store.actions.setSelection(selection)
    expect(store.getSnapshot().selection).toEqual(selection)
    store.actions.setQuestion('why does this work?')
    expect(store.getSnapshot().question).toBe('why does this work?')

    store.actions.clearSelection()
    expect(store.getSnapshot().selection).toBeUndefined()
  })
})
