/**
 * Shared browser reader for the lineage bridge: pages the Host-written JSON document into one parsed
 * forest and answers the lineage read questions locally.
 *
 * One reader for both client domains, owned by neither. The bridge is a derivative of the Host
 * lineage registry, never a second source of truth: a deleted copy is rewritten on the next registry
 * change, a workspace whose Host has written no bridge yet reads as the empty forest, and any other
 * failed read reports that failure rather than an empty forest.
 * @module src/client/lineage-bridge
 */
import type { WorkspaceFileRange, WorkspaceFileText } from '@deepseek-ai/dsh-api-workspace-files/types'
import { createSnapshotStore, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { LINEAGE_BRIDGE_FILE } from '../lineage/transport.ts'
import {
  isLineageAnchor,
  isTranslationQuote,
  NodeId,
  RootDocumentId,
  type LineageBridge,
  type LineageDocumentEdge,
  type LineageDocumentNode,
  type LineageDocumentTree,
  type LineageEdge,
  type LineageTree,
  type NodeKind,
} from '../lineage/types.ts'

/** Largest number of pages one read may request before the document counts as too large. */
export const LINEAGE_BRIDGE_MAX_PAGES = 64

/** Largest number of characters one read may accumulate before the document counts as too large. */
export const LINEAGE_BRIDGE_MAX_CHARS = 8 * 1024 * 1024

/**
 * Remote failure code a workspace-file read reports for a target that does not exist. The Host
 * raises it with `RemoteError('workspace-file/not-found', …)`; this reader matches the code, never
 * the message.
 */
const REMOTE_NOT_FOUND = 'workspace-file/not-found'

/**
 * The document a workspace with no bridge reads as: version 1 and no trees, which is a forest with no
 * quote-fork yet rather than a failure. `generatedAt` is empty because no Host pass produced it.
 * @returns a fresh empty document, so a caller's tree list is never shared with another read.
 */
function emptyBridge(): LineageBridge {
  return { version: 1, generatedAt: '', forest: [] }
}

/** One transport failure, kept with its own code so a workspace with no bridge differs from a corrupt one. */
export interface LineageBridgeReadFailure {
  readonly code: string
  readonly message: string
}

/** What one workspace-file read resolves to: a page, or the transport failure it returned. */
export type LineageBridgeReadResult =
  | { readonly ok: true; readonly value: WorkspaceFileText }
  | { readonly ok: false; readonly error: LineageBridgeReadFailure }

/**
 * The page reader this module consumes, with `ctx.remote.workspaceFiles.read` already bound as its
 * implementation. The module always asks by line offset and never by limit.
 */
export type LineageBridgeRead = (
  sessionId: SessionId,
  path: string,
  range: WorkspaceFileRange,
  signal?: AbortSignal,
) => Promise<LineageBridgeReadResult>

/** Why a bridge read produced no document. */
export type LineageBridgeFailureCode = 'read-failed' | 'too-large' | 'version-drift' | 'unreadable' | 'aborted'

/**
 * Failure of one bridge read. A `read-failed` carries the transport failure's own code in `remote`,
 * so a caller can report what the Remote said instead of a generic message.
 */
export class LineageBridgeReadError extends Error {
  readonly code: LineageBridgeFailureCode
  readonly remote: LineageBridgeReadFailure | undefined

  /**
   * @param code - which failure this is.
   * @param message - diagnostic naming the file and the failing step.
   * @param options - standard error options plus the transport failure this read passed through.
   */
  constructor(code: LineageBridgeFailureCode, message: string, options?: { cause?: unknown; remote?: LineageBridgeReadFailure }) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'LineageBridgeReadError'
    this.code = code
    this.remote = options?.remote
  }
}

/**
 * Read the lineage bridge of one session's workspace root.
 *
 * Pages run from line 1 to the file's last line and join with `\n`, so the assembled text is the file
 * the Host wrote. The first page's version is the baseline: a later page reporting another version
 * means the Host rewrote the file mid-read, and the pair must not be spliced. Nothing is published
 * until the whole document parses as a version 1 bridge. A first page that reports no such file is
 * the empty forest: the Host writes the bridge when a session makes its workspace writable, so a
 * workspace with no bridge yet has no quote-fork either.
 * @param read - page reader, normally `ctx.remote.workspaceFiles.read` bound.
 * @param sessionId - session whose workspace root holds the bridge.
 * @param signal - caller cancellation; an aborted read rejects without a document.
 * @returns the parsed bridge, or the empty forest when the workspace holds no bridge.
 * @throws {LineageBridgeReadError} when the read fails, drifts, exceeds a cap, or is unreadable.
 */
export async function loadLineageBridge(
  read: LineageBridgeRead,
  sessionId: SessionId,
  signal?: AbortSignal,
): Promise<LineageBridge> {
  const pages: string[] = []
  let baseline: string | undefined
  let offset = 1
  let chars = 0
  for (let page = 1; ; page += 1) {
    if (cancelled(signal)) throw aborted()
    if (page > LINEAGE_BRIDGE_MAX_PAGES) {
      throw new LineageBridgeReadError(
        'too-large',
        `${LINEAGE_BRIDGE_FILE} needs more than ${LINEAGE_BRIDGE_MAX_PAGES} pages`,
      )
    }
    const result = await read(sessionId, LINEAGE_BRIDGE_FILE, { offset }, signal)
    // A cancellation that arrived while this page was in flight wins over the page, including the last
    // one: a cancelled read rejects without a document even when the answer is already in hand.
    if (cancelled(signal)) throw aborted()
    if (!result.ok) {
      // No file before any page arrived: the Host never wrote a bridge here, so there is no lineage
      // to report. A page that vanishes after the first one is a mid-read change, not an empty forest.
      if (pages.length === 0 && result.error.code === REMOTE_NOT_FOUND) return emptyBridge()
      throw new LineageBridgeReadError(
        'read-failed',
        `cannot read ${LINEAGE_BRIDGE_FILE}: ${result.error.message}`,
        { remote: result.error },
      )
    }
    const chunk = result.value
    if (baseline === undefined) baseline = chunk.version
    else if (chunk.version !== baseline) {
      throw new LineageBridgeReadError(
        'version-drift',
        `${LINEAGE_BRIDGE_FILE} changed while it was read at page ${page}`,
      )
    }
    pages.push(chunk.text)
    chars += chunk.text.length
    if (chars > LINEAGE_BRIDGE_MAX_CHARS) {
      throw new LineageBridgeReadError(
        'too-large',
        `${LINEAGE_BRIDGE_FILE} exceeds ${LINEAGE_BRIDGE_MAX_CHARS} characters`,
      )
    }
    if (chunk.eof) break
    if (chunk.lines === 0) {
      throw new LineageBridgeReadError(
        'read-failed',
        `${LINEAGE_BRIDGE_FILE} returned an empty page before the last line`,
      )
    }
    offset = chunk.offset + chunk.lines
  }
  return parseBridge(pages.join('\n'))
}

/** One quote-fork edge as the bridge carries it: the registry edge without `createdAt`, which the bridge omits. */
export type LineageBridgeEdge = Omit<LineageEdge, 'createdAt'>

/** One tree as the bridge view exposes it: registry nodes and root, bridge edges. */
export type LineageBridgeTree = Omit<LineageTree, 'edges'> & { readonly edges: readonly LineageBridgeEdge[] }

/** The lineage read questions, answered over one parsed bridge without a Host call. */
export interface LineageBridgeView {
  /**
   * Read one tree.
   * @param rootDocumentId - tree key.
   * @returns the tree, or undefined when that document has no quote-fork.
   */
  treeOf(rootDocumentId: RootDocumentId): LineageBridgeTree | undefined
  /**
   * Read the quote-forks whose parent is one node.
   * @param nodeId - parent node id, in any tree.
   * @returns the matching edges in the order the Host wrote them: capture instant, then child order.
   */
  childrenOf(nodeId: string): readonly LineageBridgeEdge[]
  /**
   * Read the quote-fork one node was created by, for back navigation.
   * @param nodeId - the child session whose parent is wanted.
   * @returns the edge whose child is this node; undefined for a document root and an unknown node.
   */
  parentOf(nodeId: string): LineageBridgeEdge | undefined
  /**
   * Enumerate every root document.
   * @returns the tree keys in ascending order.
   */
  roots(): readonly RootDocumentId[]
  /**
   * Read every tree.
   * @returns the trees ordered by root id.
   */
  forest(): readonly LineageBridgeTree[]
}

/**
 * Build the local read face over one parsed bridge.
 *
 * The trees and their edges are bound once, so every read is a map lookup and repeated calls return
 * the same values in the same order. Edges keep the order the Host wrote them in, which is already
 * capture instant then child session id; the bridge carries no `createdAt` to re-sort by.
 * @param bridge - parsed bridge document.
 * @returns the read face over its forest.
 */
export function bridgeView(bridge: LineageBridge): LineageBridgeView {
  const trees = bridge.forest
    .map(tree => bridgeTree(tree))
    .sort((left, right) => compare(String(left.root.id), String(right.root.id)))
  const byRoot = new Map<string, LineageBridgeTree>()
  const children = new Map<string, LineageBridgeEdge[]>()
  const parents = new Map<string, LineageBridgeEdge>()
  for (const tree of trees) {
    byRoot.set(String(tree.root.id), tree)
    for (const edge of tree.edges) {
      const siblings = children.get(String(edge.parentNode.id))
      if (siblings === undefined) children.set(String(edge.parentNode.id), [edge])
      else siblings.push(edge)
      parents.set(edge.childSessionId, edge)
    }
  }
  const roots = trees.map(tree => tree.root.id)
  return {
    treeOf: rootDocumentId => byRoot.get(String(rootDocumentId)),
    childrenOf: nodeId => children.get(nodeId) ?? [],
    parentOf: nodeId => parents.get(nodeId),
    roots: () => roots,
    forest: () => trees,
  }
}

/** Invalidation source the bridge re-reads on: one notification per candidate lineage change. */
export interface LineageBridgeChangeSource {
  /**
   * Subscribe to invalidations.
   * @param listener - invalidation callback.
   * @returns unsubscribe function.
   */
  subscribe(listener: () => void): () => void
}

/** What the bridge source reads, and which session surface tells it the lineage may have moved. */
export interface LineageBridgeSourceDeps {
  /** Page reader, normally `ctx.remote.workspaceFiles.read` bound. */
  readonly read: LineageBridgeRead
  /** Session whose workspace root holds the bridge. */
  readonly sessionId: SessionId
  /** Session-surface invalidations; every notification asks for a fresh complete read. */
  readonly changes: LineageBridgeChangeSource
}

/** Published bridge state: the last complete read, or the failure that replaced it. */
export interface LineageBridgeState {
  /** The last complete read; absent before the first read commits and after a failure. */
  readonly view: LineageBridgeView | undefined
  /** The failure that replaced the last view; absent while reads succeed. */
  readonly failure: LineageBridgeReadError | undefined
}

/** One shared bridge reader: reads on demand, re-reads on session changes, publishes only complete reads. */
export interface LineageBridgeSource {
  /** Current state; a superseded or aborted read never reaches it. */
  readonly state: ObservableSnapshot<LineageBridgeState>
  /**
   * Read now, coalescing with a read already in flight.
   * @returns completion of the read this call asked for.
   */
  reload(): Promise<void>
  /** Stop re-reading and drop the read in flight. */
  dispose(): void
}

/**
 * Create a bridge source over one session's workspace root.
 *
 * Reads are single-flight: a notification arriving during a read asks for one more read after it,
 * so a burst of session events costs two reads rather than one per event. A failure publishes no
 * view, because a stale forest answering for a rewritten file is worse than a reported failure.
 * @param deps - reader, session, and invalidation source.
 * @returns the source; dispose it to release the subscription.
 */
export function createLineageBridgeSource(deps: LineageBridgeSourceDeps): LineageBridgeSource {
  const store = createSnapshotStore<LineageBridgeState>({ view: undefined, failure: undefined })
  let active: AbortController | undefined
  let current: Promise<void> | undefined
  let queued = false
  let disposed = false

  const readOnce = async (): Promise<void> => {
    const controller = new AbortController()
    active = controller
    try {
      const bridge = await loadLineageBridge(deps.read, deps.sessionId, controller.signal)
      if (!controller.signal.aborted) store.set({ view: bridgeView(bridge), failure: undefined })
    } catch (cause) {
      if (!controller.signal.aborted) store.set({ view: undefined, failure: readFailure(cause) })
    } finally {
      if (active === controller) active = undefined
    }
  }

  const drain = async (): Promise<void> => {
    try {
      while (queued && !disposed) {
        queued = false
        await readOnce()
      }
    } finally {
      current = undefined
    }
  }

  const reload = (): Promise<void> => {
    if (disposed) return Promise.resolve()
    queued = true
    current ??= drain()
    return current
  }

  const unsubscribe = deps.changes.subscribe(() => {
    void reload()
  })
  void reload()

  return {
    state: store,
    reload,
    dispose: () => {
      if (disposed) return
      disposed = true
      queued = false
      unsubscribe()
      active?.abort()
    },
  }
}

function aborted(): LineageBridgeReadError {
  return new LineageBridgeReadError('aborted', `reading ${LINEAGE_BRIDGE_FILE} was cancelled`)
}

function cancelled(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true
}

function readFailure(cause: unknown): LineageBridgeReadError {
  if (cause instanceof LineageBridgeReadError) return cause
  const message = cause instanceof Error ? cause.message : String(cause)
  return new LineageBridgeReadError('read-failed', `cannot read ${LINEAGE_BRIDGE_FILE}: ${message}`, { cause })
}

function parseBridge(text: string): LineageBridge {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (cause) {
    throw unreadable(`${LINEAGE_BRIDGE_FILE} is not JSON`, cause)
  }
  if (!isRecord(parsed) || parsed.version !== 1) throw unreadable(`${LINEAGE_BRIDGE_FILE} is not a version 1 document`)
  if (typeof parsed.generatedAt !== 'string' || !Array.isArray(parsed.forest)) {
    throw unreadable(`${LINEAGE_BRIDGE_FILE} carries no generatedAt or forest`)
  }
  return { version: 1, generatedAt: parsed.generatedAt, forest: parsed.forest.map(tree => documentTree(tree)) }
}

function documentTree(value: unknown): LineageDocumentTree {
  if (!isRecord(value) || !isRecord(value.root)) throw unreadable('a bridge tree has no root')
  const root = value.root
  if (root.kind !== 'document' || typeof root.path !== 'string') {
    throw unreadable('a bridge tree root is not a document with a path')
  }
  if (root.contentHash !== undefined && typeof root.contentHash !== 'string') {
    throw unreadable('a bridge tree root has a non-string contentHash')
  }
  if (!Array.isArray(value.nodes) || !Array.isArray(value.edges)) {
    throw unreadable('a bridge tree carries no nodes or edges')
  }
  return {
    root: { kind: 'document', path: root.path, ...(root.contentHash === undefined ? {} : { contentHash: root.contentHash }) },
    nodes: value.nodes.map((node: unknown) => documentNode(node)),
    edges: value.edges.map((edge: unknown) => documentEdge(edge)),
  }
}

function documentNode(value: unknown): LineageDocumentNode {
  if (!isRecord(value) || typeof value.id !== 'string' || !isNodeKind(value.kind)) {
    throw unreadable('a bridge node has no string id or no known kind')
  }
  if (value.title !== undefined && typeof value.title !== 'string') throw unreadable('a bridge node has a non-string title')
  if (value.tombstone !== undefined && typeof value.tombstone !== 'boolean') {
    throw unreadable('a bridge node has a non-boolean tombstone')
  }
  return {
    id: value.id,
    kind: value.kind,
    ...(value.title === undefined ? {} : { title: value.title }),
    ...(value.tombstone === undefined ? {} : { tombstone: value.tombstone }),
  }
}

function documentEdge(value: unknown): LineageDocumentEdge {
  if (!isRecord(value) || typeof value.from !== 'string' || typeof value.to !== 'string' || typeof value.quote !== 'string') {
    throw unreadable('a bridge edge has no string from, to, or quote')
  }
  if (!isLineageAnchor(value.anchor)) throw unreadable('a bridge edge carries no readable anchor')
  const translation = value.translation
  if (translation !== undefined && !isTranslationQuote(translation)) {
    throw unreadable('a bridge edge carries an unreadable translation marker')
  }
  if (value.stale !== undefined && typeof value.stale !== 'boolean') {
    throw unreadable('a bridge edge has a non-boolean stale')
  }
  return {
    from: value.from,
    to: value.to,
    quote: value.quote,
    anchor: value.anchor,
    ...(translation === undefined ? {} : { translation }),
    ...(value.stale === undefined ? {} : { stale: value.stale }),
  }
}

function bridgeTree(tree: LineageDocumentTree): LineageBridgeTree {
  const rootDocumentId = RootDocumentId(tree.root.path)
  return {
    root: {
      kind: 'document',
      id: rootDocumentId,
      path: tree.root.path,
      ...(tree.root.contentHash === undefined ? {} : { contentHash: tree.root.contentHash }),
    },
    nodes: tree.nodes.map(node => ({
      id: NodeId(node.id),
      kind: node.kind,
      ...(node.title === undefined ? {} : { title: node.title }),
      ...(node.tombstone === undefined ? {} : { tombstone: node.tombstone }),
    })),
    edges: tree.edges.map(edge => ({
      childSessionId: edge.to,
      rootDocumentId,
      parentNode: { kind: parentKind(tree, edge.from), id: NodeId(edge.from) },
      quote: edge.quote,
      anchor: edge.anchor,
      ...(edge.translation === undefined ? {} : { translation: edge.translation }),
      ...(edge.stale === undefined ? {} : { stale: edge.stale }),
    })),
  }
}

/**
 * The kind of one parent node.
 *
 * The registry lists every parent node of its edges and keeps the document root as its only document
 * node, so a node missing from the list is a session unless it is the root the bridge names.
 */
function parentKind(tree: LineageDocumentTree, id: string): NodeKind {
  const node = tree.nodes.find(candidate => candidate.id === id)
  if (node !== undefined) return node.kind
  return id === tree.root.path ? 'document' : 'session'
}

function unreadable(message: string, cause?: unknown): LineageBridgeReadError {
  return new LineageBridgeReadError('unreadable', message, { cause })
}

function isNodeKind(value: unknown): value is NodeKind {
  return value === 'document' || value === 'session'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function compare(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
