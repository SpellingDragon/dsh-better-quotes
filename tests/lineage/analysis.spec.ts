/**
 * Analysis command: `/lineage-analyze <rootDocumentId>` opens a session over one lineage tree.
 *
 * The command registry and the session store are the real dsh services, so the cases here observe the
 * durable facts those services own: `command/run` and `command/done` in the invoking session's log,
 * the snapshot file part in the analysis session's log, and the workspace that session records in its
 * own header. The agent factory, the attachment store, and the session reads are stubs of the dsh
 * boundary; the factory forwards the workspace and the route it receives, as `dsh-agent-loop` does, so
 * a case reads back the `cwd` and the provider/model the command asked for.
 */
import { Context } from '@deepseek-ai/cordis'
import type { Agent, ModelSelection } from '@deepseek-ai/dsh-agent'
import CommandRuntime, { type CommandExecution, type CommandResult } from '@deepseek-ai/dsh-commands'
import { ReasoningEffortId, type UserMessage } from '@deepseek-ai/dsh-llm'
import SessionStore, { SessionId, type Session } from '@deepseek-ai/dsh-session'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { describe, expect, it } from 'vitest'
import { documentRootId } from '../../src/lineage/anchor.ts'
import {
  registerLineageAnalysis,
  type AnalysisAgentContext,
  type LineageAnalysisHost,
} from '../../src/lineage/analysis.ts'
import { openLineageRegistry, type LineageRegistry } from '../../src/lineage/registry.ts'
import { LINEAGE_ANALYSIS_TOOLS, LINEAGE_ANALYZE_COMMAND } from '../../src/lineage/transport.ts'
import { NodeId, type LineageEdge } from '../../src/lineage/types.ts'
import { createHostStub, type HostStub, type RecordedAttachment } from './host-stub.ts'

const ROOT = documentRootId('/docs/notes.md')
const FIXED_CLOCK = () => new Date('2026-03-04T05:06:07.000Z')
/** The workspace the invoking session owns, and so the one the analysis session must record. */
const INVOKED_CWD = '/workspace/quotes'
/** The route the invoking agent runs on, and so the one the analysis session must continue on. */
const INVOKED_ROUTE: ModelSelection = {
  provider: 'deepseek',
  model: 'deepseek-chat',
  reasoningEffort: ReasoningEffortId('high'),
}

function edgeOf(childSessionId: string): LineageEdge {
  return {
    childSessionId,
    rootDocumentId: ROOT,
    parentNode: { kind: 'document', id: NodeId(String(ROOT)) },
    quote: 'bold fact',
    anchor: { exact: 'bold fact', prefix: 'Some ', suffix: ' here.', offsetHint: 12 },
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

/** The Agent face the command registry reads from the invoking session, with the route that session runs on. */
function asAgent(session: Session, route?: ModelSelection): Agent {
  return { id: session.id, session, model: { current: () => route } } as unknown as Agent
}

/** The session creation metadata the command passes to the agent factory. */
type CreateMeta = Parameters<LineageAnalysisHost['agents']['create']>[0]['meta']
/** The route the command passes to the agent factory beside that metadata. */
type CreateAgentOptions = Parameters<LineageAnalysisHost['agents']['create']>[0]['agentOptions']

interface CreatedAgent {
  readonly sessionId: SessionId
  readonly meta: CreateMeta
  readonly agentOptions: CreateAgentOptions
  readonly tools: readonly ToolDefinition[]
  readonly followups: UserMessage[]
}

interface AnalysisHarness {
  readonly stub: HostStub
  readonly registry: LineageRegistry
  readonly commands: CommandRuntime
  readonly sessions: SessionStore
  readonly invoked: Session
  readonly created: CreatedAgent[]
  readonly saved: RecordedAttachment[]
  /** Run one command line from the invoking session, as a dispatching UI does. */
  run(line: string): Promise<CommandExecution | undefined>
  /** Unregister the command, as a fiber unload does. */
  disposeCommand(): void
  dispose(): Promise<void>
}

/** Failure controls a case drives. */
interface HarnessOptions {
  readonly failSaveFile?: Error
  readonly failCreate?: Error
  readonly failSetup?: Error
  /** Workspace the invoking session records; omitted leaves it without one. */
  readonly invokedCwd?: string
  /** Route the invoking agent reports; omitted leaves it with none. */
  readonly invokedRoute?: ModelSelection
}

/**
 * Build the command path over real dsh services with a stubbed deployment boundary.
 * @param options - failure controls for the attachment store and the agent factory, and the invoking
 *   session's workspace and route.
 * @returns the harness plus its recordings.
 */
async function harness(options: HarnessOptions = {}): Promise<AnalysisHarness> {
  const stub = createHostStub({
    ...(options.failSaveFile === undefined ? {} : { failSaveFile: options.failSaveFile }),
  })
  const registry = await openLineageRegistry(stub.services, FIXED_CLOCK)
  await registry.recordFork(edgeOf('session-1'), { path: '/docs/notes.md', contentHash: 'hash-1' })

  const dsh = new Context()
  await dsh.plugin(CommandRuntime)
  await dsh.plugin(SessionStore)
  const invoked = dsh.sessions.create(
    SessionId('session-invoking'),
    options.invokedCwd === undefined ? {} : { meta: { cwd: options.invokedCwd } },
  )
  const invokedAgent = asAgent(invoked, options.invokedRoute)
  const created: CreatedAgent[] = []

  const host: LineageAnalysisHost = {
    commands: dsh.commands,
    attachments: stub.services.attachments,
    sessionQuery: stub.services.sessionQuery,
    // The agent factory owns the session it is asked for, as `dsh-agent-loop` does: setup composes the
    // scope before the session is entered, so a failed setup publishes neither.
    agents: {
      create: async (createOptions) => {
        if (options.failCreate !== undefined) throw options.failCreate
        const tools: ToolDefinition[] = []
        const scope: AnalysisAgentContext = {
          tools: {
            register: (definition) => {
              tools.push(definition)
              return () => undefined
            },
          },
        }
        if (createOptions.setup !== undefined) await createOptions.setup(scope)
        if (options.failSetup !== undefined) throw options.failSetup
        // The loop forwards the creation metadata to its session, so the header records the cwd.
        const session = dsh.sessions.create(
          createOptions.sessionId,
          createOptions.meta === undefined ? {} : { meta: createOptions.meta },
        )
        const record: CreatedAgent = {
          sessionId: createOptions.sessionId,
          meta: createOptions.meta,
          agentOptions: createOptions.agentOptions,
          tools,
          followups: [],
        }
        created.push(record)
        return {
          agent: {
            id: session.id,
            session,
            followup: (message: UserMessage) => {
              record.followups.push(message)
              // The driver commits the claimed message as the loop does.
              session.append('user/message', message, { surfaceOp: 'append' })
            },
          },
        }
      },
    },
  }

  const disposeCommand = registerLineageAnalysis(host, registry)

  return {
    stub,
    registry,
    commands: dsh.commands,
    sessions: dsh.sessions,
    invoked,
    created,
    saved: stub.attachments,
    run: line => dsh.commands.execute(invokedAgent, line, [], new AbortController().signal),
    disposeCommand,
    dispose: () => stub.dispose(),
  }
}

/** The analysis session one case created, read back from the real session store. */
function analysisSessionOf(analysis: AnalysisHarness): Session | undefined {
  const agent = analysis.created[0]
  return analysis.sessions.list().find(session => session.id === agent?.sessionId)
}

describe('lineage analysis command', () => {
  it('lineage-analyze command opens analysis session with snapshot attachment', async () => {
    const analysis = await harness({ invokedCwd: INVOKED_CWD, invokedRoute: INVOKED_ROUTE })

    const execution = await analysis.run(`/${LINEAGE_ANALYZE_COMMAND} ${String(ROOT)}`)

    expect(execution?.result).toEqual({ kind: 'success', text: `Opened an analysis session for ${String(ROOT)}.` })
    expect(analysis.created).toHaveLength(1)
    const agent = analysis.created[0]
    expect(String(agent?.sessionId).startsWith(`${LINEAGE_ANALYZE_COMMAND}-`)).toBe(true)
    // The analysis session records the invoking session's workspace, so it reopens from that workspace
    // instead of landing in a directory the reader never opened.
    expect(analysis.invoked.header.cwd).toBe(INVOKED_CWD)
    expect(agent?.meta).toEqual({ cwd: INVOKED_CWD })
    expect(analysisSessionOf(analysis)?.header.cwd).toBe(analysis.invoked.header.cwd)
    // The analysis session continues on the invoking agent's own route, so its first step has the same
    // provider, model, and effort instead of failing with the harness's missing-route error.
    expect(agent?.agentOptions).toEqual(INVOKED_ROUTE)
    // Both read-only tools are registered in the agent scope before publication.
    expect(agent?.tools.map(tool => tool.name)).toEqual([...LINEAGE_ANALYSIS_TOOLS])
    // The first prompt carries the snapshot as a file part and no text of its own.
    const prompt = agent?.followups[0]
    expect(prompt?.content).toEqual([{ type: 'file', attachment: analysis.saved[0]?.ref }])
    // The reader ran the command, so the prompt is logged as a user input rather than as injected
    // context: only a `user` source reaches the Chat's file card and turn-tail attachment entry.
    expect(prompt?.source).toEqual({ kind: 'user' })
    expect(analysisSessionOf(analysis)?.snapshotEvents().map(event => event.type)).toEqual(['user/message'])
    await analysis.dispose()
  })

  it('records no model route when the invoking agent has none', async () => {
    const analysis = await harness()

    await analysis.run(`/${LINEAGE_ANALYZE_COMMAND} ${String(ROOT)}`)

    // An agent with no route yields an analysis session created without creation options: a guessed
    // default would run a model the reader never selected, and hide the harness's own missing-route
    // failure behind it.
    expect(analysis.created[0]?.agentOptions).toBeUndefined()
    // The command still opens the session with its snapshot; only the route is left unconfigured.
    expect(analysis.created).toHaveLength(1)
    expect(analysisSessionOf(analysis)?.snapshotEvents().map(event => event.type)).toEqual(['user/message'])
    await analysis.dispose()
  })

  it('records no analysis workspace when the invoking session carries none', async () => {
    const analysis = await harness()

    await analysis.run(`/${LINEAGE_ANALYZE_COMMAND} ${String(ROOT)}`)

    // A workspace-less invocation yields a workspace-less analysis session: the process directory is
    // never substituted for the workspace the reader actually worked in.
    expect(analysis.invoked.header.cwd).toBeUndefined()
    expect(analysis.created[0]?.meta).toEqual({})
    expect(analysisSessionOf(analysis)?.header.cwd).toBeUndefined()
    await analysis.dispose()
  })

  it('registers the lineage-analyze command with the frozen name', async () => {
    const analysis = await harness()
    const descriptor = analysis.commands.list(asAgent(analysis.invoked))
      .find(candidate => candidate.name === LINEAGE_ANALYZE_COMMAND)

    expect(descriptor).toMatchObject({ name: 'lineage-analyze', input: { hint: '<rootDocumentId>' } })
    expect(descriptor?.description).toContain('lineage tree')
    await analysis.dispose()
  })

  it('lineage-analyze rejects empty input', async () => {
    const analysis = await harness()

    const execution = await analysis.run(`/${LINEAGE_ANALYZE_COMMAND}`)

    expect(execution?.result).toEqual({ kind: 'error', text: `Usage: /${LINEAGE_ANALYZE_COMMAND} <rootDocumentId>` })
    expect(analysis.created).toEqual([])
    expect(analysis.saved).toEqual([])
    await analysis.dispose()
  })

  it('lineage-analyze rejects an unknown root document', async () => {
    const analysis = await harness()

    const execution = await analysis.run(`/${LINEAGE_ANALYZE_COMMAND} /docs/missing.md`)

    const result = execution?.result as CommandResult & { kind: 'error' }
    expect(result.kind).toBe('error')
    expect(result.text).toContain('No lineage tree is rooted at "/docs/missing.md"')
    // Nothing was created and no snapshot was written for a tree that does not exist.
    expect(analysis.created).toEqual([])
    expect(analysis.saved).toEqual([])
    await analysis.dispose()
  })

  it('attaches the lineage snapshot as a logged file prompt part', async () => {
    const analysis = await harness()

    await analysis.run(`/${LINEAGE_ANALYZE_COMMAND} ${String(ROOT)}`)

    const session = analysisSessionOf(analysis)
    const [event] = session?.snapshotEvents() ?? []
    expect(event?.type).toBe('user/message')
    expect((event?.data as { content?: unknown }).content).toEqual([
      { type: 'file', attachment: analysis.saved[0]?.ref },
    ])
    // The durable source is the one the Chat projects as a user input; any other kind becomes an
    // injected context, which shows no file card.
    expect((event?.data as { source?: unknown }).source).toEqual({ kind: 'user' })
    // The part is model-visible, so the log also yields it on the surface the model reads.
    expect(session?.deriveMessages().map(message => message.role)).toEqual(['user'])
    await analysis.dispose()
  })

  it('attachment bytes equal the exported snapshot text', async () => {
    const analysis = await harness()

    await analysis.run(`/${LINEAGE_ANALYZE_COMMAND} ${String(ROOT)}`)

    const saved = analysis.saved[0]
    expect(new TextDecoder().decode(saved?.data)).toBe(analysis.registry.exportSnapshot())
    expect(saved?.ref.name).toBe(`${LINEAGE_ANALYZE_COMMAND}-snapshot.yaml`)
    await analysis.dispose()
  })

  it('logs the command lifecycle and the snapshot prompt part', async () => {
    const analysis = await harness()

    const execution = await analysis.run(`/${LINEAGE_ANALYZE_COMMAND} ${String(ROOT)}`)

    const events = analysis.invoked.snapshotEvents()
    expect(events.map(event => event.type)).toEqual(['command/run', 'command/done'])
    expect(events[0]?.data).toMatchObject({ name: LINEAGE_ANALYZE_COMMAND, args: ` ${String(ROOT)}` })
    expect(events[1]?.data).toMatchObject({ kind: 'success' })
    // The pairing id the lifecycle records carry is the one the dispatch returned.
    expect(execution?.commandId).toBe((events[0]?.data as { commandId?: unknown }).commandId)
    expect(analysisSessionOf(analysis)?.snapshotEvents().map(event => event.type)).toEqual(['user/message'])
    await analysis.dispose()
  })

  it('analysis session is not published when saveFile fails', async () => {
    const analysis = await harness({ failSaveFile: new Error('attachment store offline') })

    await expect(analysis.run(`/${LINEAGE_ANALYZE_COMMAND} ${String(ROOT)}`))
      .rejects.toThrow(/cannot attach the lineage snapshot: attachment store offline/u)

    expect(analysis.created).toEqual([])
    expect(analysis.sessions.list().map(session => String(session.id))).toEqual(['session-invoking'])
    await analysis.dispose()
  })

  it('rolls back the analysis session when creation fails', async () => {
    const analysis = await harness({ failSetup: new Error('tool scope rejected the registration') })

    await expect(analysis.run(`/${LINEAGE_ANALYZE_COMMAND} ${String(ROOT)}`))
      .rejects.toThrow(/cannot open the analysis session: tool scope rejected the registration/u)

    // The factory composed a scope before the session was entered; nothing was published.
    expect(analysis.created).toEqual([])
    expect(analysis.sessions.list().map(session => String(session.id))).toEqual(['session-invoking'])
    await analysis.dispose()
  })

  it('removes the lineage-analyze command on dispose', async () => {
    const analysis = await harness()
    expect(analysis.commands.find(asAgent(analysis.invoked), LINEAGE_ANALYZE_COMMAND)).toBeDefined()

    analysis.disposeCommand()

    expect(analysis.commands.find(asAgent(analysis.invoked), LINEAGE_ANALYZE_COMMAND)).toBeUndefined()
    await analysis.dispose()
  })
})
