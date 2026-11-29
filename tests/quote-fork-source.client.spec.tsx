// @vitest-environment jsdom
/** The transcript card of a quote-fork's source, and the rule that finds its envelope. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { formatLineageMetadata, formatQuoteForkMessage } from '../src/lineage/metadata.ts'
import type { LineageMetadata } from '../src/lineage/types.ts'
import { createQuoteForkSourceRule, QUOTE_FORK_RULE_ID } from '../src/client/quote-fork-rule.ts'
import { QuoteForkSource, type QuoteForkSourceProps } from '../src/client/QuoteForkSource.tsx'
import { translate } from './interaction-fixture.client.ts'

afterEach(() => { cleanup() })

const metadata: LineageMetadata = {
  source: { kind: 'document', documentPath: '/notes.md', contentHash: 'hash' },
  anchor: { exact: 'beta', prefix: 'Some ', suffix: ' gamma', offsetHint: 12 },
  parentChain: [{ kind: 'document', id: '/notes.md' }],
  quote: 'beta',
}

function mount(source: LineageMetadata['source'] = metadata.source) {
  const props = {
    node: { id: QUOTE_FORK_RULE_ID, data: { ...metadata, source } },
    openDocument: vi.fn(),
    openSession: vi.fn(),
    t: translate,
  } as unknown as QuoteForkSourceProps
  return { ...render(<QuoteForkSource {...props} />), props }
}

/** Rule queries read caller Facts; the lineage envelope depends on none of them. */
const context = { read: () => undefined }

describe('QuoteForkSource', () => {
  it('renders the quote fork source card with the fragment quote and a source link', () => {
    const ui = mount()

    expect(ui.getByText('beta')).toBeDefined()
    fireEvent.click(ui.getByText(translate('quoteFork.sourceDocument', { path: 'notes.md' })))

    expect(ui.props.openDocument).toHaveBeenCalledWith('/notes.md')
    expect(ui.props.openSession).not.toHaveBeenCalled()
  })

  it('leaves ordinary user text unchanged when no quote fork envelope is present', () => {
    const rule = createQuoteForkSourceRule(translate)

    expect(rule.match('just a normal message', 0, context)).toBeUndefined()
    expect(rule.match('<quoted_messages>[]</quoted_messages>', 0, context)).toBeUndefined()

    const envelope = formatLineageMetadata(metadata)
    const match = rule.match(`prefix\n\n${envelope}\n\nquestion`, 0, context)
    expect(match?.id).toBe(QUOTE_FORK_RULE_ID)
    expect(match?.data).toEqual(metadata)
  })

  it('covers the protocol preamble and fragment with the card on a child first message', () => {
    const rule = createQuoteForkSourceRule(translate)
    const first = formatQuoteForkMessage(metadata, 'why?')

    const match = rule.match(first, 0, context)

    // The envelope, the preamble, and the duplicated fragment become one card; the question stays.
    expect(match?.start).toBe(0)
    expect(first.slice(match?.end ?? 0).trim()).toBe('why?')
  })

  it('keeps user text written before the preamble outside the card', () => {
    const rule = createQuoteForkSourceRule(translate)
    const first = formatQuoteForkMessage(metadata)
    const text = `note\n\n${first}`

    const match = rule.match(text, 0, context)

    expect(match?.start).toBe('note\n\n'.length)
    expect(text.slice(0, match?.start)).toBe('note\n\n')
  })
})
