/** Fragment anchors: capture over the rendered projection, document identity, and re-anchoring after an edit. */
import { describe, expect, it } from 'vitest'
import {
  captureDocumentAnchor,
  captureSessionAnchor,
  contentHash,
  contentHashDrifted,
  documentRootId,
  normalizeDocumentPath,
  reanchorDocument,
  reanchorDocumentOnEdit,
  reanchorSession,
  resolveDocumentSource,
} from '../../src/lineage/anchor.ts'
import type { SessionAnchorMessage } from '../../src/lineage/anchor.ts'

const RENDERED = 'Notes\n\nSome bold fact here.\n'
const START = RENDERED.indexOf('bold fact')

const MESSAGE: SessionAnchorMessage = { messageId: 'message-1', seq: 4, text: 'The bold fact matters.' }
const MESSAGE_START = MESSAGE.text.indexOf('bold fact')

describe('fragment anchoring', () => {
  it('captures document anchor over rendered projection text', () => {
    const start = RENDERED.indexOf('bold fact')
    const anchor = captureDocumentAnchor(RENDERED, start, start + 'bold fact'.length)
    expect(anchor).toEqual({
      exact: 'bold fact',
      prefix: 'Notes\n\nSome ',
      suffix: ' here.\n',
      offsetHint: start,
    })
    expect(RENDERED.slice(anchor.offsetHint, anchor.offsetHint + anchor.exact.length)).toBe('bold fact')
  })

  it('captures anchor text from rendered projection not markdown source', async () => {
    const source = '# Notes\n\nSome **bold** fact here.\n'
    const rendered = 'Notes\n\nSome bold fact here.\n'
    const start = rendered.indexOf('bold')
    const anchor = captureDocumentAnchor(rendered, start, start + 'bold'.length)
    expect(anchor.exact).toBe('bold')
    expect(anchor.exact).not.toContain('*')
    expect(rendered.slice(anchor.offsetHint, anchor.offsetHint + 4)).toBe('bold')
    // The two bases are distinct: the source hash is not the projection hash.
    expect(await contentHash(source)).not.toBe(await contentHash(rendered))
  })

  it('hashes the same source deterministically and different source differently', async () => {
    const first = await contentHash('# Notes\n')
    const second = await contentHash('# Notes\n')
    const edited = await contentHash('# Notes!\n')
    expect(first).toBe(second)
    expect(edited).not.toBe(first)
    expect(first).toMatch(/^[0-9a-f]{64}$/u)
  })

  it('treats renamed path as a new root document id', async () => {
    expect(documentRootId('/docs/notes.md')).not.toBe(documentRootId('/docs/notes-copy.md'))
    expect(normalizeDocumentPath('/docs//notes.md')).toBe('/docs/notes.md')
    expect(documentRootId('/docs/./notes.md')).toBe(documentRootId('/docs/notes.md'))
    const source = await resolveDocumentSource('/docs/notes.md', '# Notes\n')
    expect(source.documentPath).toBe('/docs/notes.md')
    expect(source.contentHash).toMatch(/^[0-9a-f]{64}$/u)
  })

  it('keeps a Windows drive or UNC share reopenable instead of collapsing it into a POSIX root', () => {
    expect(normalizeDocumentPath('C:\\docs\\notes.md')).toBe('C:/docs/notes.md')
    expect(normalizeDocumentPath('c:\\docs\\.\\notes.md')).toBe('C:/docs/notes.md')
    expect(normalizeDocumentPath('\\\\server\\share\\notes.md')).toBe('//server/share/notes.md')
    expect(documentRootId('C:\\docs\\notes.md')).toBe(documentRootId('C:/docs/notes.md'))
  })

  it('reanchors document by exact then prefix suffix in rendered text', () => {
    const anchor = captureDocumentAnchor(RENDERED, START, START + 'bold fact'.length)
    const edited = 'Contents\n\nSome bold fact here.\n'
    const located = reanchorDocument(anchor, edited)
    expect(located).toEqual({ kind: 'located', offsetHint: edited.indexOf('bold fact'), reanchored: true })
  })

  it('reanchors by prefix suffix when exact misses', () => {
    const anchor = { exact: 'brown fox', prefix: 'quick ', suffix: ' jumps', offsetHint: 6 }
    const located = reanchorDocument(anchor, 'A quick red cat jumps.')
    expect(located).toEqual({ kind: 'located', offsetHint: 8, reanchored: true })
  })

  it('marks document anchor stale on ambiguous multiple matches', () => {
    const anchor = captureDocumentAnchor('alpha and omega.', 0, 5)
    const located = reanchorDocument(anchor, 'alpha and omega. alpha and omega.')
    expect(located).toEqual({ kind: 'stale', reason: 'ambiguous' })
  })

  it('marks document anchor stale when both matches miss', () => {
    const anchor = captureDocumentAnchor(RENDERED, START, START + 'bold fact'.length)
    const located = reanchorDocument(anchor, 'Everything here was replaced wholesale.\n')
    expect(located).toEqual({ kind: 'stale', reason: 'no-match' })
  })

  it('keeps document anchor located when source hash drifts but rendered text matches', async () => {
    const anchor = captureDocumentAnchor(RENDERED, START, START + 'bold fact'.length)
    const capturedSourceHash = await contentHash('Notes\n\nSome bold fact here.\n')
    const editedSource = 'Notes\n\nA lead-in.\n\nSome bold fact here.\n'
    const editedRendered = 'Notes\n\nA lead-in.\n\nSome bold fact here.\n'
    expect(contentHashDrifted(capturedSourceHash, await contentHash(editedSource))).toBe(true)
    const located = reanchorDocumentOnEdit({
      anchor,
      capturedSourceHash,
      currentSourceHash: await contentHash(editedSource),
      renderedText: editedRendered,
    })
    expect(located).toEqual({ kind: 'located', offsetHint: editedRendered.indexOf('bold fact'), reanchored: true })
  })

  it('does not mark stale on source hash drift alone', async () => {
    const anchor = captureDocumentAnchor(RENDERED, START, START + 'bold fact'.length)
    const capturedSourceHash = await contentHash('Notes\n\nSome **bold** fact here.\n')
    const currentSourceHash = await contentHash('Notes\n\nSome bold fact here.\n')
    expect(contentHashDrifted(capturedSourceHash, currentSourceHash)).toBe(true)
    // Only the rendered-text search decides staleness, and here the fragment is still there.
    const located = reanchorDocumentOnEdit({ anchor, capturedSourceHash, currentSourceHash, renderedText: RENDERED })
    expect(located.kind).toBe('located')
    expect(located).not.toEqual({ kind: 'stale', reason: 'no-match' })
  })

  it('keeps the captured offset when the source did not change', () => {
    const anchor = captureDocumentAnchor(RENDERED, START, START + 'bold fact'.length)
    const located = reanchorDocumentOnEdit({
      anchor,
      capturedSourceHash: 'same',
      currentSourceHash: 'same',
      renderedText: RENDERED,
    })
    expect(located).toEqual({ kind: 'located', offsetHint: anchor.offsetHint, reanchored: false })
  })

  it('rejects a fragment range outside the rendered text', () => {
    expect(() => captureDocumentAnchor(RENDERED, 5, 5)).toThrow(RangeError)
    expect(() => captureDocumentAnchor(RENDERED, 0, RENDERED.length + 1)).toThrow(RangeError)
  })

  it('captures session anchor with message id seq and offset hint', () => {
    const anchor = captureSessionAnchor(MESSAGE, MESSAGE_START, MESSAGE_START + 'bold fact'.length)
    expect(anchor).toEqual({
      messageId: 'message-1',
      seq: 4,
      exact: 'bold fact',
      offsetHint: MESSAGE_START,
    })
    expect(MESSAGE.text.slice(anchor.offsetHint, anchor.offsetHint + anchor.exact.length)).toBe('bold fact')
    expect(() => captureSessionAnchor(MESSAGE, 2, 2)).toThrow(RangeError)
    expect(() => captureSessionAnchor(MESSAGE, 0, MESSAGE.text.length + 1)).toThrow(RangeError)
  })

  it('marks session anchor stale when message id is absent', () => {
    const unlogged: SessionAnchorMessage = { messageId: '', seq: 0, text: MESSAGE.text }
    const anchor = captureSessionAnchor(unlogged, MESSAGE_START, MESSAGE_START + 'bold fact'.length)
    // An id-less message cannot be located later: the anchor says so instead of guessing a position.
    expect(reanchorSession(anchor, [unlogged])).toEqual({ kind: 'stale', reason: 'no-match' })
  })

  it('locates session by message id when seq drifts', () => {
    const anchor = captureSessionAnchor(MESSAGE, MESSAGE_START, MESSAGE_START + 'bold fact'.length)
    const drifted: SessionAnchorMessage = { ...MESSAGE, seq: 11 }
    expect(reanchorSession(anchor, [drifted])).toEqual({
      kind: 'located',
      offsetHint: MESSAGE_START,
      reanchored: false,
    })
  })

  it('marks session stale when message id is missing', () => {
    const anchor = captureSessionAnchor(MESSAGE, MESSAGE_START, MESSAGE_START + 'bold fact'.length)
    const other: SessionAnchorMessage = { messageId: 'message-2', seq: 4, text: MESSAGE.text }
    expect(reanchorSession(anchor, [other])).toEqual({ kind: 'stale', reason: 'no-match' })
  })

  it('reanchors a session fragment that moved inside its message', () => {
    const anchor = captureSessionAnchor(MESSAGE, MESSAGE_START, MESSAGE_START + 'bold fact'.length)
    const edited: SessionAnchorMessage = { ...MESSAGE, text: 'A lead-in. The bold fact matters.' }
    expect(reanchorSession(anchor, [edited])).toEqual({
      kind: 'located',
      offsetHint: edited.text.indexOf('bold fact'),
      reanchored: true,
    })
  })
})
