// @vitest-environment jsdom
/** The source pin: a quote-fork child's fragment and document origin, in either chrome. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import type { LineageBridge, LineageDocumentTree } from '../src/lineage/types.ts'
import { bridgeView } from '../src/client/lineage-bridge.ts'
import { sourcePinOf } from '../src/client/selection/source-pin-model.ts'
import { SourcePin, type SourcePinProps } from '../src/client/selection/SourcePin.tsx'
import { translate } from './interaction-fixture.client.ts'

afterEach(() => { cleanup() })

/** One tree whose edges quote from the document root, or from a message of one session. */
function tree(edges: LineageDocumentTree['edges'], nodes: LineageDocumentTree['nodes'] = []): LineageDocumentTree {
  return {
    root: { kind: 'document', path: '/notes.md', contentHash: 'hash' },
    nodes: [{ id: '/notes.md', kind: 'document' }, ...nodes],
    edges,
  }
}

const anchor = { exact: 'beta', prefix: 'Some ', suffix: ' gamma', offsetHint: 12 }

function readsOf(...forest: LineageDocumentTree[]) {
  const bridge: LineageBridge = { version: 1, generatedAt: '2026-01-01T00:00:00.000Z', forest }
  return bridgeView(bridge)
}

function mount(sessionId: string, reads: ReturnType<typeof readsOf>, variant: SourcePinProps['variant'] = 'compact') {
  const props = {
    variant,
    sessionId,
    sourcePin: (id: string) => sourcePinOf(reads, id),
    openDocument: vi.fn(),
    locateSource: vi.fn(),
    openSession: vi.fn(),
    t: translate,
  } as SourcePinProps
  return { ...render(<SourcePin {...props} />), props }
}

describe('SourcePin', () => {
  it('pins a one-line fragment title beside the source document in the compact header', () => {
    const reads = readsOf(tree([{ from: '/notes.md', to: 'child-1', quote: 'beta', anchor }]))
    const ui = mount('child-1', reads)

    // The compact header keeps the fragment as a one-line title beside the document; the full quote
    // stays in the child's first message card.
    expect(ui.getByText('notes.md')).toBeDefined()
    expect(ui.getByText('beta')).toBeDefined()
    expect(ui.container.querySelector('.bq-sourcepin-excerpt')?.getAttribute('title')).toBe('beta')

    fireEvent.click(ui.getByText('notes.md'))
    fireEvent.click(ui.getByText(translate('lineage.locate')))

    expect(ui.props.openDocument).toHaveBeenCalledWith('/notes.md')
    expect(ui.props.locateSource).toHaveBeenCalledWith('child-1')
    expect(ui.props.openSession).not.toHaveBeenCalled()
  })

  it('renders no source pin for a session that is not a quote fork child', () => {
    const reads = readsOf(tree([{ from: '/notes.md', to: 'child-1', quote: 'beta', anchor }]))
    const ui = mount('plain-session', reads)

    expect(ui.container.querySelector('[data-source-pin]')).toBeNull()
    expect(ui.props.openDocument).not.toHaveBeenCalled()
    expect(ui.props.locateSource).not.toHaveBeenCalled()
  })

  it('carries the same fragment, origin, and locate gesture in the embedded banner', () => {
    const reads = readsOf(tree([{ from: '/notes.md', to: 'child-1', quote: 'beta', anchor }]))
    const ui = mount('child-1', reads, 'banner')

    expect(ui.container.querySelector('[data-source-pin="banner"]')).not.toBeNull()
    expect(ui.getByText('beta')).toBeDefined()
    fireEvent.click(ui.getByText(translate('lineage.locate')))

    expect(ui.props.locateSource).toHaveBeenCalledWith('child-1')
  })

  it('keeps the origin and stale state but offers no locate when the anchor no longer locates', () => {
    const reads = readsOf(tree([{ from: '/notes.md', to: 'child-1', quote: 'beta', anchor, stale: true }]))
    const ui = mount('child-1', reads)

    expect(ui.getByText('beta')).toBeDefined()
    expect(ui.queryByText(translate('lineage.locate'))).toBeNull()
    expect(ui.getByText(translate('lineage.stale'))).toBeDefined()

    fireEvent.click(ui.getByText('notes.md'))
    expect(ui.props.openDocument).toHaveBeenCalledWith('/notes.md')
  })

  it('returns to the quoting session when the fragment came from a session message', () => {
    const reads = readsOf(tree(
      [{ from: 'parent-1', to: 'child-2', quote: 'beta', anchor }],
      [{ id: 'parent-1', kind: 'session', title: 'parent' }],
    ))
    const ui = mount('child-2', reads)

    fireEvent.click(ui.getByText(translate('lineage.back')))

    expect(ui.props.openSession).toHaveBeenCalledWith('parent-1')
    expect(ui.props.openDocument).not.toHaveBeenCalled()
  })
})
