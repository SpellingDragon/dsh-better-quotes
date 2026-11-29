/**
 * Analysis tools: the two read-only tools resolve a session id against the captured snapshot index
 * before reading it, and never write.
 *
 * The tools run against a real registry and the stub's persisted sessions; the tool runtime's own
 * call/result logging is its contract, so what a case proves here is that the returned value is
 * lossless JSON the registry can log and replay, and that the body itself appends nothing.
 */
import { describe, expect, it } from 'vitest'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { documentRootId } from '../../src/lineage/anchor.ts'
import { analysisIndexOf, lineageAnalysisTools } from '../../src/lineage/analysis-tools.ts'
import { openLineageRegistry } from '../../src/lineage/registry.ts'
import { LINEAGE_ANALYSIS_TOOLS } from '../../src/lineage/transport.ts'
import { NodeId, type LineageEdge } from '../../src/lineage/types.ts'
import { createHostStub, type HostStub } from './host-stub.ts'

const ROOT = documentRootId('/docs/notes.md')

function edgeOf(
  childSessionId: string,
  overrides: { readonly parentNode?: LineageEdge['parentNode'] } = {},
): LineageEdge {
  return {
    childSessionId,
    rootDocumentId: ROOT,
    parentNode: overrides.parentNode ?? { kind: 'document', id: NodeId(String(ROOT)) },
    quote: 'bold fact',
    anchor: { exact: 'bold fact', prefix: 'Some ', suffix: ' here.', offsetHint: 12 },
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

/** One logged conversation message, as the corpus holds it. */
function messageEvent(type: 'user/message' | 'assistant/message', text: string, time: number) {
  return {
    type,
    time,
    data: type === 'user/message'
      ? { id: `message-${String(time)}`, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } }
      : {
        id: `message-${String(time)}`,
        role: 'assistant',
        content: [{ type: 'text', text }],
        source: { kind: 'model', provider: 'fixture', model: 'fixture' },
      },
  }
}

/** A run context shaped as the tool runtime hands one to a tool body. */
function runContext(name: string, args: unknown): ToolRunContext {
  const callId = 'call-1' as ToolCallId
  return {
    callId,
    rootCallId: callId,
    name,
    arguments: args,
    signal: new AbortController().signal,
    token: Symbol('call') as ToolRunContext['token'],
    deferContext: () => undefined,
    concludeTurn: () => undefined,
  }
}

function toolNamed(tools: readonly ToolDefinition[], name: string): ToolDefinition {
  const tool = tools.find(candidate => candidate.name === name)
  if (tool === undefined) throw new Error(`no tool ${name}`)
  return tool
}

async function harness(): Promise<{
  stub: HostStub
  tools: ToolDefinition[]
  forest: () => string
}> {
  const stub = createHostStub()
  stub.persistSession('session-1', [
    messageEvent('user/message', 'Why is this fact bold?', Date.parse('2026-02-01T00:00:00.000Z')),
    messageEvent('assistant/message', 'Because the source marks it.', Date.parse('2026-02-01T00:00:01.000Z')),
  ])
  stub.persistSession('session-2', [
    messageEvent('user/message', 'A second fork.', Date.parse('2026-02-02T00:00:00.000Z')),
  ])
  stub.persistSession('session-outside', [
    messageEvent('user/message', 'Not in this snapshot.', Date.parse('2026-02-03T00:00:00.000Z')),
  ])
  const registry = await openLineageRegistry(stub.services)
  await registry.recordFork(edgeOf('session-1'))
  await registry.recordFork(edgeOf('session-2', { parentNode: { kind: 'session', id: NodeId('session-1') } }))
  const tools = lineageAnalysisTools(analysisIndexOf(registry.forest()), stub.services.sessionQuery)
  return { stub, tools, forest: () => JSON.stringify(registry.forest()) }
}

describe('analysis tools', () => {
  it('lineage_read_session reads a snapshot indexed session', async () => {
    const { stub, tools, forest } = await harness()
    const read = toolNamed(tools, LINEAGE_ANALYSIS_TOOLS[1])
    const before = forest()

    const value = await read.execute({ sessionId: 'session-1' }, runContext(read.name, { sessionId: 'session-1' }))

    expect(value).toEqual({
      sessionId: 'session-1',
      messages: [
        { seq: 0, role: 'user', text: 'Why is this fact bold?' },
        { seq: 1, role: 'assistant', text: 'Because the source marks it.' },
      ],
    })
    // The index is the snapshot's, so a session it names is readable and nothing was written.
    expect(forest()).toBe(before)
    expect(stub.sessions).toEqual([])
  })

  it('lineage_list_sessions lists only snapshot indexed sessions', async () => {
    const { stub, tools } = await harness()
    const list = toolNamed(tools, LINEAGE_ANALYSIS_TOOLS[0])

    const value = await list.execute({}, runContext(list.name, {}))

    expect(value).toEqual([
      { sessionId: 'session-1' },
      { sessionId: 'session-2' },
    ])
    expect(JSON.stringify(value)).not.toContain('session-outside')
    expect(stub.sessions).toEqual([])
  })

  it('lineage tools reject an index outside the snapshot', async () => {
    const { forest, tools } = await harness()
    const read = toolNamed(tools, LINEAGE_ANALYSIS_TOOLS[1])
    const before = forest()

    await expect(read.execute({ sessionId: 'session-outside' }, runContext(read.name, { sessionId: 'session-outside' })))
      .rejects.toThrow(/not in this lineage snapshot/u)
    expect(forest()).toBe(before)
  })

  it('lineage tools perform no registry write', async () => {
    const { forest, tools } = await harness()
    const before = forest()

    const list = toolNamed(tools, LINEAGE_ANALYSIS_TOOLS[0])
    const read = toolNamed(tools, LINEAGE_ANALYSIS_TOOLS[1])
    await list.execute({}, runContext(list.name, {}))
    await read.execute({ sessionId: 'session-2' }, runContext(read.name, { sessionId: 'session-2' }))

    // A read tool that wrote would have changed the forest; the snapshot stays byte identical.
    expect(forest()).toBe(before)
  })

  it('lineage tool results are logged and reconstructable', async () => {
    const { tools } = await harness()
    const read = toolNamed(tools, LINEAGE_ANALYSIS_TOOLS[1])
    const args = { sessionId: 'session-1' }

    const value = await read.execute(args, runContext(read.name, args))

    // The canonical value the tools registry logs is lossless JSON, and the model-facing text is a
    // pure projection of it, so one log record reconstructs exactly what the model saw.
    const canonical = JSON.parse(JSON.stringify(value))
    expect(canonical).toEqual(value)
    const content = read.output.render(args, canonical)
    expect(content).toEqual([{ type: 'text', text: JSON.stringify(value) }])
    expect(content[0]).toMatchObject({ type: 'text' })
  })
})
