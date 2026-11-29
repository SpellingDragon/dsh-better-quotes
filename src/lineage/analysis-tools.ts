/**
 * Read-only tools an analysis session uses to read the sessions its snapshot indexes.
 *
 * The index is the forest captured when the analysis session was created: the same trees the attached
 * snapshot documents, frozen for the session's lifetime. The tools resolve a session id against that
 * index before reading, so they can only reach sessions the attached snapshot names, and they never
 * write: no registry mutation, no lineage metadata change.
 *
 * Tool text is written from the model's perspective and names no UI or transport concept.
 * @module src/lineage/analysis-tools
 */
import { HarnessError, type ContentBlock } from '@deepseek-ai/dsh-llm'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import type { LineageMessageEvent } from './edge.ts'
import { LINEAGE_ANALYSIS_TOOLS } from './transport.ts'
import type { LineageTree } from './types.ts'

/** One session the snapshot indexes. */
export interface IndexedSession {
  readonly sessionId: string
  /** Title recorded in the lineage tree, when it has one. */
  readonly title?: string | undefined
}

/** The sessions one analysis session may read. */
export interface LineageAnalysisIndex {
  readonly sessions: readonly IndexedSession[]
}

/** Where a tool reads session logs: `ctx.sessionQuery`, live-preferred. */
export interface LineageSessionReader {
  readSession(sessionId: string): Promise<{ readonly events: readonly LineageMessageEvent[] }>
}

/** One message a read tool returns. */
interface SessionMessageRecord {
  readonly seq: number
  readonly role: string
  readonly text: string
}

/**
 * Capture the sessions a lineage forest indexes.
 * @param forest - the trees captured when the analysis session was created.
 * @returns every session node, ordered by session id.
 */
export function analysisIndexOf(forest: readonly LineageTree[]): LineageAnalysisIndex {
  const sessions: IndexedSession[] = []
  for (const tree of forest) {
    for (const node of tree.nodes) {
      if (node.kind !== 'session') continue
      sessions.push({
        sessionId: String(node.id),
        ...(node.title === undefined ? {} : { title: node.title }),
      })
    }
  }
  return { sessions: sessions.sort((left, right) => compare(left.sessionId, right.sessionId)) }
}

/**
 * Build the two read-only tools of an analysis session.
 * @param index - the sessions the snapshot indexes; fixed for the session's lifetime.
 * @param reader - session log reads.
 * @returns the definitions, in {@link LINEAGE_ANALYSIS_TOOLS} order, for scoped registration.
 */
export function lineageAnalysisTools(
  index: LineageAnalysisIndex,
  reader: LineageSessionReader,
): ToolDefinition[] {
  return [listSessionsTool(index), readSessionTool(index, reader)]
}

/** The frozen names, in declaration order, that {@link lineageAnalysisTools} produces. */
const [LIST_TOOL, READ_TOOL] = LINEAGE_ANALYSIS_TOOLS

function listSessionsTool(index: LineageAnalysisIndex): ToolDefinition {
  return defineTool({
    name: LIST_TOOL,
    description: 'List the sessions named by the lineage snapshot of this analysis session. Each entry is one session id and its title when the snapshot records one.',
    parameters: {},
    output: {
      schema: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            sessionId: { type: 'string', required: true },
            title: { type: 'string' },
          },
        },
      },
      render: (_args, value) => textContent(value),
    },
    execute: async () => index.sessions.map(session => ({
      sessionId: session.sessionId,
      ...(session.title === undefined ? {} : { title: session.title }),
    })),
  })
}

function readSessionTool(index: LineageAnalysisIndex, reader: LineageSessionReader): ToolDefinition {
  return defineTool({
    name: READ_TOOL,
    description: 'Read the conversation of one session listed by lineage_list_sessions. Returns each logged message in order with its role and text.',
    parameters: {
      sessionId: { type: 'string', required: true, description: 'Session id from lineage_list_sessions.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sessionId: { type: 'string', required: true },
          messages: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                seq: { type: 'integer', required: true },
                role: { type: 'string', required: true },
                text: { type: 'string', required: true },
              },
            },
          },
        },
      },
      render: (_args, value) => textContent(value),
    },
    execute: async (args, exec) => {
      const indexed = index.sessions.find(session => session.sessionId === args.sessionId)
      if (indexed === undefined) {
        throw new HarnessError(
          `session "${args.sessionId}" is not in this lineage snapshot; call ${LIST_TOOL} for the indexed sessions`,
          'LINEAGE_SESSION_NOT_INDEXED',
        )
      }
      exec.signal.throwIfAborted()
      const snapshot = await reader.readSession(indexed.sessionId)
      return { sessionId: indexed.sessionId, messages: messagesOf(snapshot.events) }
    },
  })
}

/** Logged conversation messages, in log order, with their text blocks joined. */
function messagesOf(events: readonly LineageMessageEvent[]): SessionMessageRecord[] {
  const messages: SessionMessageRecord[] = []
  for (const [index, event] of events.entries()) {
    if (event.type !== 'user/message' && event.type !== 'assistant/message') continue
    const text = textOf(event.data)
    if (text === '') continue
    messages.push({ seq: index, role: event.type === 'user/message' ? 'user' : 'assistant', text })
  }
  return messages
}

/** Model-facing text of one logged message. */
function textOf(data: unknown): string {
  if (typeof data !== 'object' || data === null) return ''
  const message = (data as { readonly message?: unknown }).message ?? data
  if (typeof message !== 'object' || message === null) return ''
  const content = (message as { readonly content?: unknown }).content
  if (!Array.isArray(content)) return ''
  const texts: string[] = []
  for (const block of content as readonly unknown[]) {
    if (typeof block !== 'object' || block === null) continue
    const { type, text } = block as { readonly type?: unknown; readonly text?: unknown }
    if (type === 'text' && typeof text === 'string') texts.push(text)
  }
  return texts.join('\n')
}

/** Render a canonical tool value as one JSON text block. */
function textContent(value: unknown): ContentBlock[] {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

function compare(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
