// @vitest-environment jsdom
/**
 * The translated text document as one column of paragraphs: units in document order, each untranslated
 * unit shown in its own source text, and an in-place replacement that keeps the paragraphs already on
 * screen; a page document draws its translation in place over its page cards instead.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { TranslatedPages, type TranslatedUnit } from '../src/client/reading/TranslatedPages.tsx'
import type { TranslationUnitMeta } from '../src/lineage/translation.ts'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { translate } from './interaction-fixture.client.ts'

afterEach(() => { cleanup() })

/** One planned unit of a document with no page geometry. */
function meta(id: string, status: TranslationUnitMeta['status']): TranslationUnitMeta {
  return {
    id,
    sourceHash: `source-${id}`,
    kind: 'block',
    sourceOffset: 0,
    sourceLength: 10,
    status,
    ...(status === 'ready' ? { textHash: `translated-${id}` } : {}),
  }
}

function ready(id: string, text: string): TranslatedUnit {
  return { meta: meta(id, 'ready'), text }
}

function waiting(id: string, status: 'missing' | 'failed' = 'missing'): TranslatedUnit {
  return { meta: meta(id, status), text: undefined }
}

/** The source passage a waiting unit shows, keyed by unit; an unlisted unit has no source metadata. */
const SOURCE: Readonly<Record<string, string>> = {
  'block-2': '第二段原文。',
  'block-3': '第三段原文。',
  'block-4': '第四段原文。',
  'block-5': '第五段原文。',
}

/** The source text the panel resolves for one unit. */
function sourceOf(unit: TranslationUnitMeta): string | undefined {
  return SOURCE[unit.id]
}

/** The paragraphs still waiting, in document order. */
function pending(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.bq-translation-pending')]
}

describe('TranslatedPages', () => {
  it('renders the document\'s paragraph units in order, as one column', () => {
    const ui = render(
      <TranslatedPages
        units={[ready('block-1', '第一段译文。'), ready('block-2', '第二段译文。'), ready('block-3', '第三段译文。')]}
        t={translate}
      />,
    )

    expect(ui.container.querySelector('[data-bq-translation-flow]')).not.toBeNull()
    const paragraphs = [...ui.container.querySelectorAll<HTMLElement>('.bq-translation-paragraph')]
    expect(paragraphs.map(paragraph => paragraph.getAttribute('data-bq-unit')))
      .toEqual(['block-1', 'block-2', 'block-3'])
    expect(paragraphs.map(paragraph => paragraph.textContent))
      .toEqual(['第一段译文。', '第二段译文。', '第三段译文。'])
    expect(paragraphs.map(paragraph => paragraph.getAttribute('data-bq-kind'))).toEqual(['block', 'block', 'block'])
    // No page structure exists in this column: the page cards of a page document never come through here.
    expect(ui.container.querySelector('.bq-translation-page, .bq-translation-folio')).toBeNull()
  })

  it('shows each waiting unit in its own paragraph of source text', () => {
    const ui = render(
      <TranslatedPages
        units={[
          waiting('block-2'),
          waiting('block-3'),
          waiting('block-4'),
          ready('block-5', '第五段译文。'),
        ]}
        sourceText={sourceOf}
        t={translate}
      />,
    )

    const shown = pending(ui.container)
    // Three units are three paragraphs, not one merged line: each keeps the reader's place in the passage.
    expect(shown).toHaveLength(3)
    expect(shown.map(paragraph => paragraph.textContent))
      .toEqual(['第二段原文。', '第三段原文。', '第四段原文。'])
    expect(shown.map(paragraph => paragraph.getAttribute('data-bq-pending-units')))
      .toEqual(['block-2', 'block-3', 'block-4'])
    expect(shown.map(paragraph => paragraph.getAttribute('data-bq-status')))
      .toEqual(['pending', 'pending', 'pending'])
    // The mark is generated content from an attribute, never a text node of the column.
    // Only the run's first paragraph carries the word; repeating it on every line would turn a long
    // untranslated stretch into chrome. The dim tone and left rule keep the rest marked.
    expect(shown.map(paragraph => paragraph.getAttribute('data-bq-pending-mark')))
      .toEqual([interactionZh['translation.pendingMark'], null, null])
    expect(ui.container.textContent).not.toContain(interactionZh['translation.pendingMark'])
    // Visible source text is what the accessibility tree reads; the name only stands in for blank text.
    expect(shown[0]?.hasAttribute('aria-label')).toBe(false)
  })

  it('marks each failed unit as failed and keeps its source readable', () => {
    const ui = render(
      <TranslatedPages units={[waiting('block-4', 'failed'), waiting('block-5', 'failed')]} sourceText={sourceOf} t={translate} />,
    )

    const shown = pending(ui.container)
    expect(shown).toHaveLength(2)
    expect(shown.map(paragraph => paragraph.getAttribute('data-bq-status'))).toEqual(['failed', 'failed'])
    expect(shown.map(paragraph => paragraph.textContent)).toEqual(['第四段原文。', '第五段原文。'])
    expect(shown[0]?.getAttribute('data-bq-pending-mark')).toBe(interactionZh['translation.failedMark'])
  })

  it('replaces a waiting paragraph in place without remounting the translated ones', () => {
    const ui = render(
      <TranslatedPages
        units={[ready('block-1', '第一段译文。'), waiting('block-2'), waiting('block-3')]}
        sourceText={sourceOf}
        t={translate}
      />,
    )
    const anchored = ui.container.querySelector('[data-bq-unit="block-1"]')
    const replaced = ui.container.querySelector('[data-bq-pending-units="block-2"]')
    expect(anchored).not.toBeNull()
    expect(replaced?.textContent).toBe('第二段原文。')

    // One batch arrives: the first waiting unit becomes a translated paragraph in the DOM node that
    // showed its source text, while the paragraph already on screen keeps its node (and therefore the
    // reader's scroll position).
    ui.rerender(
      <TranslatedPages
        units={[ready('block-1', '第一段译文。'), ready('block-2', '第二段译文。'), waiting('block-3')]}
        sourceText={sourceOf}
        t={translate}
      />,
    )

    expect(ui.container.querySelector('[data-bq-unit="block-1"]')).toBe(anchored)
    expect(ui.container.querySelector('[data-bq-unit="block-2"]')).toBe(replaced)
    expect(ui.container.querySelector('[data-bq-unit="block-2"]')?.textContent).toBe('第二段译文。')
    expect(ui.container.querySelector('[data-bq-pending-units="block-2"]')).toBeNull()
    expect(pending(ui.container).map(paragraph => paragraph.getAttribute('data-bq-pending-units')))
      .toEqual(['block-3'])
  })

  it('renders waiting source text that is not a quotable translation unit', () => {
    const ui = render(
      <TranslatedPages
        units={[
          ready('block-1', '第一段译文。'),
          waiting('block-2'),
          waiting('block-3', 'failed'),
          ready('block-4', '第四段译文。'),
        ]}
        sourceText={sourceOf}
        t={translate}
      />,
    )

    // The source passage is what the reader sees while the batch is out...
    expect(ui.container.textContent).toBe('第一段译文。第二段原文。第三段原文。第四段译文。')
    // ... but only translated paragraphs carry the unit anchor a fragment quote is measured in, so a
    // selection made in waiting source text names no quotable unit.
    expect([...ui.container.querySelectorAll('[data-bq-unit]')].map(unit => unit.getAttribute('data-bq-unit')))
      .toEqual(['block-1', 'block-4'])
    for (const paragraph of pending(ui.container)) expect(paragraph.hasAttribute('data-bq-unit')).toBe(false)
    expect(ui.container.textContent).not.toContain(interactionZh['translation.pendingUnit'])
    expect(ui.container.textContent).not.toContain(interactionZh['translation.failedUnit'])
  })

  it('falls back to an empty named placeholder without source text', () => {
    const ui = render(
      <TranslatedPages units={[waiting('block-2')]} t={translate} />,
    )

    const shown = pending(ui.container)
    expect(shown).toHaveLength(1)
    expect(shown[0]?.textContent).toBe('')
    expect(shown[0]?.getAttribute('role')).toBe('note')
    expect(shown[0]?.getAttribute('aria-label')).toBe(
      `${interactionZh['translation.blockLabel'].replace('{index}', '1')} · ${interactionZh['translation.pendingUnit']}`,
    )
    expect(shown[0]?.getAttribute('data-bq-status')).toBe('pending')
    expect(shown[0]?.hasAttribute('data-bq-unit')).toBe(false)
  })
})
