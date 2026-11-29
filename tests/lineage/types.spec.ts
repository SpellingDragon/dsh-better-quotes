/** Shared lineage vocabulary: brand constructors, discriminant guards, and the frozen transport constants. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  isLineageAnchor,
  isLineageSource,
  NodeId,
  RootDocumentId,
} from '../../src/lineage/types.ts'
import {
  LINEAGE_ANALYSIS_TOOLS,
  LINEAGE_ANALYZE_COMMAND,
  LINEAGE_BRIDGE_FILE,
} from '../../src/lineage/transport.ts'

describe('lineage types', () => {
  it('brands root document and node ids', () => {
    const root = RootDocumentId('/docs/notes.md')
    const node = NodeId('session-1')
    expect(root).toBe('/docs/notes.md')
    expect(node).toBe('session-1')
    expect(typeof root).toBe('string')
    expect(typeof node).toBe('string')
  })

  it('rejects unknown source kind', () => {
    expect(isLineageSource({ kind: 'document', documentPath: '/docs/a.md', contentHash: 'abc' })).toBe(true)
    expect(isLineageSource({ kind: 'session', sessionId: 's-1', messageId: 'm-1', seq: 3 })).toBe(true)
    expect(isLineageSource({ kind: 'wiki', documentPath: '/docs/a.md', contentHash: 'abc' })).toBe(false)
    expect(isLineageSource({ kind: 'document', documentPath: '/docs/a.md' })).toBe(false)
    expect(isLineageSource('document')).toBe(false)
    expect(isLineageSource(undefined)).toBe(false)
  })

  it('narrows anchors by their locator fields', () => {
    expect(isLineageAnchor({ exact: 'bold', prefix: 'a ', suffix: ' b', offsetHint: 2 })).toBe(true)
    expect(isLineageAnchor({ messageId: 'm-1', seq: 1, exact: 'bold', offsetHint: 0 })).toBe(true)
    expect(isLineageAnchor({ exact: 'bold', prefix: 'a ' })).toBe(false)
  })

  it('transport constants are browser safe and shared', () => {
    expect(LINEAGE_BRIDGE_FILE).toBe('.better-quotes/lineage.json')
    expect(LINEAGE_ANALYZE_COMMAND).toBe('lineage-analyze')
    expect([...LINEAGE_ANALYSIS_TOOLS]).toEqual(['lineage_list_sessions', 'lineage_read_session'])
    const source = readFileSync(new URL('../../src/lineage/transport.ts', import.meta.url), 'utf8')
    expect(source).not.toMatch(/^\s*import\s/mu)
    expect(source).not.toMatch(/node:/u)
  })
})
