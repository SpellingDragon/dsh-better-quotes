/**
 * Analysis sessions: the `/lineage-analyze` command that opens a session over one lineage tree.
 *
 * The command attaches the lineage snapshot as a file the model can read and registers the two
 * read-only tools of `analysis-tools.ts` before the session is published, then drives one prompt. The
 * snapshot and the tool index come from the same registry reads inside this operation; the attachment
 * bytes are the exported YAML text encoded once, never re-serialized.
 *
 * The analysis session records the invoking session's workspace as its own `cwd`, so it is listed under
 * — and reopens from — the workspace the reader ran the command in. An invoking session without a
 * workspace yields an analysis session without one: the process directory is never substituted,
 * because a workspace the reader never worked in hides the session and its snapshot from them.
 *
 * The new session also continues on the invoking agent's own route: the provider, model, and reasoning
 * effort that agent would use for its next step become the session's creation options, so the first
 * analysis step is configured the same way as the conversation it was launched from. An invocation
 * that reports no route creates a session with none, so the harness's own missing-route failure stays
 * visible instead of a fabricated default running a model nobody selected.
 *
 * Failures are atomic: a refused command line returns an error result and creates nothing, while a
 * failed attachment or agent creation throws and leaves no partial session behind.
 * @module src/lineage/analysis
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Agent, AgentOptions, ModelSelection } from '@deepseek-ai/dsh-agent'
import type { FileAttachmentRef, SaveFileAttachment } from '@deepseek-ai/dsh-attachment'
import type { CommandDefinition, CommandResult } from '@deepseek-ai/dsh-commands'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createUserMessage, HarnessError, type UserMessage } from '@deepseek-ai/dsh-llm'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { randomUUID } from 'node:crypto'
import { analysisIndexOf, lineageAnalysisTools, type LineageSessionReader } from './analysis-tools.ts'
import type { LineageRegistry } from './registry.ts'
import { LINEAGE_ANALYZE_COMMAND } from './transport.ts'

/** The agent scope an analysis session composes before publication. */
export interface AnalysisAgentContext {
  readonly tools: { register(definition: ToolDefinition): () => void }
}

/** A live dsh Agent plus the model-route accessor its published `Agent` type does not declare. */
type RoutedAgent = Agent & {
  readonly model: { current(): Readonly<ModelSelection> | undefined }
}

/**
 * Host services the analysis command drives: the command registry, the attachment store, the agent
 * factory that owns the analysis session, and the session reads its tools perform.
 */
export interface LineageAnalysisHost {
  readonly commands: { register(definition: CommandDefinition): () => void }
  readonly attachments: { saveFile(input: SaveFileAttachment): Promise<FileAttachmentRef> }
  readonly agents: {
    create(options: {
      readonly sessionId: SessionId
      /**
       * Session creation metadata as the dsh agent factory defines it. Only `cwd` is supplied: the
       * analysis session inherits the invoking session's workspace and never asks for fork lineage.
       */
      readonly meta?: { readonly cwd?: string }
      /**
       * The invoking agent's own route, carried into the new session so its first step runs on the
       * same provider, model, and reasoning effort. Absent when that agent reported no route: an
       * unconfigured session surfaces the harness's missing-route error rather than a default nobody
       * selected.
       */
      readonly agentOptions?: AgentOptions
      readonly setup?: (agentCtx: AnalysisAgentContext) => void | Promise<void>
    }): Promise<{ readonly agent: { readonly session: { readonly id: SessionId }; followup(message: UserMessage): void } }>
  }
  readonly sessionQuery: LineageSessionReader
}

/** A failed analysis-session creation; the command created nothing. */
export class LineageAnalysisError extends HarnessError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, 'LINEAGE_ANALYSIS_FAILED', options)
    this.name = 'LineageAnalysisError'
  }
}

/** Display name of the attached snapshot file. */
const SNAPSHOT_FILE_NAME = `${LINEAGE_ANALYZE_COMMAND}-snapshot.yaml`

/**
 * Register the analysis command.
 * @param ctx - Host services the command drives.
 * @param registry - the index the snapshot and the tool index come from.
 * @returns the disposer that unregisters the command; the fiber unload calls it.
 */
export function registerLineageAnalysis(ctx: LineageAnalysisHost, registry: LineageRegistry): () => void {
  return ctx.commands.register({
    name: LINEAGE_ANALYZE_COMMAND,
    description: 'Open a session that analyzes one lineage tree, with its snapshot attached and read-only access to the sessions it indexes.',
    input: { hint: '<rootDocumentId>' },
    handler: invocation =>
      openAnalysis(
        ctx,
        registry,
        invocation.rawInput,
        invocation.agent.session.header.cwd,
        currentRoute(invocation.agent),
      ),
  })
}

/**
 * Read the route the invoking agent's next step would use.
 * @param agent - the agent whose surface received the command.
 * @returns the complete selection, or undefined when that agent has none.
 */
function currentRoute(agent: Agent): Readonly<ModelSelection> | undefined {
  // Our `@deepseek-ai/dsh-agent` dependency's `Agent` type predates this accessor; the running harness
  // carries it, and a fallback read here would report a route the agent is not using.
  return (agent as RoutedAgent).model.current()
}

/**
 * Open one analysis session for the requested tree.
 * @param ctx - Host services the command drives.
 * @param registry - the index the snapshot and the tool index come from.
 * @param rawInput - text following the command name; the root document id.
 * @param cwd - the invoking session's workspace, which the analysis session records as its own.
 * @param route - the invoking agent's route, which the analysis session continues on.
 * @returns the command result the dispatching surface renders.
 * @throws {LineageAnalysisError} when the snapshot attachment or the session creation fails.
 */
async function openAnalysis(
  ctx: LineageAnalysisHost,
  registry: LineageRegistry,
  rawInput: string,
  cwd: string | undefined,
  route: Readonly<ModelSelection> | undefined,
): Promise<CommandResult> {
  const requested = rawInput.trim()
  if (requested === '') {
    return { kind: 'error', text: `Usage: /${LINEAGE_ANALYZE_COMMAND} <rootDocumentId>` }
  }
  const root = registry.roots().find(candidate => String(candidate) === requested)
  if (root === undefined) {
    return {
      kind: 'error',
      text: `No lineage tree is rooted at "${requested}". Pass a root document id from the lineage forest.`,
    }
  }

  const snapshot = registry.exportSnapshot()
  const index = analysisIndexOf(registry.forest())
  const attachment = await attachSnapshot(ctx, snapshot)
  const sessionId = brandString<SessionId>(`${LINEAGE_ANALYZE_COMMAND}-${randomUUID()}`)
  const tools = lineageAnalysisTools(index, ctx.sessionQuery)
  const handle = await createAnalysisSession(ctx, sessionId, tools, cwd, route)
  handle.agent.followup(createUserMessage({
    content: [{ type: 'file', attachment }],
    // A reader-triggered command message is a human input: the Chat projects any other source kind as
    // injected context, which hides the snapshot file card and the turn-tail attachment entry.
    source: { kind: 'user' },
  }))
  return { kind: 'success', text: `Opened an analysis session for ${requested}.` }
}

/** Store the exported snapshot text as one durable file attachment, byte for byte. */
async function attachSnapshot(ctx: LineageAnalysisHost, snapshot: string): Promise<FileAttachmentRef> {
  try {
    return await ctx.attachments.saveFile({ data: new TextEncoder().encode(snapshot), name: SNAPSHOT_FILE_NAME })
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause)
    throw new LineageAnalysisError(`cannot attach the lineage snapshot: ${detail}`, { cause })
  }
}

/**
 * Create the analysis session with its read-only tools registered before publication, in the workspace
 * the invocation ran in and on the route the invoking agent uses.
 */
async function createAnalysisSession(
  ctx: LineageAnalysisHost,
  sessionId: SessionId,
  tools: readonly ToolDefinition[],
  cwd: string | undefined,
  route: Readonly<ModelSelection> | undefined,
): Promise<{ readonly agent: { readonly session: { readonly id: SessionId }; followup(message: UserMessage): void } }> {
  try {
    return await ctx.agents.create({
      sessionId,
      meta: cwd === undefined ? {} : { cwd },
      // The selection `current()` returned is already detached from the agent's own state, so the new
      // session receives the route verbatim rather than a copy this command re-derives.
      ...route === undefined ? {} : { agentOptions: route },
      setup: (agentCtx) => {
        for (const tool of tools) agentCtx.tools.register(tool)
      },
    })
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause)
    throw new LineageAnalysisError(`cannot open the analysis session: ${detail}`, { cause })
  }
}
