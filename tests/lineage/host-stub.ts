/**
 * Stubbed Host context for the lineage data layer: the dsh services this plugin consumes, with
 * recordings of every call the production path makes (sessions created and announced, agents driven,
 * tools registered, commands defined, attachments saved, bridge writes with their file policy, session
 * events delivered, domains closed, log lines emitted).
 *
 * Only the dsh boundary is stubbed. Lineage modules, the registry, the snapshot generator, the bridge
 * writer, the observer, and the analysis command all run for real.
 *
 * The agent factory owns the session it is asked to create, as `dsh-agent-loop` does: it constructs
 * the session, runs `setup` against an agent scope, and commits the queued user message to the log
 * when `followup` is called. A stub cannot show the loop's ordering, so the cases that need real
 * append semantics drive a real `dsh-session` store instead.
 * @module tests/lineage/host-stub
 */
import type { Context } from '@deepseek-ai/cordis'
import { AttachmentId, type FileAttachmentRef, type SaveFileAttachment } from '@deepseek-ai/dsh-attachment'
import type { CommandDefinition } from '@deepseek-ai/dsh-commands'
import { FsError } from '@deepseek-ai/dsh-fs'
import type { UserMessage } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import type { AnalysisAgentContext, LineageAnalysisHost } from '../../src/lineage/analysis.ts'
import type { LineageBridgeHost, LineageBridgePolicy } from '../../src/lineage/bridge.ts'
import type { LineageMessageEvent } from '../../src/lineage/edge.ts'
import type { QuoteForkHost } from '../../src/lineage/fork.ts'
import { formatLineageMetadata } from '../../src/lineage/metadata.ts'
import type { QuoteForkObserveHost } from '../../src/lineage/observe.ts'
import type { LineageRegistryHost } from '../../src/lineage/registry.ts'
import type { LineageMetadata } from '../../src/lineage/types.ts'

/** One session the Host created, with the events appended to its log. */
export interface RecordedSession {
  readonly id: SessionId
  /**
   * Options the agent factory received; a quote-fork passes its session identity and nothing that
   * would inherit parent history.
   */
  readonly createOptions: unknown
  /** Which route created the session: the agent factory, or a direct store call. */
  readonly route: 'agent' | 'store'
  readonly events: LineageMessageEvent[]
}

/** One agent the Host entry created, with the messages it drove and the tools it scopes. */
export interface RecordedAgent {
  readonly sessionId: SessionId
  readonly followups: UserMessage[]
  readonly tools: readonly ToolDefinition[]
}

/** One log line the plugin emitted. */
export interface LogEntry {
  readonly level: string
  readonly name: string
  readonly message: string
}

/** One attachment the analysis command stored. */
export interface RecordedAttachment {
  readonly ref: FileAttachmentRef
  readonly data: Uint8Array
}

/** Domain record table shape the stub validates against the spec's zod schema. */
interface StubDomainSpec {
  readonly name: string
  readonly tables: Record<string, { readonly valueSchema: { parse(value: unknown): unknown } }>
}

/** Controls for the failure paths a leaf's negative anchor drives. */
export interface HostStubOptions {
  /** Absolute workspace roots reported by `workspaceRegistry.list()`. */
  readonly workspaces?: readonly string[]
  /** Makes `agents.create` reject, as a factory does when it cannot publish the agent. */
  readonly failAgentCreate?: Error
  /** Makes the agent scope's `setup` reject, as a composition failure does before publication. */
  readonly failSetup?: Error
  /** Makes `attachments.saveFile` reject. */
  readonly failSaveFile?: Error
  /** Makes `fs.writeText` reject, so the bridge writer must report instead of skipping. */
  readonly failBridgeWrite?: Error
  /**
   * Workspace roots whose bridge writes the fs sandbox denies, as `workspace-write` mode does for every
   * root except the active session's own.
   */
  readonly fencedWorkspaces?: readonly string[]
  /**
   * The sandbox's configured fallback root, as `sandbox-policy` resolves it for a call with no session.
   * Setting it makes the backend fence every target outside that root; leaving it unset models a
   * composition with no sandbox, where a write is unrestricted.
   */
  readonly deploymentRoot?: string
  /** Mode `sandboxPolicy.resolve` reports; `read-only` fences every write. */
  readonly sandboxMode?: LineageBridgePolicy['mode']
  /** Working directory the created sessions record; defaults to the first workspace root. */
  readonly sessionCwd?: string
  /** Makes `storageDomain.open` reject, as an unconfigured backend does. */
  readonly failDomainOpen?: Error
}

/** The dsh surface the lineage data layer drives, as the stub provides it. */
export type StubHostServices =
  & QuoteForkHost
  & QuoteForkObserveHost
  & LineageRegistryHost
  & LineageBridgeHost
  & LineageAnalysisHost
  & StubSessionStore

/**
 * The session store route, reachable from a case so one can append a message no quote-fork wrote.
 * The plugin takes this route never: a quote-fork child is created through the agent factory.
 */
export interface StubSessionStore {
  readonly sessions: {
    create(id?: SessionId, createOptions?: unknown): {
      readonly id: SessionId
      append(type: string, data: unknown, intent?: { readonly surfaceOp?: string }): unknown
    }
  }
}

/** One bridge write the backend admitted or refused, with the policy the writer asked for. */
export interface RecordedWrite {
  readonly targetKey: string
  readonly policy: LineageBridgePolicy | undefined
}

/** Stubbed Host context plus the recordings a test asserts on. */
export interface HostStub {
  /** Context handed to `apply`: the entry registers its contributions on it. */
  readonly ctx: Context
  /** The same object, typed as the narrow services the lineage modules consume. */
  readonly services: StubHostServices
  readonly sessions: RecordedSession[]
  readonly agents: RecordedAgent[]
  /** Absolute path → written bytes, for bridge assertions. */
  readonly files: Map<string, string>
  /** Every bridge write the backend was asked for, in call order. */
  readonly writes: RecordedWrite[]
  readonly logs: LogEntry[]
  readonly closedDomains: string[]
  /** Domain name → table name → key → stored record. */
  readonly records: Map<string, Map<string, Map<string, unknown>>>
  /** Command name → definition the entry registered. */
  readonly commands: Map<string, CommandDefinition>
  /** Every attachment the entry stored, in save order. */
  readonly attachments: RecordedAttachment[]
  /** Sessions created through the store instead of the agent factory. */
  readonly storeCreatedSessions: RecordedSession[]
  /** Persisted sessions the rebuild scan sees, by id. */
  readonly persisted: Map<string, LineageMessageEvent[]>
  session(id: string): RecordedSession | undefined
  /** Add one session to the persisted corpus the rebuild scan reads. */
  persistSession(id: string, events: LineageMessageEvent[]): void
  /** Erase every stored domain record, as a lost index does. */
  wipeRecords(): void
  /** Deliver one append to the `session/event` listeners and await their work. */
  emitSessionEvent(sessionId: string, event: LineageMessageEvent): Promise<void>
  /** Announce one session entering the store and await the `session/created` listeners' work. */
  emitSessionCreated(cwd?: string): Promise<void>
  dispose(): Promise<void>
}

/**
 * Build one stubbed Host context.
 * @param options - failure and workspace controls; defaults to one workspace at `/ws/alpha`.
 * @returns the context plus its recordings.
 */
export function createHostStub(options: HostStubOptions = {}): HostStub {
  const workspaces = options.workspaces ?? ['/ws/alpha']
  const sessions: RecordedSession[] = []
  const storeCreatedSessions: RecordedSession[] = []
  const agents: RecordedAgent[] = []
  const files = new Map<string, string>()
  const writes: RecordedWrite[] = []
  const logs: LogEntry[] = []
  const closedDomains: string[] = []
  const records = new Map<string, Map<string, Map<string, unknown>>>()
  const commands = new Map<string, CommandDefinition>()
  const attachments: RecordedAttachment[] = []
  const persisted = new Map<string, LineageMessageEvent[]>()
  const listeners: { type: string; listener: (session: unknown, event?: LineageMessageEvent) => unknown }[] = []
  const disposers: ((() => unknown) | Promise<() => unknown>)[] = []

  const log = (name: string, level: string) => (format: unknown, ...rest: unknown[]) => {
    logs.push({ level, name, message: [format, ...rest].map(value => String(value)).join(' ') })
  }

  const tableHandle = (spec: StubDomainSpec, name: string, table: Map<string, unknown>) => ({
    get: (key: string) => table.get(key),
    entries: () => table.entries(),
    keys: () => table.keys(),
    get size() {
      return table.size
    },
    put: async (key: string, value: unknown) => {
      spec.tables[name]?.valueSchema.parse(value)
      table.set(key, value)
    },
    delete: async (key: string) => table.delete(key),
    update: async (key: string, transform: (current: unknown) => unknown) => {
      const next = transform(table.get(key))
      spec.tables[name]?.valueSchema.parse(next)
      table.set(key, next)
      return next
    },
  })

  /** Create one session record, as both creation routes do. */
  const createSession = (id: SessionId, route: RecordedSession['route'], createOptions: unknown): RecordedSession => {
    const session: RecordedSession = { id, createOptions, route, events: [] }
    sessions.push(session)
    if (route === 'store') storeCreatedSessions.push(session)
    return session
  }

  /** The session face a caller appends through. */
  const sessionFace = (session: RecordedSession) => ({
    id: session.id,
    append: (type: string, data: unknown, _intent?: { readonly surfaceOp?: string }) => {
      session.events.push({ type, time: Date.now(), data })
      return { type, data }
    },
  })

  /** Announce one session entering the store, as the Session service does on publication. */
  const announceSession = async (cwd: string | undefined): Promise<void> => {
    const session = { header: cwd === undefined ? {} : { cwd } }
    for (const entry of [...listeners]) {
      if (entry.type !== 'session/created') continue
      await entry.listener(session)
    }
  }

  /** The policy service, resolving one session's cwd as the writable root the real service reports. */
  const sandboxPolicy = {
    resolve: ({ session }: { readonly session: { readonly header: { readonly cwd?: string } } }): LineageBridgePolicy => ({
      mode: options.sandboxMode ?? 'workspace-write',
      workspaceRoot: session.header.cwd ?? options.deploymentRoot ?? workspaces[0] ?? '/',
    }),
  }

  const ctx = {
    effect: (run: () => unknown) => {
      const result = run()
      // A rejected effect body (an absent backend, for example) is the caller's to await; observe it
      // here so cleanup-only disposal cannot surface as an unhandled rejection.
      if (result instanceof Promise) result.catch(() => undefined)
      const release = () => Promise.resolve(result).then(disposer => (
        typeof disposer === 'function' ? disposer() : undefined
      ))
      disposers.push(result as () => unknown)
      return release
    },
    // `ctx.logger(name)` returns the named facade, as the Cordis logging service does.
    logger: (loggerName: string) => ({
      error: log(loggerName, 'error'),
      warn: log(loggerName, 'warn'),
      info: log(loggerName, 'info'),
      debug: log(loggerName, 'debug'),
    }),
    // Optional service lookup, as `ctx.get(name)` reads the store: absent when nothing provides it.
    get: (serviceName: string) => (serviceName === 'sandboxPolicy' ? sandboxPolicy : undefined),
    on: (type: string, listener: (session: unknown, event?: LineageMessageEvent) => unknown) => {
      const entry = { type, listener }
      listeners.push(entry)
      return () => {
        const index = listeners.indexOf(entry)
        if (index !== -1) listeners.splice(index, 1)
      }
    },
    storageDomain: {
      open: async (spec: StubDomainSpec) => {
        if (options.failDomainOpen !== undefined) throw options.failDomainOpen
        // The medium outlives one open: reopening the same domain sees the records it wrote.
        const store = records.get(spec.name) ?? new Map<string, Map<string, unknown>>()
        for (const name of Object.keys(spec.tables)) {
          if (!store.has(name)) store.set(name, new Map())
        }
        records.set(spec.name, store)
        let closed = false
        return {
          name: spec.name,
          table: (name: string) => tableHandle(spec, name, store.get(name) ?? new Map()),
          // Closing is idempotent, as the real domain handle is: one entry per opened handle.
          close: async () => {
            if (closed) return
            closed = true
            closedDomains.push(spec.name)
          },
        }
      },
    },
    // The store route stays reachable: the plugin must not use it for quote-fork children, and a
    // test proves that by watching `storeCreatedSessions`.
    sessions: {
      create: (id?: SessionId, createOptions?: unknown) => {
        const session = createSession(id ?? SessionId(`session-${String(sessions.length + 1)}`), 'store', createOptions)
        return sessionFace(session)
      },
    },
    agents: {
      create: async (createOptions: {
        readonly sessionId: SessionId
        readonly setup?: ((agentCtx: AnalysisAgentContext) => void | Promise<void>) | undefined
      }) => {
        if (options.failAgentCreate !== undefined) throw options.failAgentCreate
        const scoped: ToolDefinition[] = []
        if (createOptions.setup !== undefined) {
          const agentCtx: AnalysisAgentContext = {
            tools: {
              register: (definition: ToolDefinition) => {
                scoped.push(definition)
                return () => {
                  const index = scoped.indexOf(definition)
                  if (index !== -1) scoped.splice(index, 1)
                }
              },
            },
          }
          await createOptions.setup(agentCtx)
          if (options.failSetup !== undefined) throw options.failSetup
        }
        const session = createSession(createOptions.sessionId, 'agent', createOptions)
        // Publication announces the session before its first message, as the Session store does.
        await announceSession(options.sessionCwd ?? workspaces[0])
        const record: RecordedAgent = { sessionId: session.id, followups: [], tools: scoped }
        agents.push(record)
        return {
          agent: {
            id: session.id,
            session: sessionFace(session),
            followup: (message: UserMessage) => {
              record.followups.push(message)
              // The driver commits the claimed message to the log; the stub commits it on queue.
              session.events.push({ type: 'user/message', time: Date.now(), data: message })
            },
          },
          dispose: async () => {},
        }
      },
    },
    attachments: {
      saveFile: async (input: SaveFileAttachment) => {
        if (options.failSaveFile !== undefined) throw options.failSaveFile
        const ref: FileAttachmentRef = {
          attachmentId: AttachmentId(`attachment-${String(attachments.length + 1)}`),
          name: input.name ?? 'attachment',
          bytes: input.data.byteLength,
        }
        attachments.push({ ref, data: input.data })
        return ref
      },
    },
    sessionQuery: {
      listSessions: async () => [...persisted.keys()].map(id => ({ header: { id } })),
      readSession: async (sessionId: string) => {
        const live = sessions.find(candidate => String(candidate.id) === sessionId)
        if (live !== undefined) return { events: live.events }
        const stored = persisted.get(sessionId)
        if (stored === undefined) throw new Error(`no session ${sessionId}`)
        return { events: stored }
      },
    },
    commands: {
      register: (definition: CommandDefinition) => {
        commands.set(definition.name, definition)
        return () => {
          commands.delete(definition.name)
        }
      },
    },
    fs: {
      resolve: async (path: string, resolveOptions?: { cwd?: string }) => ({
        targetKey: [resolveOptions?.cwd ?? '', path].filter(part => part !== '').join('/'),
      }),
      writeText: async (
        target: { targetKey: string },
        content: string,
        _expected?: undefined,
        _signal?: undefined,
        policy?: LineageBridgePolicy,
      ) => {
        writes.push({ targetKey: target.targetKey, policy })
        if (options.failBridgeWrite !== undefined) throw options.failBridgeWrite
        // The sandbox admits a target only under a writable root: the policy's own root when the
        // writer resolved one, else the deployment's fallback root, and never under `read-only`.
        // With neither, this is a composition with no sandbox and the write is unrestricted.
        const writable = policy?.workspaceRoot ?? options.deploymentRoot
        if (policy?.mode === 'read-only') {
          throw new FsError(
            `cannot write "${target.targetKey}": file access denied under read-only mode`,
            'FS_SANDBOX_DENIED',
          )
        }
        if (writable !== undefined && !target.targetKey.startsWith(`${writable}/`)) {
          throw new FsError(
            `cannot write "${target.targetKey}": file access denied under workspace-write mode`,
            'FS_SANDBOX_DENIED',
          )
        }
        // An explicit fence wins over an admitted policy, so a case can model a root the backend
        // refuses for its own reasons (an unmounted workspace, a moved directory).
        if (options.fencedWorkspaces?.some(root => target.targetKey.startsWith(`${root}/`)) === true) {
          throw new FsError(
            `cannot write "${target.targetKey}": file access denied under workspace-write mode`,
            'FS_SANDBOX_DENIED',
          )
        }
        files.set(target.targetKey, content)
      },
    },
    workspaceRegistry: {
      list: () => workspaces.map(path => ({ path })),
    },
  }

  return {
    ctx: ctx as unknown as Context,
    services: ctx as unknown as StubHostServices,
    sessions,
    agents,
    files,
    logs,
    closedDomains,
    records,
    commands,
    attachments,
    storeCreatedSessions,
    writes,
    persisted,
    session: (id: string) => sessions.find(entry => String(entry.id) === id),
    persistSession: (id: string, events: LineageMessageEvent[]) => {
      persisted.set(id, events)
    },
    wipeRecords: () => {
      for (const store of records.values()) {
        for (const table of store.values()) table.clear()
      }
    },
    emitSessionEvent: async (sessionId: string, event: LineageMessageEvent) => {
      const session = { id: SessionId(sessionId) }
      for (const entry of [...listeners]) {
        if (entry.type !== 'session/event') continue
        await entry.listener(session, event)
      }
    },
    emitSessionCreated: announceSession,
    dispose: async () => {
      for (const disposer of disposers.reverse()) {
        const resolved = await Promise.resolve(disposer)
        if (typeof resolved === 'function') await resolved()
      }
    },
  }
}

/**
 * Read the text of a recorded session's first `user/message` event.
 * @param session - recorded session.
 * @returns the first text block, or undefined when the log holds no user message.
 */
export function firstUserText(session: RecordedSession | undefined): string | undefined {
  for (const event of session?.events ?? []) {
    if (event.type !== 'user/message') continue
    const content = (event.data as { content?: readonly { type: string; text?: string }[] }).content ?? []
    return content.find(block => block.type === 'text')?.text
  }
  return undefined
}

/**
 * Build the logged first message a quote-fork session holds, for a persisted corpus.
 * @param metadata - the lineage metadata the message carries.
 * @param time - Unix epoch milliseconds to stamp on the event.
 * @returns the `user/message` event the log holds after a quote-fork.
 */
export function loggedForkEvent(metadata: LineageMetadata, time: number): LineageMessageEvent {
  return {
    type: 'user/message',
    time,
    data: {
      id: `message-${String(time)}`,
      role: 'user',
      content: [{ type: 'text', text: formatLineageMetadata(metadata) }],
      source: { kind: 'user' },
    },
  }
}
