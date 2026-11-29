// @vitest-environment jsdom
/**
 * The translated document body: ready paragraphs, and a named empty placeholder for a waiting unit whose
 * caller resolves no source text. A caller that does resolve one gets the source passage in the waiting
 * paragraph instead — `translation-flow.client.spec.tsx` covers that path.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { TranslatedPages, type TranslatedUnit } from '../src/client/reading/TranslatedPages.tsx'
import type { TranslationUnitMeta } from '../src/lineage/translation.ts'
import { translate } from './interaction-fixture.client.ts'

afterEach(() => { cleanup() })

const READY_1: TranslationUnitMeta = {
  id: 'block-1', sourceHash: 'a1', kind: 'block',
  sourceOffset: 40, sourceLength: 900, status: 'ready', textHash: 'b2',
}
const MISSING_2: TranslationUnitMeta = {
  id: 'block-2', sourceHash: 'a2', kind: 'block',
  sourceOffset: 940, sourceLength: 800, status: 'missing',
}
const FAILED_3: TranslationUnitMeta = {
  id: 'block-3', sourceHash: 'a3', kind: 'block',
  sourceOffset: 1740, sourceLength: 700, status: 'failed',
}
const BLOCK_2: TranslationUnitMeta = {
  id: 'block-2', sourceHash: 'a4', kind: 'block',
  sourceOffset: 130, sourceLength: 120, status: 'missing',
}

const PAGE_52_TRANSLATION = 'BPE 是 GPT、Llama、Mistral 等现代 LLM 使用的主流分词算法。'
const SOURCE_SNIPPET = 'BPE is the dominant tokenization algorithm'

function units(): readonly TranslatedUnit[] {
  return [
    { meta: READY_1, text: PAGE_52_TRANSLATION },
    { meta: MISSING_2, text: undefined },
  ]
}

describe('TranslatedPages', () => {
  it('renders a translated paragraph and a placeholder instead of a chat', () => {
    const ui = render(<TranslatedPages units={units()} t={translate} />)

    const ready = ui.container.querySelector('[data-bq-unit="block-1"]')
    expect(ready?.getAttribute('data-bq-kind')).toBe('block')
    expect(ready?.textContent).toBe(PAGE_52_TRANSLATION)

    const pending = ui.container.querySelector('[data-bq-pending-units]')
    expect(pending?.getAttribute('data-bq-pending-units')).toBe('block-2')
    expect(pending?.getAttribute('data-bq-status')).toBe('pending')
    expect(pending?.getAttribute('aria-label')).toBe(
      `${interactionZh['translation.blockLabel'].replace('{index}', '2')} · ${interactionZh['translation.pendingUnit']}`,
    )
    expect(pending?.textContent).toBe('')
  })

  it('names a failed unit as failed without writing it into the column', () => {
    const ui = render(
      <TranslatedPages units={[{ meta: FAILED_3, text: undefined }]} t={translate} />,
    )

    const failed = ui.container.querySelector('[data-bq-pending-units]')
    expect(failed?.getAttribute('data-bq-status')).toBe('failed')
    expect(failed?.getAttribute('aria-label')).toContain(interactionZh['translation.failedUnit'])
    expect(failed?.textContent).toBe('')
  })

  it('writes no text into a waiting unit the caller resolves no source for', () => {
    const ui = render(<TranslatedPages units={units()} t={translate} />)

    expect(ui.container.textContent).not.toContain(SOURCE_SNIPPET)
    // Placeholder labels are attributes the stylesheet and the accessibility tree read, so a waiting
    // paragraph with no source text contributes nothing to the projection.
    expect(ui.container.textContent?.trim()).toBe(PAGE_52_TRANSLATION)
  })

  it('names a block unit of a text document by its ordinal', () => {
    const ui = render(
      <TranslatedPages units={[{ meta: BLOCK_2, text: undefined }]} t={translate} />,
    )

    const pending = ui.container.querySelector('[data-bq-pending-units]')
    // A unit of no page takes the block ordinal its document order gives it.
    expect(pending?.getAttribute('aria-label')).toBe(
      `${interactionZh['translation.blockLabel'].replace('{index}', '1')} · ${interactionZh['translation.pendingUnit']}`,
    )
    expect(pending?.hasAttribute('data-bq-page')).toBe(false)
  })
})
