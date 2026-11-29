/** Batch packing for the auto-fill queue: which missing units one round sends, and in what order. */
import { describe, expect, it } from 'vitest'
import {
  packTranslationBatches,
  type TranslationPackingInput,
  type TranslationQueueUnit,
} from '../src/client/reading/translation-queue.ts'

/** One unit of a document plan; a case overrides only the field it is about. */
function unit(id: string, overrides: Partial<TranslationQueueUnit> = {}): TranslationQueueUnit {
  return { id, status: 'missing', sourceLength: 10, ...overrides }
}

/** The limits the reading view schedules with; a case narrows what it exercises. */
const BASE: Omit<TranslationPackingInput, 'units'> = {
  visiblePage: undefined,
  inFlight: [],
  attempts: new Map(),
  freeSlots: 2,
  maxUnitsPerBatch: 6,
  maxCharsPerBatch: 4000,
  maxAttempts: 3,
  paused: false,
}

/** Pack one round. */
function pack(
  units: readonly TranslationQueueUnit[],
  overrides: Partial<TranslationPackingInput> = {},
): readonly (readonly string[])[] {
  return packTranslationBatches({ ...BASE, units, ...overrides }).map(plan => plan.unitIds)
}

/** A PDF plan: `pages` names each unit's page in document order. */
function pdf(pages: readonly number[], prefix = 'block'): readonly TranslationQueueUnit[] {
  return pages.map((page, index) => unit(`${prefix}-${index + 1}`, { page }))
}

describe('packing the missing units', () => {
  it('packs adjacent missing units into one batch', () => {
    expect(pack([unit('a'), unit('b'), unit('c')])).toEqual([['a', 'b', 'c']])
  })

  it('ends a batch at a unit the index already has', () => {
    const units = [unit('a'), unit('b', { status: 'ready' }), unit('c'), unit('d')]

    // The settled unit is not re-asked and does not bridge the two runs around it.
    expect(pack(units)).toEqual([['a'], ['c', 'd']])
  })

  it('splits a run at the unit limit', () => {
    const units = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8'].map(id => unit(id))

    expect(pack(units, { maxUnitsPerBatch: 3, freeSlots: 3 }))
      .toEqual([['u1', 'u2', 'u3'], ['u4', 'u5', 'u6'], ['u7', 'u8']])
  })

  it('stops a batch at the character budget', () => {
    const units = ['a', 'b', 'c', 'd', 'e'].map(id => unit(id, { sourceLength: 1500 }))

    // Two 1500-character units fit in 4000; a third does not, so it opens the next batch.
    expect(pack(units)).toEqual([['a', 'b'], ['c', 'd']])
  })

  it('gives a unit larger than the budget a batch of its own', () => {
    const units = [unit('big', { sourceLength: 5000 }), unit('small')]

    expect(pack(units)).toEqual([['big'], ['small']])
  })
})

describe('bounded batches', () => {
  it('sends no more batches than the free slots', () => {
    const units = [unit('a'), unit('b', { status: 'ready' }), unit('c'), unit('d', { status: 'ready' }), unit('e')]

    expect(pack(units, { freeSlots: 1 })).toEqual([['a']])
    expect(pack(units, { freeSlots: 2 })).toEqual([['a'], ['c']])
  })

  it('never packs past the limits it is given', () => {
    const units = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9', 'u10', 'u11', 'u12']
      .map(id => unit(id, { sourceLength: 700 }))

    const batches = pack(units, { maxUnitsPerBatch: 6, maxCharsPerBatch: 4000, freeSlots: 3 })

    // 700 characters fit five per batch, which is inside both limits and smaller than the unit cap.
    expect(batches).toEqual([
      ['u1', 'u2', 'u3', 'u4', 'u5'],
      ['u6', 'u7', 'u8', 'u9', 'u10'],
      ['u11', 'u12'],
    ])
    for (const batch of batches) expect(batch.length).toBeLessThanOrEqual(6)
  })

  it('skips the units a request already covers', () => {
    const units = [unit('a'), unit('b'), unit('c'), unit('d')]

    expect(pack(units, { inFlight: ['b', 'c'] })).toEqual([['a'], ['d']])
  })

  it('skips a unit that spent every attempt', () => {
    const units = [unit('a'), unit('b'), unit('c')]

    expect(pack(units, { attempts: new Map([['b', 3]]), maxAttempts: 3 })).toEqual([['a'], ['c']])
  })

  it('packs nothing while no slot is free', () => {
    expect(pack([unit('a'), unit('b')], { freeSlots: 0 })).toEqual([])
  })
})

describe('priority', () => {
  it('packs the batch holding the visible page first', () => {
    const units = pdf([1, 1, 2, 2, 3, 3])

    // The reader is on page 2: its units lead, even though the document starts on page 1.
    expect(pack(units, { visiblePage: 2, maxUnitsPerBatch: 2, freeSlots: 1 })).toEqual([['block-3', 'block-4']])
  })

  it('packs the pages after the visible one before the pages before it', () => {
    const units = pdf([1, 1, 2, 2, 3, 3])

    expect(pack(units, { visiblePage: 2, maxUnitsPerBatch: 2, freeSlots: 3 })).toEqual([
      ['block-3', 'block-4'],
      ['block-5', 'block-6'],
      ['block-1', 'block-2'],
    ])
  })

  it('starts a long run at the visible page instead of the document start', () => {
    const units = pdf([1, 1, 2, 2, 3, 3, 4, 4])

    expect(pack(units, { visiblePage: 3, maxUnitsPerBatch: 2, freeSlots: 2 })).toEqual([
      ['block-5', 'block-6'],
      ['block-7', 'block-8'],
    ])
  })

  it('keeps document order for a text document', () => {
    const units = ['a', 'b', 'c', 'd'].map(id => unit(id))

    expect(pack(units, { maxUnitsPerBatch: 2 })).toEqual([['a', 'b'], ['c', 'd']])
  })

  it('keeps document order when the reader is on no page', () => {
    const units = pdf([3, 3, 1, 1])

    expect(pack(units, { maxUnitsPerBatch: 2 })).toEqual([['block-1', 'block-2'], ['block-3', 'block-4']])
  })
})

describe('pause', () => {
  it('packs nothing while auto-fill is paused', () => {
    expect(pack([unit('a'), unit('b')], { paused: true })).toEqual([])
  })

  it('packs the units still missing once it resumes', () => {
    const units = [unit('a'), unit('b', { status: 'ready' }), unit('c')]

    expect(pack(units, { paused: true })).toEqual([])
    expect(pack(units, { paused: false })).toEqual([['a'], ['c']])
  })
})
