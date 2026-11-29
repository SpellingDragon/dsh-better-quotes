/**
 * The batch protocol: one message carries several `<translation_unit>` tags over their verbatim source
 * texts, and the answer is one JSON object keyed by unit id. Both directions tolerate what a model may
 * actually return, and both refuse what cannot be attributed to a unit.
 */
import { describe, expect, it } from 'vitest'
import {
  formatTranslationBatch,
  parseTranslationBatch,
  parseTranslationReply,
  type TranslationBatchUnitPlan,
} from '../src/lineage/translation.ts'

const BLOCK: TranslationBatchUnitPlan = {
  id: 'block-3',
  kind: 'block',
  sourceText: '{"looks":"like json"}\n\nand a blank line',
}

const UNITS: readonly TranslationBatchUnitPlan[] = [
  { id: 'page-52', kind: 'page', page: 52, sourceText: 'Page fifty-two body.' },
  BLOCK,
]

describe('translation batch message', () => {
  it('formats one tag per unit and parses the same ids back', () => {
    const text = formatTranslationBatch('tr-1', UNITS)

    expect(text).toBe([
      '<translation_batch version="1" id="tr-1">',
      '<translation_unit id="page-52" kind="page" page="52">',
      'Page fifty-two body.',
      '</translation_unit>',
      '<translation_unit id="block-3" kind="block">',
      '{"looks":"like json"}',
      '',
      'and a blank line',
      '</translation_unit>',
      '</translation_batch>',
    ].join('\n'))
    // The source text is never parsed: the answer is the translation id and the unit ids alone.
    expect(parseTranslationBatch(text)).toEqual({ translationId: 'tr-1', unitIds: ['page-52', 'block-3'] })
  })

  it('finds the batch inside a message that opens with something else', () => {
    const text = `a note before\n\n${formatTranslationBatch('tr-2', [BLOCK])}\n\na note after`

    expect(parseTranslationBatch(text)).toEqual({ translationId: 'tr-2', unitIds: ['block-3'] })
  })

  it('refuses a batch without a translation id', () => {
    const text = '<translation_batch version="1">\n<translation_unit id="page-1" kind="page">\nx\n</translation_unit>\n</translation_batch>'

    expect(parseTranslationBatch(text)).toBeUndefined()
  })

  it('refuses a batch without a unit', () => {
    expect(parseTranslationBatch('<translation_batch version="1" id="tr-1">\n</translation_batch>')).toBeUndefined()
    expect(parseTranslationBatch('<translation_batch version="1" id="tr-1">')).toBeUndefined()
    expect(parseTranslationBatch('no batch here')).toBeUndefined()
  })
})

describe('translation batch reply', () => {
  it('reads the JSON object out of a fenced reply with surrounding prose', () => {
    const text = 'Here are the translations:\n```json\n{"units":[{"id":"page-52","translation":"第五十二页。"},{"id":"block-3","translation":"第三段。"}]}\n```\n'

    expect(parseTranslationReply(text)).toEqual(new Map([
      ['page-52', '第五十二页。'],
      ['block-3', '第三段。'],
    ]))
  })

  it('returns only the units the reply actually carries', () => {
    const reply = parseTranslationReply('{"units":[{"id":"page-52","translation":"第五十二页。"}]}')

    expect(reply?.get('page-52')).toBe('第五十二页。')
    expect(reply?.has('block-3')).toBe(false)
  })

  it('keeps the last translation when one id repeats', () => {
    expect(parseTranslationReply('{"units":[{"id":"page-1","translation":"旧"},{"id":"page-1","translation":"新"}]}'))
      .toEqual(new Map([['page-1', '新']]))
  })

  it('skips entries without an id or a translation', () => {
    const text = '{"units":["not an object",{"id":"page-1"},{"translation":"没有 id"},{"id":"page-2","translation":"第二页"}]}'

    expect(parseTranslationReply(text)).toEqual(new Map([['page-2', '第二页']]))
  })

  it('refuses a reply that names no usable unit', () => {
    expect(parseTranslationReply('the model answered in prose')).toBeUndefined()
    expect(parseTranslationReply('{"units":[{"id":"page-1"}]}')).toBeUndefined()
    expect(parseTranslationReply('{"units":[]}')).toBeUndefined()
    expect(parseTranslationReply('{"units":{"id":"page-1","translation":"x"}}')).toBeUndefined()
    expect(parseTranslationReply('{"units":[{"id":"page-1","translation":"x"}')).toBeUndefined()
    expect(parseTranslationReply('{"other":[{"id":"page-1","translation":"x"}]}')).toBeUndefined()
  })
})
