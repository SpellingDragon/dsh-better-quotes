/**
 * The read-only transcript projection: message events, quote cards, the packaged media pool, and the
 * events that are not messages.
 *
 * Logs here are serialized by the real session-log helper, so the projection reads exactly the canonical
 * JSONL a package carries rather than a shape invented by the test.
 */
import { describe, expect, it } from 'vitest'
import { projectTranscript, TranscriptError } from '../../src/client/share/transcript.ts'
import { formatLineageMetadata } from '../../src/lineage/metadata.ts'
import {
  documentMetadata,
  fixtureLog,
  IMAGE_ID,
  NOTES_PATH,
  transcriptText,
  userMessage,
} from './fixtures.ts'

/** One assistant message event, as the log carries it after a completed turn. */
function assistantMessage(text: string): Record<string, unknown> {
  return {
    type: 'assistant/message',
    seq: 2,
    time: 1_767_225_602_000,
    data: {
      message: {
        id: 'answer-1',
        role: 'assistant',
        content: [{ type: 'text', text }],
      },
    },
  }
}

/** One tool call event, which is not a message. */
function toolCall(): Record<string, unknown> {
  return {
    type: 'tool/call',
    seq: 3,
    time: 1_767_225_603_000,
    data: { id: 'call-1', name: 'read_file', arguments: { path: '/docs/notes.md' } },
  }
}

describe('share transcript', () => {
  it('projects message events into a read only transcript view model', () => {
    const text = transcriptText(fixtureLog('child-1', {
      events: [userMessage(documentMetadata(NOTES_PATH, 'first quote')), assistantMessage('The answer.')],
    }))

    const view = projectTranscript(text)

    // Provenance is read from the header and never applied to this machine's session identity.
    expect(view.provenance.sessionId).toBe('child-1')
    expect(view.provenance.cwd).toBe('/source/machine/workspace')
    expect(view.messages.map(message => message.role)).toEqual(['user', 'assistant'])
    expect(view.messages[1]?.blocks).toEqual([{ kind: 'text', text: 'The answer.' }])
    // The raw log stays available for the raw view, unmodified.
    expect(view.raw).toBe(text)
  })

  it('renders the quote fork envelope as a quote card', () => {
    const metadata = documentMetadata(NOTES_PATH, 'first quote')
    const text = transcriptText(fixtureLog('child-1', { events: [userMessage(metadata)] }))

    const [message] = projectTranscript(text).messages
    const quote = message?.blocks[0]

    expect(quote?.kind).toBe('quote')
    if (quote?.kind !== 'quote') throw new Error('the first block is not a quote card')
    expect(quote.quote).toBe('first quote')
    expect(quote.metadata?.source).toEqual(metadata.source)
    // The card replaces the envelope: no raw tag text reaches the rendered blocks.
    for (const block of message?.blocks ?? []) {
      if (block.kind === 'text') expect(block.text).not.toContain('<quote_fork_source')
    }
  })

  it('resolves image blocks against the packaged media pool', () => {
    const image = {
      type: 'user/message',
      seq: 1,
      time: 1_767_225_601_000,
      data: {
        id: 'message-image',
        role: 'user',
        content: [{
          type: 'image',
          attachment: { attachmentId: IMAGE_ID, mediaType: 'image/png', bytes: 3, width: 1, height: 1 },
        }],
        source: { kind: 'user' },
      },
    }
    const text = transcriptText(fixtureLog('child-1', { events: [image] }))

    const [message] = projectTranscript(text).messages

    // The block names a package entry, so the viewer renders packaged bytes instead of a remote request.
    expect(message?.blocks).toEqual([{ kind: 'image', path: `media/${IMAGE_ID}.png` }])
  })

  it('groups non message events without silently dropping them', () => {
    const text = `${transcriptText(fixtureLog('child-1', {
      events: [userMessage(documentMetadata(NOTES_PATH, 'q')), toolCall()],
    }))}{"type":"session\/end","seq":4}\nnot json at all\n`

    const view = projectTranscript(text)

    // Every non-message line is present, in log order, with its own JSON; the unreadable line is not lost.
    expect(view.events.map(event => event.type)).toEqual(['tool/call', 'session/end', 'unparsed'])
    expect(view.events[0]?.json).toContain('read_file')
    expect(view.events[2]?.json).toBe('not json at all')
    expect(view.messages).toHaveLength(1)
  })

  it('rejects a transcript whose first line is not a session header', () => {
    const text = transcriptText(fixtureLog('child-1', { events: [assistantMessage('orphan')] }))
    const withoutHeader = text.slice(text.indexOf('\n') + 1)

    expect(() => projectTranscript(withoutHeader)).toThrow(TranscriptError)
    expect(() => projectTranscript(withoutHeader)).toThrow(expect.objectContaining({ code: 'not-header' }))
  })
})
