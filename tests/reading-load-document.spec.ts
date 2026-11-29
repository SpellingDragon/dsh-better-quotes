/** Document paging: pages joined to eof, one version, explicit caps, and failures reported verbatim. */
import type { WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { describe, expect, it } from 'vitest'
import {
  DOCUMENT_MAX_CHARS,
  DOCUMENT_MAX_PAGES,
  DocumentReadError,
  loadDocument,
  type DocumentPageRead,
} from '../src/client/reading/load-document.ts'

const sessionId = SessionId('session-1')
const PATH = '/docs/guide.md'
const target = { sessionId, path: PATH }
const DOCUMENT = ['# Guide', '', 'first paragraph', '', 'second paragraph', '', 'last line'].join('\n')

/** One page as the workspace-file Remote reports it. */
function pageOf(version: string, offset: number, text: string, lines: number, eof: boolean): WorkspaceFileText {
  return { absolutePath: PATH, version, offset, text, lines, eof }
}

interface ReadCall {
  readonly offset: number
  readonly keys: readonly string[]
}

/** Page reader over one text, cut into `pageSize`-line pages the way the Host's read does. */
function pageReader(text: string, pageSize: number, version = 'version-1'): { read: DocumentPageRead; calls: ReadCall[] } {
  const lines = text.split('\n')
  const calls: ReadCall[] = []
  const read: DocumentPageRead = async (_sessionId, _path, range) => {
    const offset = range.offset ?? 1
    calls.push({ offset, keys: Object.keys(range).sort() })
    const start = offset - 1
    const slice = lines.slice(start, start + pageSize)
    return {
      ok: true,
      value: pageOf(version, offset, slice.join('\n'), slice.length, start + slice.length >= lines.length),
    }
  }
  return { read, calls }
}

/** Reader whose pages alternate versions, as if the file were rewritten mid-read. */
function driftingReader(): DocumentPageRead {
  let page = 0
  return async (_sessionId, _path, range) => {
    const version = page % 2 === 0 ? 'version-1' : 'version-2'
    page += 1
    return pageReader(DOCUMENT, 2, version).read(sessionId, PATH, range)
  }
}

async function failureOf(operation: Promise<unknown>): Promise<DocumentReadError> {
  try {
    await operation
  } catch (cause) {
    if (cause instanceof DocumentReadError) return cause
    throw cause
  }
  throw new Error('expected the document read to fail')
}

describe('loadDocument', () => {
  it('joins pages until eof and keeps the first page version', async () => {
    const pageSize = 2
    const { read, calls } = pageReader(DOCUMENT, pageSize)
    const loaded = await loadDocument(read, target)

    expect(calls.length).toBeGreaterThan(1)
    expect(calls.map(call => call.offset)).toEqual(calls.map((_, index) => index * pageSize + 1))
    expect(calls.flatMap(call => call.keys)).not.toContain('limit')
    expect(loaded.text).toBe(DOCUMENT)
    expect(loaded.version).toBe('version-1')
    expect((await loadDocument(pageReader(DOCUMENT, 200).read, target)).text).toBe(DOCUMENT)
  })

  it('rejects a version drifted page instead of joining cross version text', async () => {
    const failure = await failureOf(loadDocument(driftingReader(), target))

    expect(failure.code).toBe('version-drift')
    expect(failure.message).toContain('page 2')
    expect(failure).not.toHaveProperty('text')
  })

  it('reads an absolute path outside the workspace without resolving it against the workspace root', async () => {
    const outside = '/Users/reader/notes.md'
    const paths: string[] = []
    const paged = pageReader(DOCUMENT, 2)
    const read: DocumentPageRead = async (session, path, range) => {
      paths.push(path)
      return paged.read(session, path, range)
    }

    const loaded = await loadDocument(read, { sessionId, path: outside })

    expect(paths.length).toBeGreaterThan(1)
    expect(paths.every(path => path === outside)).toBe(true)
    expect(loaded.text).toBe(DOCUMENT)
  })

  it('passes the remote failure through for an absolute path that is not text', async () => {
    const outside = '/Users/reader/image.png'
    const read: DocumentPageRead = async (_sessionId, path) => ({
      ok: false,
      error: { code: 'workspace-file/not-text', message: `${path} carries NUL bytes` },
    })

    const failure = await failureOf(loadDocument(read, { sessionId, path: outside }))
    expect(failure.code).toBe('read-failed')
    expect(failure.remote).toEqual({ code: 'workspace-file/not-text', message: `${outside} carries NUL bytes` })
    expect(failure.message).toContain(`${outside} carries NUL bytes`)
  })

  it('aborts between pages and publishes nothing', async () => {
    const controller = new AbortController()
    const first = pageReader(DOCUMENT, 2)
    let reads = 0
    const read: DocumentPageRead = async (session, path, range) => {
      reads += 1
      if (reads === 2) controller.abort()
      return first.read(session, path, range)
    }

    expect((await failureOf(loadDocument(read, target, controller.signal))).code).toBe('aborted')
    expect(reads).toBe(2)

    const preAborted = new AbortController()
    preAborted.abort()
    expect((await failureOf(loadDocument(first.read, target, preAborted.signal))).code).toBe('aborted')
  })

  it('passes a remote failure code through without returning an empty document', async () => {
    const read: DocumentPageRead = async () => ({
      ok: false,
      error: { code: 'workspace-file/not-text', message: `${PATH} carries NUL bytes` },
    })

    const failure = await failureOf(loadDocument(read, target))
    expect(failure.code).toBe('read-failed')
    expect(failure.remote).toEqual({ code: 'workspace-file/not-text', message: `${PATH} carries NUL bytes` })
    expect(failure.message).toContain(`${PATH} carries NUL bytes`)
  })

  it('reports too large instead of truncating a document past its caps', async () => {
    const endless: DocumentPageRead = async (_sessionId, _path, range) => ({
      ok: true,
      value: pageOf('version-1', range.offset ?? 1, 'x', 1, false),
    })
    const pages = await failureOf(loadDocument(endless, target))
    expect(pages.code).toBe('too-large')
    expect(pages.message).toContain(String(DOCUMENT_MAX_PAGES))

    const oversized: DocumentPageRead = async () => ({
      ok: true,
      value: pageOf('version-1', 1, 'x'.repeat(DOCUMENT_MAX_CHARS + 1), 1, true),
    })
    expect((await failureOf(loadDocument(oversized, target))).code).toBe('too-large')
  })

  it('reports a stalled page instead of looping on a page that advances nothing', async () => {
    const stalled: DocumentPageRead = async (_sessionId, _path, range) => ({
      ok: true,
      value: pageOf('version-1', range.offset ?? 1, '', 0, false),
    })
    const failure = await failureOf(loadDocument(stalled, target))
    expect(failure.code).toBe('read-failed')
    expect(failure.message).toContain('empty page')
  })

  it('accepts an empty document as its own body', async () => {
    const empty: DocumentPageRead = async () => ({ ok: true, value: pageOf('version-1', 1, '', 0, true) })
    expect(await loadDocument(empty, target)).toEqual({ text: '', version: 'version-1', absolutePath: PATH })
  })
})
