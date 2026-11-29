/** The lineage tree's translation rows: derived children of the document root. */
import { describe, expect, it } from 'vitest'
import { lineageTree, type TranslationTreeEntry } from '../src/client/panel/lineage-tree.ts'
import { bridgeView } from '../src/client/lineage-bridge.ts'
import type { LineageBridge } from '../src/lineage/types.ts'
import { NodeId, RootDocumentId } from '../src/lineage/types.ts'

const ROOT = RootDocumentId('/book.pdf')

const TRANSLATION: TranslationTreeEntry = {
  translationId: 'tr-abcd1234',
  language: 'zh',
  title: '译文 · 中文',
  state: 'translating',
  ready: 52,
  total: 733,
}

/** One bridge over the root, with the given quote-fork children beside the translation rows. */
function readsOf(children: readonly { readonly to: string; readonly quote: string }[]): ReturnType<typeof bridgeView> {
  const bridge: LineageBridge = {
    version: 1,
    generatedAt: '2026-11-22T00:00:00.000Z',
    forest: [{
      root: { kind: 'document', path: '/book.pdf' },
      nodes: [
        { id: '/book.pdf', kind: 'document' },
        ...children.map(child => ({ id: child.to, kind: 'session' as const, title: child.to })),
      ],
      edges: children.map(child => ({
        from: '/book.pdf',
        to: child.to,
        quote: child.quote,
        anchor: { exact: child.quote, prefix: '', suffix: '', offsetHint: 0 },
      })),
    }],
  }
  return bridgeView(bridge)
}

describe('lineageTree translations', () => {
  it('lists a translation node under the document root with its progress', () => {
    const result = lineageTree({
      rootDocumentId: ROOT,
      currentNodeId: String(ROOT),
      context: 'document',
      reads: readsOf([]),
      translations: [TRANSLATION],
    })

    const row = result.nodes.find(node => node.kind === 'translation')
    expect(row).toMatchObject({
      id: NodeId('tr-abcd1234'),
      title: '译文 · 中文',
      depth: 1,
      translationBadge: '52/733',
      openable: true,
      tombstone: false,
    })
    // The translation sits with the document's other children, ahead of the quote-fork rows.
    expect(result.nodes.map(node => node.kind)).toEqual(['document', 'translation'])
  })

  it('does not add the engine session as a tree node', () => {
    const result = lineageTree({
      rootDocumentId: ROOT,
      currentNodeId: String(ROOT),
      context: 'document',
      reads: readsOf([]),
      translations: [TRANSLATION],
    })

    // The engine session is audit only; no bridge edge records it, so no row names it.
    expect(result.nodes.some(node => node.id === 'engine-1')).toBe(false)
    expect(result.nodes.some(node => node.kind === 'session')).toBe(false)
  })

  it('marks the open translation as current and hides it from a session-context tree', () => {
    const current = lineageTree({
      rootDocumentId: ROOT,
      currentNodeId: 'tr-abcd1234',
      context: 'document',
      reads: readsOf([]),
      translations: [TRANSLATION],
    })
    expect(current.nodes.find(node => node.kind === 'translation')?.current).toBe(true)

    const session = lineageTree({
      rootDocumentId: ROOT,
      currentNodeId: 'child-1',
      context: 'session',
      reads: readsOf([{ to: 'child-1', quote: 'fragment' }]),
      translations: [TRANSLATION],
    })
    expect(session.nodes.some(node => node.kind === 'translation')).toBe(false)
  })
})
