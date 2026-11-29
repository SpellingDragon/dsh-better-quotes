/**
 * Read-only projection of one packaged transcript: canonical JSONL in, a view model out.
 *
 * The projection renders what the log already holds and never re-derives it: message events become
 * messages with content blocks, a quote-fork's envelope becomes a quote card through the same parser the
 * reading view uses, and every other event becomes a collapsed row that still carries its own JSON. No
 * event is dropped — a log line that cannot be parsed becomes a row of its own — so a recipient sees the
 * transcript the source machine logged rather than the subset this module understood.
 * @module src/client/share/transcript
 */
import { parseLineageMetadata } from '../../lineage/metadata.ts'
import type { LineageMetadata } from '../../lineage/types.ts'

/** Roles the packaged transcript renders as messages. */
export type TranscriptRole = 'user' | 'assistant' | 'system' | 'developer'

/** One text block of a message. */
export interface TranscriptTextBlock {
  readonly kind: 'text'
  readonly text: string
}

/** The quote a quote-fork child was created from, parsed from its envelope. */
export interface TranscriptQuoteBlock {
  readonly kind: 'quote'
  /** The quoted fragment as the source machine logged it. */
  readonly quote: string
  /** The parsed lineage metadata, present when the envelope was readable. */
  readonly metadata: LineageMetadata | undefined
}

/** One image the package's media pool carries. */
export interface TranscriptImageBlock {
  readonly kind: 'image'
  /** Package path of the image, or the pool path the log names when the media type is unknown. */
  readonly path: string
}

/** One file the package's file pool carries. */
export interface TranscriptFileBlock {
  readonly kind: 'file'
  /** Package path of the file. */
  readonly path: string
  /** The stored name the log recorded. */
  readonly name: string
}

/** One content block of a projected message. */
export type TranscriptBlock = TranscriptTextBlock | TranscriptQuoteBlock | TranscriptImageBlock | TranscriptFileBlock

/** One message of the packaged transcript. */
export interface TranscriptMessage {
  readonly role: TranscriptRole
  /** Log position the message was read at. */
  readonly seq: number
  readonly blocks: readonly TranscriptBlock[]
}

/** One non-message event, kept whole for the raw view. */
export interface TranscriptEvent {
  /** The event's own type, or `unparsed` for a line this projection could not read. */
  readonly type: string
  /** The event's JSON as the log carried it. */
  readonly json: string
}

/** What the packaged log states about the session it came from. Read-only provenance, never an identity. */
export interface TranscriptProvenance {
  readonly sessionId: string
  /** Working directory the source machine recorded. Shown as provenance, never applied. */
  readonly cwd?: string | undefined
  /** Agent preset the source machine recorded. */
  readonly agentPreset?: string | undefined
  readonly createdAt?: string | undefined
}

/** One projected transcript. */
export interface TranscriptView {
  readonly provenance: TranscriptProvenance
  readonly messages: readonly TranscriptMessage[]
  /** Every event that is not a message, in log order. */
  readonly events: readonly TranscriptEvent[]
  /** The log text itself, for the raw view. */
  readonly raw: string
}

/** Why a packaged log could not be projected. */
export type TranscriptFailureCode = 'not-header' | 'empty'

/** Rejection of a log that is not a canonical transcript. */
export class TranscriptError extends Error {
  readonly code: TranscriptFailureCode

  /**
   * @param code - which clause failed.
   * @param message - what the log's first line carried instead.
   */
  constructor(code: TranscriptFailureCode, message: string) {
    super(message)
    this.name = 'TranscriptError'
    this.code = code
  }
}

/** Image media types the export's media pool names by extension. */
const MEDIA_EXTENSIONS: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

/**
 * Project one packaged canonical JSONL transcript.
 * @param text - the session log as the package carries it.
 * @returns the transcript view model, with the raw log for the raw view.
 * @throws {TranscriptError} when the first line is not a session header.
 */
export function projectTranscript(text: string): TranscriptView {
  const lines = text.split('\n')
  const headerLine = lines[0] ?? ''
  if (headerLine === '') throw new TranscriptError('empty', 'the packaged transcript is empty')
  const header = parseJson(headerLine)
  if (header === undefined || header['type'] !== 'session') {
    throw new TranscriptError('not-header', 'the packaged transcript does not start with a session header')
  }
  const messages: TranscriptMessage[] = []
  const events: TranscriptEvent[] = []
  for (const line of lines.slice(1)) {
    if (line === '') continue
    const event = parseJson(line)
    if (event === undefined) {
      // A line the projection cannot read is still shown: the recipient sees the log, not our subset.
      events.push({ type: 'unparsed', json: line })
      continue
    }
    const type = typeof event['type'] === 'string' ? event['type'] : 'unknown'
    const role = roleOf(type)
    if (role === undefined) {
      events.push({ type, json: line })
      continue
    }
    messages.push({ role, seq: seqOf(event), blocks: blocksOf(event, role) })
  }
  return {
    provenance: {
      sessionId: typeof header['id'] === 'string' ? header['id'] : '',
      ...(typeof header['cwd'] === 'string' ? { cwd: header['cwd'] } : {}),
      ...(typeof header['agentPreset'] === 'string' ? { agentPreset: header['agentPreset'] } : {}),
      ...(typeof header['createdAt'] === 'string' ? { createdAt: header['createdAt'] } : {}),
    },
    messages,
    events,
    raw: text,
  }
}

/** The role one event type renders as, or undefined for a non-message event. */
function roleOf(type: string): TranscriptRole | undefined {
  const [role] = type.split('/')
  if (role === 'user' || role === 'assistant' || role === 'system' || role === 'developer') {
    return type === `${role}/message` ? role : undefined
  }
  return undefined
}

/** The log position of one event. */
function seqOf(event: Record<string, unknown>): number {
  const seq = event['seq']
  return typeof seq === 'number' ? seq : 0
}

/**
 * Project one message event's content blocks.
 *
 * Content sits directly on a user message and under `message` for the other roles, which is the shape the
 * session log carries; neither form is rewritten.
 */
function blocksOf(event: Record<string, unknown>, role: TranscriptRole): TranscriptBlock[] {
  const data = isRecord(event['data']) ? event['data'] : {}
  const carrier = role === 'user' ? data['content'] : (isRecord(data['message']) ? data['message']['content'] : undefined)
  if (!Array.isArray(carrier)) return []
  const blocks: TranscriptBlock[] = []
  for (const value of carrier) {
    if (!isRecord(value)) continue
    const block = blockOf(value)
    if (block === undefined) continue
    for (const part of block) blocks.push(part)
  }
  return blocks
}

/** One content block, in the order its message carried it. */
function blockOf(value: Record<string, unknown>): TranscriptBlock[] | undefined {
  if (value['type'] === 'text' && typeof value['text'] === 'string') return textBlocks(value['text'])
  if (value['type'] === 'image' && isRecord(value['attachment'])) return imageBlock(value['attachment'])
  if (value['type'] === 'file' && isRecord(value['attachment'])) return [fileBlock(value['attachment'])]
  return undefined
}

/**
 * Split one text block into a quote card and the prose around it.
 * @param text - the message text.
 * @returns the quote block first when the envelope is present, then the remaining prose.
 */
function textBlocks(text: string): TranscriptBlock[] {
  const metadata = parseLineageMetadata(text)
  if (metadata === undefined) return [{ kind: 'text', text }]
  const prose = text.replace(/<quote_fork_source\b[^>]*>[\s\S]*?<\/quote_fork_source>/u, '').trim()
  return [
    { kind: 'quote', quote: metadata.quote, metadata },
    ...(prose === '' ? [] : [{ kind: 'text' as const, text: prose }]),
  ]
}

/** The packaged media path of one image block. */
function imageBlock(attachment: Record<string, unknown>): TranscriptImageBlock[] {
  const id = typeof attachment['attachmentId'] === 'string' ? attachment['attachmentId'] : ''
  if (id === '') return []
  const mediaType = typeof attachment['mediaType'] === 'string' ? attachment['mediaType'] : ''
  const extension = MEDIA_EXTENSIONS[mediaType]
  return [{ kind: 'image', path: extension === undefined ? `media/${id}` : `media/${id}.${extension}` }]
}

/** The packaged file path of one file block, as the export's content-addressed pool lays it out. */
function fileBlock(attachment: Record<string, unknown>): TranscriptFileBlock {
  const id = typeof attachment['attachmentId'] === 'string' ? attachment['attachmentId'] : ''
  const digest = id.replace(/^sha256:/u, '')
  const name = typeof attachment['name'] === 'string' ? attachment['name'] : 'file'
  return { kind: 'file', path: `files/${digest.slice(0, 2)}/${digest}/${name}`, name }
}

function parseJson(line: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(line)
    return isRecord(parsed) ? parsed : undefined
  } catch {
    // A malformed line is data the projection reports, not a failure of the whole transcript.
    return undefined
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
