/**
 * Lineage snapshot: the derived, read-only YAML export of a lineage forest.
 *
 * The snapshot is not a source of truth and not a session projection: it is regenerated from the
 * registry on demand, written nowhere, and its loss costs nothing. Output is deterministic for a
 * given forest and clock — nodes sort by id, edges by capture instant then target — so two exports of
 * the same registry are byte identical.
 * @module src/lineage/snapshot
 */
import { stringify } from 'yaml'
import type { LineageDocumentTree, LineageEdge, LineageNode, LineageSnapshot, LineageTree } from './types.ts'

/** Reads the instant a derived document stamps its `generatedAt`. */
export type Clock = () => Date

/**
 * Project lineage trees into the document form shared by the snapshot (YAML) and the bridge (JSON).
 * @param forest - trees as the registry holds them, in any order.
 * @returns the same trees with deterministic ordering and the derived `from`/`to` edge fields.
 */
export function toDocumentForest(forest: readonly LineageTree[]): LineageDocumentTree[] {
  return [...forest]
    .sort((left, right) => compare(String(left.root.id), String(right.root.id)))
    .map(tree => ({
      root: {
        kind: 'document' as const,
        path: tree.root.path,
        ...(tree.root.contentHash === undefined ? {} : { contentHash: tree.root.contentHash }),
      },
      nodes: [...tree.nodes].sort((left, right) => compare(String(left.id), String(right.id))).map(documentNode),
      edges: [...tree.edges].sort(compareEdges).map(documentEdge),
    }))
}

/**
 * Generate the lineage snapshot document.
 * @param forest - trees as the registry holds them.
 * @param clock - injected clock; the only source of `generatedAt`.
 * @returns YAML text whose parse yields a version 1 snapshot.
 */
export function generateSnapshot(forest: readonly LineageTree[], clock: Clock): string {
  const snapshot: LineageSnapshot = {
    version: 1,
    generatedAt: clock().toISOString(),
    forest: toDocumentForest(forest),
  }
  return stringify(snapshot, { lineWidth: 0 })
}

function documentNode(node: LineageNode): LineageDocumentTree['nodes'][number] {
  return {
    id: String(node.id),
    kind: node.kind,
    ...(node.title === undefined ? {} : { title: node.title }),
    ...(node.tombstone === undefined ? {} : { tombstone: node.tombstone }),
  }
}

function documentEdge(edge: LineageEdge): LineageDocumentTree['edges'][number] {
  return {
    from: String(edge.parentNode.id),
    to: edge.childSessionId,
    quote: edge.quote,
    anchor: { ...edge.anchor },
    ...(edge.translation === undefined ? {} : { translation: { ...edge.translation } }),
    ...(edge.stale === undefined ? {} : { stale: edge.stale }),
  }
}

function compareEdges(left: LineageEdge, right: LineageEdge): number {
  return compare(left.createdAt, right.createdAt) || compare(left.childSessionId, right.childSessionId)
}

function compare(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
