/**
 * Lineage registry: the storageDomain-backed index of quote-fork relationships.
 *
 * An index, not a source of truth. The truth lives in each quote-fork child's first message, so the
 * registry can be rebuilt from persisted sessions; a lost record costs a rebuild, never a tree.
 *
 * Invariants this module enforces on write: one parent per child (a strict forest, never a DAG), the
 * document root is the only document node and owns its own tree, and no edge closes a cycle.
 * @module src/lineage/registry
 */
import type { KvTable } from '@deepseek-ai/dsh-storage-domain'
import { defineDomain, domainTable, type Domain } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'
import { deriveForkEdge, lineageForkOf, type DerivedFork, type LineageMessageEvent, type LineageRootIdentity } from './edge.ts'
import { generateSnapshot, type Clock } from './snapshot.ts'
import { NodeId, RootDocumentId, type LineageEdge, type LineageNode, type LineageTree } from './types.ts'

/** storageDomain unit name of the lineage index. */
export const LINEAGE_DOMAIN_NAME = 'better_quotes_lineage'

export type { LineageRootIdentity } from './edge.ts'

/** Rejection of a write that would break the strict-forest invariants. */
export class LineageRegistryError extends Error {
  readonly code: 'second-parent' | 'cycle' | 'document-parent' | 'unknown-node'

  constructor(code: 'second-parent' | 'cycle' | 'document-parent' | 'unknown-node', message: string) {
    super(message)
    this.name = 'LineageRegistryError'
    this.code = code
  }
}

/**
 * Persisted-session scan the registry rebuilds through: `ctx.sessionQuery`, never the live-only
 * `ctx.sessions` list, because a restart must restore trees from sessions that are not running.
 */
export interface LineageSessionScan {
  listSessions(signal?: AbortSignal): Promise<readonly { readonly header: { readonly id: string } }[]>
  readSession(sessionId: string): Promise<{ readonly events: readonly LineageMessageEvent[] }>
}

/** Read and write access to the lineage index. */
export interface LineageRegistry {
  /**
   * Record one quote-fork relationship, idempotent by child session id.
   * @param edge - the relationship to store.
   * @param root - root identity of the tree; used when the edge creates the tree.
   * @returns resolution after the record is durable.
   * @throws {LineageRegistryError} when the child already has another parent or the edge closes a cycle.
   */
  recordFork(edge: LineageEdge, root?: LineageRootIdentity | undefined): Promise<void>
  /**
   * Read one tree.
   * @param rootDocumentId - tree key.
   * @returns the tree, or undefined when that document has no quote-fork.
   */
  treeOf(rootDocumentId: RootDocumentId): LineageTree | undefined
  /**
   * Read the quote-forks whose parent is one node.
   * @param nodeId - parent node id, in any tree.
   * @returns the matching edges in capture order.
   */
  childrenOf(nodeId: string): LineageEdge[]
  /**
   * Read the quote-fork one node was created by, for back navigation.
   * @param nodeId - the child session whose parent is wanted.
   * @returns the edge whose child is this node; undefined for a document root and for an unknown node.
   */
  parentOf(nodeId: string): LineageEdge | undefined
  /**
   * Enumerate every root document.
   * @returns the tree keys in ascending order.
   */
  roots(): RootDocumentId[]
  /**
   * Read every tree.
   * @returns the trees ordered by root id.
   */
  forest(): LineageTree[]
  /**
   * Mark one session node as deleted, keeping its quote and its place in the tree.
   * @param sessionId - the session whose node is retained as a tombstone.
   * @returns resolution after the record is durable.
   * @throws {LineageRegistryError} when no tree holds that session node.
   */
  tombstone(sessionId: string): Promise<void>
  /**
   * Rebuild the index from persisted session messages.
   *
   * A quote-fork's metadata is the truth, so a lost index costs a scan. Nodes already recorded stay:
   * tombstones belong to sessions that no longer exist, and pruning on an empty scan would erase
   * them.
   * @returns resolution after every scanned quote-fork is recorded.
   */
  rebuild(): Promise<void>
  /**
   * Derive the lineage snapshot of the current forest.
   * @returns YAML text; never written back anywhere.
   */
  exportSnapshot(): string
}

const documentAnchorSchema = z.object({
  exact: z.string(),
  prefix: z.string(),
  suffix: z.string(),
  offsetHint: z.number().int().min(0),
})
const sessionAnchorSchema = z.object({
  messageId: z.string(),
  seq: z.number().int().min(0),
  exact: z.string(),
  offsetHint: z.number().int().min(0),
})
const nodeIdSchema = z.custom<NodeId>(value => typeof value === 'string', 'a node id is a string')
const rootDocumentIdSchema = z.custom<RootDocumentId>(value => typeof value === 'string', 'a root document id is a string')
const translationQuoteSchema = z.object({
  translationId: z.string(),
  unitId: z.string(),
  unitTextHash: z.string(),
})
const nodeSchema = z.object({
  id: nodeIdSchema,
  kind: z.enum(['document', 'session']),
  title: z.string().optional(),
  tombstone: z.boolean().optional(),
})
const edgeSchema = z.object({
  childSessionId: z.string(),
  rootDocumentId: rootDocumentIdSchema,
  parentNode: z.object({ kind: z.enum(['document', 'session']), id: nodeIdSchema }),
  quote: z.string(),
  anchor: z.union([documentAnchorSchema, sessionAnchorSchema]),
  translation: translationQuoteSchema.optional(),
  stale: z.boolean().optional(),
  createdAt: z.string(),
})
const treeSchema = z.object({
  root: z.object({
    kind: z.literal('document'),
    id: rootDocumentIdSchema,
    path: z.string(),
    contentHash: z.string().optional(),
  }),
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
})

/** One lineage tree per root document; disposable derived records survive a corrupt row. */
export const LINEAGE_DOMAIN = defineDomain({
  name: LINEAGE_DOMAIN_NAME,
  version: 1,
  layout: 'single',
  invalidRecords: 'backup-and-skip',
  tables: {
    trees: domainTable<RootDocumentId, LineageTree>(treeSchema),
  },
})

/**
 * Host services the registry consumes: the medium it persists through, the effect that owns the
 * domain handle, and the persisted-session scan `rebuild` reads.
 */
export interface LineageRegistryHost {
  readonly storageDomain: {
    open(spec: typeof LINEAGE_DOMAIN): Promise<Domain<typeof LINEAGE_DOMAIN>>
  }
  readonly sessionQuery: LineageSessionScan
  effect(body: () => Promise<() => Promise<void>>, label?: string): unknown
}

/**
 * Open the lineage registry over its storageDomain unit.
 *
 * The domain handle is held and closed by a `ctx.effect`, so the plugin's fiber unload releases the
 * backend unit. A missing or unconfigured backend rejects the returned promise: an index that cannot
 * persist must fail loud, never run in memory only.
 * @param ctx - Host services providing `storageDomain`, `sessionQuery`, and `effect`.
 * @param clock - injected clock for snapshot generation.
 * @returns the opened registry.
 */
export async function openLineageRegistry(ctx: LineageRegistryHost, clock: Clock = () => new Date()): Promise<LineageRegistry> {
  let settle: { resolve(domain: Domain<typeof LINEAGE_DOMAIN>): void; reject(error: unknown): void } | undefined
  const opened = new Promise<Domain<typeof LINEAGE_DOMAIN>>((resolve, reject) => {
    settle = { resolve, reject }
  })
  ctx.effect(async () => {
    const domain = await ctx.storageDomain.open(LINEAGE_DOMAIN).catch((error: unknown) => {
      settle?.reject(error)
      throw error
    })
    settle?.resolve(domain)
    return () => domain.close()
  }, 'dsh-better-quotes: lineage registry')
  return new LineageRegistryImpl((await opened).table('trees'), clock, ctx.sessionQuery)
}

class LineageRegistryImpl implements LineageRegistry {
  constructor(
    private readonly table: KvTable<RootDocumentId, LineageTree>,
    private readonly clock: Clock,
    private readonly scan: LineageSessionScan,
  ) {}

  async recordFork(edge: LineageEdge, root?: LineageRootIdentity | undefined): Promise<void> {
    if (edge.parentNode.kind === 'document' && String(edge.parentNode.id) !== String(edge.rootDocumentId)) {
      throw new LineageRegistryError(
        'document-parent',
        `a document parent must be the root of its tree: ${String(edge.parentNode.id)} is not ${String(edge.rootDocumentId)}`,
      )
    }
    const existing = this.locateChild(edge.childSessionId)
    if (existing !== undefined) {
      if (String(existing.tree.root.id) !== String(edge.rootDocumentId)
        || existing.edge.parentNode.kind !== edge.parentNode.kind
        || String(existing.edge.parentNode.id) !== String(edge.parentNode.id)) {
        throw new LineageRegistryError(
          'second-parent',
          `session ${edge.childSessionId} already has parent ${existing.edge.parentNode.kind}:${String(existing.edge.parentNode.id)}`,
        )
      }
    }
    if (this.reaches(edge.parentNode.id, edge.childSessionId)) {
      throw new LineageRegistryError('cycle', `edge ${String(edge.parentNode.id)} -> ${edge.childSessionId} closes a cycle`)
    }
    const tree = this.table.get(edge.rootDocumentId) ?? createTree(edge, root)
    const next: LineageTree = {
      root: tree.root,
      nodes: withNodes(tree.nodes, edge),
      edges: [...tree.edges.filter(candidate => candidate.childSessionId !== edge.childSessionId), edge],
    }
    await this.table.put(edge.rootDocumentId, next)
  }

  treeOf(rootDocumentId: RootDocumentId): LineageTree | undefined {
    return this.table.get(rootDocumentId)
  }

  childrenOf(nodeId: string): LineageEdge[] {
    const edges: LineageEdge[] = []
    for (const [, tree] of this.table.entries()) {
      for (const edge of tree.edges) {
        if (String(edge.parentNode.id) === nodeId) edges.push(edge)
      }
    }
    return edges.sort((left, right) => compare(left.createdAt, right.createdAt) || compare(left.childSessionId, right.childSessionId))
  }

  roots(): RootDocumentId[] {
    return [...this.table.keys()].sort(compare)
  }

  forest(): LineageTree[] {
    return [...this.table.entries()]
      .sort(([left], [right]) => compare(String(left), String(right)))
      .map(([, tree]) => tree)
  }

  parentOf(nodeId: string): LineageEdge | undefined {
    return this.locateChild(nodeId)?.edge
  }

  async tombstone(sessionId: string): Promise<void> {
    const located = this.locateChild(sessionId)
    if (located === undefined) {
      throw new LineageRegistryError('unknown-node', `no lineage tree holds session ${sessionId}`)
    }
    const nodes = located.tree.nodes.map(node => (
      String(node.id) === sessionId ? { ...node, tombstone: true as const } : node
    ))
    await this.table.put(located.tree.root.id, {
      root: located.tree.root,
      nodes,
      edges: located.tree.edges,
    })
  }

  async rebuild(): Promise<void> {
    const records = await this.scan.listSessions()
    const forks: DerivedFork[] = []
    for (const record of records) {
      const sessionId = String(record.header.id)
      const snapshot = await this.scan.readSession(sessionId)
      const fork = lineageForkOf(snapshot.events)
      if (fork === undefined) continue
      forks.push(deriveForkEdge(fork.metadata, { childSessionId: sessionId, createdAt: fork.createdAt }))
    }
    // Scan order is a storage detail: record in child order so two scans of one corpus agree.
    forks.sort((left, right) => compare(left.edge.childSessionId, right.edge.childSessionId))
    for (const fork of forks) await this.recordFork(fork.edge, fork.root)
  }

  exportSnapshot(): string {
    return generateSnapshot(this.forest(), this.clock)
  }

  /** Find the edge whose child is this session, in any tree. */
  private locateChild(childSessionId: string): { tree: LineageTree; edge: LineageEdge } | undefined {
    for (const [, tree] of this.table.entries()) {
      const edge = tree.edges.find(candidate => candidate.childSessionId === childSessionId)
      if (edge !== undefined) return { tree, edge }
    }
    return undefined
  }

  /** Whether walking up from `from` reaches `target`, i.e. whether the new edge would close a cycle. */
  private reaches(from: NodeId, target: string): boolean {
    const visited = new Set<string>()
    let current = String(from)
    while (!visited.has(current)) {
      if (current === target) return true
      visited.add(current)
      const parent = this.locateChild(current)?.edge.parentNode
      if (parent === undefined) return false
      current = String(parent.id)
    }
    return false
  }
}

function createTree(edge: LineageEdge, root: LineageRootIdentity | undefined): LineageTree {
  return {
    root: {
      kind: 'document',
      id: edge.rootDocumentId,
      path: root?.path ?? String(edge.rootDocumentId),
      ...(root?.contentHash === undefined ? {} : { contentHash: root.contentHash }),
    },
    nodes: [],
    edges: [],
  }
}

/** Ensure the root node, the parent session node, and the child node all exist. */
function withNodes(nodes: readonly LineageNode[], edge: LineageEdge): LineageNode[] {
  const next = [...nodes]
  const ensure = (id: string, kind: LineageNode['kind']): void => {
    if (next.some(node => String(node.id) === id)) return
    next.push({ id: NodeId(id), kind })
  }
  ensure(String(edge.rootDocumentId), 'document')
  if (edge.parentNode.kind === 'session') ensure(String(edge.parentNode.id), 'session')
  ensure(edge.childSessionId, 'session')
  return next
}

function compare(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
