// @vitest-environment jsdom
/** The in-place layer: patches over each line rectangle, fitted text inside the block, and marked fallbacks. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { InPlaceLayer, placedUnit, type InPlaceUnit } from '../src/client/reading/InPlaceLayer.tsx'
import { observeTranslationSelection } from '../src/client/selection/observe-translation-selection.ts'
import { defaultAdvance, layoutInSlots, FIT_FLOOR, type SlotLine } from '../src/client/reading/inplace-fit.ts'
import { installInteractionStyles } from '../src/client/styles.interaction.ts'
import type { UnitBlock } from '../src/client/pdf/page-blocks.ts'
import { translate } from './interaction-fixture.client.ts'

afterEach(() => {
  cleanup()
  document.getElementById('dsh-better-quotes-interaction-styles')?.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** One CSS rule's body, read from the installed stylesheet. */
function ruleOf(selector: string): string {
  const dispose = installInteractionStyles()
  const css = document.getElementById('dsh-better-quotes-interaction-styles')?.textContent ?? ''
  dispose()
  return new RegExp(`${selector.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ''
}

/** What one face paints one character with, in em: the width it advances, and the ink above and below the baseline. */
interface FaceGlyph {
  readonly advance: number
  readonly ascent: number
  readonly descent: number
  readonly left?: number
  readonly right?: number
}

/** The font box of one face, in em: what the browser centres in a line box before any glyph is drawn. */
interface FaceBox {
  /** Distance from the baseline to the top of the face's font box. */
  readonly ascent: number
  /** Depth from the baseline to the bottom of the face's font box. */
  readonly descent: number
}

/** What one face answers with: the font box a line box centres, and the glyphs the face paints inside it. */
interface FaceSpec {
  /** The face's font box, in em. */
  readonly box: FaceBox
  /** The face's answers, in em, by the text it is asked about: a number is a bare advance. */
  readonly glyphs: Readonly<Record<string, number | FaceGlyph>>
}

/** Advances the page's faces answer with, in em, by the family the line is set in. */
type FaceAdvances = Readonly<Record<string, FaceSpec>>

/** Ink, in em, a text face paints a character it gives only an advance for: inside its own em. */
const TEXT_INK_ASCENT = 0.75
const TEXT_INK_DESCENT = 0.25

/** The font box, in em, of a face no spec gives a box for: a text face's ascender and descender. */
const TEXT_FONT_BOX: FaceBox = { ascent: 0.891, descent: 0.216 }

/** What the page's faces answer while `withFaces` runs; after it, the page answers as a plain text face. */
let measuredFaces: FaceAdvances = {}

/** The faces these specs set words in: a display face that paints outside its em, and two text faces. */
const FACES: FaceAdvances = {
  // The display face the review found cut: its W advances 1.885 em, paints ink 1.875 em above the baseline and
  // 0.5 em below it, and reaches the top and the bottom of its own font box.
  Zapfino: {
    box: { ascent: 1.875, descent: 0.5 },
    glyphs: {
      W: { advance: 1.885, ascent: 1.875, descent: 0.5 },
      // Measured as a run, two of them take 4.2 em apiece — wider than the two advances the fitter added up.
      WW: { advance: 4.2, ascent: 1.875, descent: 0.5 },
    },
  },
  // A body serif beside it: the same W at the em, with ink that stays inside the font box the browser centres.
  'Source Serif': { box: TEXT_FONT_BOX, glyphs: { W: { advance: 1, ascent: 0.7, descent: 0.2 } } },
  // A text face at the em: its mark is ink shorter than the line, inside a font box taller than the line.
  'Times New Roman': { box: TEXT_FONT_BOX, glyphs: { '@': { advance: 1, ascent: 0.72, descent: 0.19 } } },
}

/**
 * Run a block with the page's faces answering the box they paint.
 *
 * jsdom has no canvas, so the faces are stood up here: every character takes the advance and the ink `faces`
 * gives it in the face the layer asks about, over the font box that face declares, and the em the fitter
 * reserves for the rest. The base size a face is measured at is read from the font the layer sets, so a face
 * answers in em whatever size it is asked at — the layer centres that box in the line and stands the baseline
 * on the box's ascent before any ink is placed.
 * @param faces - per face, the advance and ink it paints and the font box it is centred by, in em.
 * @param run - what to assert while the faces answer the measurements.
 * @returns whatever `run` returns.
 */
function withFaces<T>(faces: FaceAdvances, run: () => T): T {
  const previous = measuredFaces
  measuredFaces = faces
  const context = {
    font: '',
    measureText(this: { font: string }, text: string): {
      readonly width: number
      readonly fontBoundingBoxAscent: number
      readonly fontBoundingBoxDescent: number
      readonly actualBoundingBoxAscent: number
      readonly actualBoundingBoxDescent: number
      readonly actualBoundingBoxLeft: number
      readonly actualBoundingBoxRight: number
    } {
      const size = Number(/^([\d.]+)px /.exec(this.font)?.[1] ?? '0')
      // A canvas hands the family back the way it read it: the value set here as it stands, or quoted.
      const family = (/^[\d.]+px (.*)$/.exec(this.font)?.[1] ?? '').replace(/^"(.*)"$/, '$1')
      const face = measuredFaces[family]
      const glyph = face?.glyphs[text]
      const painted = typeof glyph === 'object' ? glyph : undefined
      const box = face?.box ?? TEXT_FONT_BOX
      return {
        width: (painted?.advance ?? (typeof glyph === 'number' ? glyph : defaultAdvance(text))) * size,
        fontBoundingBoxAscent: box.ascent * size,
        fontBoundingBoxDescent: box.descent * size,
        actualBoundingBoxAscent: (painted?.ascent ?? TEXT_INK_ASCENT) * size,
        actualBoundingBoxDescent: (painted?.descent ?? TEXT_INK_DESCENT) * size,
        actualBoundingBoxLeft: (painted?.left ?? 0) * size,
        actualBoundingBoxRight: (painted?.right
          ?? (painted?.advance ?? (typeof glyph === 'number' ? glyph : defaultAdvance(text)))) * size,
      }
    },
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as unknown as CanvasRenderingContext2D)
  // A page that cannot name a 2D context is a page the layer cannot measure in, which is what jsdom is until
  // the faces above stand in for it.
  vi.stubGlobal('CanvasRenderingContext2D', class {})
  try {
    return run()
  } finally {
    measuredFaces = previous
  }
}

const BLOCK: UnitBlock = {
  rect: { x: 10, y: 100, width: 120, height: 40 },
  lines: [
    { rect: { x: 10, y: 100, width: 120, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 0, end: 2 },
    { rect: { x: 10, y: 120, width: 90, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 2, end: 3 },
  ],
}

/** A paragraph pair printed in two faces: a heading in a display serif, its body in a text serif. */
const TITLED: UnitBlock = {
  rect: { x: 10, y: 100, width: 200, height: 60 },
  lines: [
    { rect: { x: 10, y: 100, width: 200, height: 26 }, fontSize: 12, fontFamily: 'Cormorant Garamond', start: 0, end: 4 },
    { rect: { x: 10, y: 134, width: 200, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 5, end: 9 },
  ],
}

/** The lines of BLOCK as the fitter sees them. */
const SLOTS: readonly SlotLine[] = BLOCK.lines.map(line => ({ width: line.rect.width, fontSize: line.fontSize }))

/** Marks this spec pours that may not open a Chinese line: sentence marks, closing brackets and quotes. */
const CLOSING = '，。、：；！？）］｝〉》」』】〕”’'

/**
 * One line box of a block, set in one face at the 8 a line is set at.
 * @param face - the family the extraction names for the line; empty for a line it names none for.
 * @param width - width of the box, in page-space units.
 * @param height - height of the box, in page-space units.
 * @returns the block holding that one line.
 */
function boxed(face: string, width: number, height: number): UnitBlock {
  return {
    rect: { x: 10, y: 100, width, height },
    lines: [{ rect: { x: 10, y: 100, width, height }, fontSize: 8, fontFamily: face, start: 0, end: 1 }],
  }
}

const blocks = (block: UnitBlock | undefined = BLOCK): ReadonlyMap<string, UnitBlock> =>
  block === undefined ? new Map() : new Map([['page-1-block-1', block]])

describe('in-place render', () => {
  it('fit: wide Latin and unnamed glyphs refuse a page without measurable canvas', () => {
    vi.stubGlobal('CanvasRenderingContext2D', class {})
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'WWWW' }, boxed('Source Serif', 32, 20)))
      .toBeUndefined()
  })

  it('fit: wide Latin and unnamed glyphs refuse a throwing canvas context', async () => {
    vi.stubGlobal('CanvasRenderingContext2D', class {})
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      set font(_value: string) { throw new Error('font assignment rejected') },
      measureText() { throw new Error('measurement rejected') },
    } as unknown as CanvasRenderingContext2D)
    vi.resetModules()
    const { placedUnit: measure } = await import('../src/client/reading/InPlaceLayer.tsx')
    expect(measure({ id: 'page-1-block-1', status: 'ready', text: '译' }, boxed('serif', 20, 20)))
      .toBeUndefined()
  })

  it('fit: wide Latin and unnamed glyphs refuse a throwing canvas getContext', async () => {
    vi.stubGlobal('CanvasRenderingContext2D', class {})
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('getContext rejected')
    })
    vi.resetModules()
    const { placedUnit: measure } = await import('../src/client/reading/InPlaceLayer.tsx')
    expect(measure({ id: 'page-1-block-1', status: 'ready', text: '译' }, boxed('serif', 20, 20)))
      .toBeUndefined()
  })

  it('cover: one patch per original line, and the translation set in those line boxes', () => {
    const ui = render(
      <InPlaceLayer
        units={[{ id: 'page-1-block-1', status: 'ready', text: '第一段' }]}
        blocks={blocks()}
        scale={2}
        t={translate}
      />,
    )
    const block = ui.container.querySelector<HTMLElement>('[data-bq-inplace-block="page-1-block-1"]')
    expect(block?.getAttribute('data-bq-rect')).toBe('10,100,120,40')
    // The drawn block sits at its box on the page card, scaled with it.
    expect([block?.style.left, block?.style.top, block?.style.width, block?.style.height])
      .toEqual(['20px', '200px', '240px', '80px'])
    const patches = [...(block?.querySelectorAll('[data-bq-inplace-patch]') ?? [])] as HTMLElement[]
    // Each original line is covered by its own patch, at its own rectangle, scaled to the page card.
    expect(patches.length).toBe(2)
    expect(patches.map(patch => [patch.style.left, patch.style.top, patch.style.width, patch.style.height]))
      .toEqual([['0px', '0px', '240px', '40px'], ['0px', '40px', '180px', '40px']])
    expect(patches.map(patch => patch.style.boxShadow)).toEqual(['', ''])
    const seam = block?.querySelector<HTMLElement>('[data-bq-inplace-seam]')
    // The seam covers the device row the two boxes meet in whole, reaching proven ground on both sides.
    expect([seam?.style.left, seam?.style.top, seam?.style.width, seam?.style.height])
      .toEqual(['0px', '38px', '180px', '4px'])
    expect(seam?.style.background).toBe('var(--bq-pdf-paper)')
    // The translation is set inside the line boxes, at those lines' type size.
    const line = block?.querySelector<HTMLElement>('.bq-inplace-line')
    expect([line?.style.left, line?.style.top, line?.style.width, line?.style.height, line?.style.fontSize])
      .toEqual(['0px', '0px', '240px', '40px', '16px'])
    expect([...(block?.querySelectorAll('.bq-inplace-line') ?? [])].map(element => element.textContent))
      .toEqual(['第一', '段'])
    // The patch is the page's paper under the words, and paints nothing of its own.
    expect(ruleOf('.bq-inplace-patch')).toMatch(/background: var\(--bq-pdf-paper\)/)
    // The layer's page-sized box lets pointers through, so a kept paragraph's original words stay
    // selectable under it; the drawn line itself takes the pointer.
    expect(ruleOf('.bq-inplace-layer')).toMatch(/pointer-events: none/)
    expect(ruleOf('.bq-inplace-line')).toMatch(/pointer-events: auto/)
    expect(ui.container.textContent).toBe('第一段')
  })

  it('cover: a lone classified rectangle paints no rim outside its edges', () => {
    const line: UnitBlock['lines'][number] = {
      rect: { x: 17.06, y: 18.77, width: 100.25, height: 20 },
      fontSize: 8,
      fontFamily: 'Source Serif',
      start: 0,
      end: 1,
    }
    const ui = render(
      <InPlaceLayer
        units={[{ id: 'page-1-block-1', status: 'ready', text: '译' }]}
        blocks={blocks({ rect: line.rect, lines: [line] })}
        scale={1}
        t={translate}
      />,
    )
    const block = ui.container.querySelector<HTMLElement>('[data-bq-inplace-block="page-1-block-1"]')
    const patch = block?.querySelector<HTMLElement>('[data-bq-inplace-patch]')
    expect(block?.style.left).toBe('17.06px')
    expect([patch?.style.left, patch?.style.top, patch?.style.width, patch?.style.height])
      .toEqual(['0px', '0px', '100.25px', '20px'])
    expect(patch?.style.boxShadow).toBe('')
    expect(block?.querySelectorAll('[data-bq-inplace-seam]')).toHaveLength(0)
  })

  it('cover: a seam joins same-color rows that meet within the tolerance, over their shared span', () => {
    const first: UnitBlock['lines'][number] = {
      rect: { x: 10, y: 100, width: 120, height: 20 },
      fontSize: 8,
      fontFamily: 'Source Serif',
      start: 0,
      end: 1,
      background: 'rgb(245, 240, 225)',
    }
    const blockWith = (second: UnitBlock['lines'][number]): UnitBlock => ({
      rect: {
        x: 10,
        y: 100,
        width: Math.max(130, second.rect.x + second.rect.width) - 10,
        height: Math.max(120, second.rect.y + second.rect.height) - 100,
      },
      lines: [first, second],
    })
    const layer = (second: UnitBlock['lines'][number], at = 1) => (
      <InPlaceLayer
        units={[{ id: 'page-1-block-1', status: 'ready', text: '甲乙' }]}
        blocks={blocks(blockWith(second))}
        scale={at}
        t={translate}
      />
    )
    const touching: UnitBlock['lines'][number] = {
      ...first,
      rect: { x: 40, y: 120, width: 90, height: 20 },
      start: 1,
      end: 2,
    }
    const ui = render(layer(touching))
    const seam = ui.container.querySelector<HTMLElement>('[data-bq-inplace-seam]')
    expect([seam?.style.left, seam?.style.top, seam?.style.width, seam?.style.height])
      .toEqual(['30px', '18px', '90px', '4px'])
    expect(seam?.style.background).toBe('rgb(245, 240, 225)')
    expect([...ui.container.querySelectorAll<HTMLElement>('[data-bq-inplace-patch]')].map(patch => patch.style.boxShadow))
      .toEqual(['', ''])

    // Rows the extraction rounded a hundredth of a unit apart still share their edge: the seam closes the
    // sliver the original glyphs show through, and spans only the overlap both rectangles prove.
    ui.rerender(layer({ ...touching, rect: { x: 40, y: 120.01, width: 60, height: 20 } }))
    const near = ui.container.querySelector<HTMLElement>('[data-bq-inplace-seam]')
    expect([near?.style.left, near?.style.top, near?.style.width]).toEqual(['30px', '18px', '60px'])
    // The gap itself is added between the two depths of proven ground.
    expect(Number.parseFloat(near?.style.height ?? '')).toBeCloseTo(4.01, 6)
    ui.rerender(layer({ ...touching, rect: { x: 40, y: 120.02, width: 60, height: 20 } }))
    expect(Number.parseFloat(ui.container.querySelector<HTMLElement>('[data-bq-inplace-seam]')?.style.height ?? ''))
      .toBeCloseTo(4.02, 6)
    // An overlap within the tolerance leaves the same fractional row, so it takes the same seam.
    ui.rerender(layer({ ...touching, rect: { x: 40, y: 119.99, width: 60, height: 20 } }))
    expect(Number.parseFloat(ui.container.querySelector<HTMLElement>('[data-bq-inplace-seam]')?.style.height ?? ''))
      .toBeCloseTo(3.99, 6)

    ui.rerender(layer({ ...touching, background: 'rgb(255, 0, 0)' }))
    expect(ui.container.querySelectorAll('[data-bq-inplace-seam]')).toHaveLength(0)
    // The seam never leaves the two rectangles it joins: on a card drawn tiny, each line box yields only the
    // depth it holds, so the seam still stops at the boxes' own edges.
    ui.rerender(layer(touching, 0.05))
    const tiny = ui.container.querySelector<HTMLElement>('[data-bq-inplace-seam]')
    expect([tiny?.style.top, tiny?.style.height]).toEqual(['0px', '2px'])
    // A gap wider than the tolerance is a real gap between rows, and keeps the original.
    ui.rerender(layer({ ...touching, rect: { ...touching.rect, y: 120.1 } }))
    expect(ui.container.querySelectorAll('[data-bq-inplace-seam]')).toHaveLength(0)
    ui.rerender(layer({ ...touching, rect: { ...touching.rect, y: 119.9 } }))
    expect(ui.container.querySelectorAll('[data-bq-inplace-seam]')).toHaveLength(0)
    ui.rerender(layer({ ...touching, rect: { ...touching.rect, x: 140 } }))
    expect(ui.container.querySelectorAll('[data-bq-inplace-seam]')).toHaveLength(0)
  })

  it('pointer: translated blocks stay above later source slices', () => {
    const block: UnitBlock = {
      rect: { x: 0, y: 0, width: 200, height: 100 },
      lines: [{ rect: { x: 10, y: 10, width: 100, height: 20 }, fontSize: 10, fontFamily: '', start: 0, end: 2 }],
    }
    const ui = render(
      <InPlaceLayer
        units={[{ id: 'u1', status: 'ready', text: '译' }, { id: 'u2', status: 'missing' }]}
        blocks={new Map([['u1', block]])}
        scale={1}
        t={translate}
        sourceText="ABCD"
        ranges={[{ id: 'u1', start: 0, end: 2 }, { id: 'u2', start: 2, end: 4 }]}
      />,
    )
    const drawn = ui.container.querySelector('[data-bq-inplace-block="u1"]')
    const source = ui.container.querySelector('.bq-pdf-text-plain')
    expect(source?.previousElementSibling).toBe(drawn)
    expect(ruleOf('.bq-inplace-block')).toMatch(/z-index: 1/)
    expect(ruleOf('.bq-inplace-patch')).toMatch(/pointer-events: auto/)
    expect(ruleOf('.bq-inplace-line')).toMatch(/pointer-events: auto/)
    expect(ruleOf('.bq-inplace-layer .bq-pdf-text-plain')).toMatch(/pointer-events: auto/)
  })

  it('pointer: a patch endpoint stays in the translated unit selection', () => {
    const ui = render(
      <div data-bq-reading-body="">
        <InPlaceLayer
          units={[{ id: 'u1', status: 'ready', text: '译文' }]}
          blocks={new Map([['u1', {
            rect: { x: 0, y: 0, width: 100, height: 20 },
            lines: [{ rect: { x: 0, y: 0, width: 100, height: 20 }, fontSize: 10, fontFamily: 'serif', start: 0, end: 4 }],
          }]])}
          scale={1}
          t={translate}
          sourceText="ABCDtail"
          ranges={[{ id: 'u1', start: 0, end: 4 }]}
        />
      </div>,
    )
    const root = ui.container.querySelector<HTMLElement>('[data-bq-reading-body]')
    const unit = root?.querySelector<HTMLElement>('[data-bq-unit]')
    const text = unit?.querySelector<HTMLElement>('.bq-inplace-text')?.firstChild
    const patch = unit?.querySelector<HTMLElement>('[data-bq-inplace-patch]')
    if (root === null || root === undefined || unit === null || unit === undefined
      || text === null || text === undefined || patch === null || patch === undefined) throw new Error('fixture missing')
    const selected: unknown[] = []
    const rejected: unknown[] = []
    const dispose = observeTranslationSelection(root, value => selected.push(value), reason => rejected.push(reason))
    try {
      const range = document.createRange()
      range.setStart(text, 0)
      range.setEndAfter(patch)
      document.getSelection()?.removeAllRanges()
      document.getSelection()?.addRange(range)
      document.dispatchEvent(new Event('pointerup'))
      expect(selected).toHaveLength(1)
      expect(selected[0]).toMatchObject({ kind: 'unit', fragment: { unitId: 'u1', text: '译文', start: 0, end: 2 } })
      expect(rejected).toEqual([])
    } finally {
      dispose()
      document.getSelection()?.removeAllRanges()
    }
  })

  it('pointer: uncovered source slices get disjoint hit areas', () => {
    const ui = render(
      <div data-bq-reading-body="">
        <InPlaceLayer
          units={[{ id: 'u1', status: 'ready', text: '译文' }, { id: 'u2', status: 'missing' }, { id: 'u3', status: 'missing' }, { id: 'u4', status: 'missing' }]}
          blocks={new Map([['u1', {
            rect: { x: 0, y: 50, width: 200, height: 30 },
            lines: [{ rect: { x: 10, y: 60, width: 180, height: 20 }, fontSize: 10, fontFamily: 'serif', start: 0, end: 4 }],
          }]])}
          scale={1}
          t={translate}
          sourceText={'AAAA\n\nBBBB\n\nCCCC\n\nDDDD'}
          ranges={[{ id: 'u1', start: 0, end: 4 }, { id: 'u2', start: 6, end: 10 }, { id: 'u3', start: 12, end: 16 }, { id: 'u4', start: 18, end: 22 }]}
        />
      </div>,
    )
    const slices = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-source-slice')]
      .filter(element => element.textContent?.trim() !== '')
    const tops = slices.map(element => element.style.top)
    expect(new Set(tops).size).toBe(3)
    expect(tops[0]).toContain('80px')
    expect(slices.map(element => element.style.pointerEvents)).toEqual(['auto', 'auto', 'auto'])
  })

  it('fit: spare slots move to a later paragraph when the first cannot spread', () => {
    expect(layoutInSlots(Array.from({ length: 4 }, () => ({ width: 100, fontSize: 10 })), '中，。\n\n甲乙丙')).toEqual({
      fits: true,
      slots: [
        { text: '中，。', size: 10 },
        { text: '甲', size: 10 },
        { text: '乙', size: 10 },
        { text: '丙', size: 10 },
      ],
    })
  })

  it('fit: an invisible-only share retries a visible distribution', () => {
    expect(layoutInSlots([
      { width: 2, fontSize: 1 },
      { width: 4, fontSize: 1 },
      { width: 4, fontSize: 1 },
    ], '\u200BABCD')).toEqual({
      fits: true,
      slots: [
        { text: '\u200BA', size: 1 },
        { text: 'B', size: 1 },
        { text: 'CD', size: 1 },
      ],
    })
  })

  it('pointer: source slices keep their own boxes when no unit is placed', () => {
    const ui = render(
      <div data-bq-reading-body="">
        <InPlaceLayer
          units={[{ id: 'u1', status: 'missing' }, { id: 'u2', status: 'missing' }]}
          blocks={new Map([
            ['u1', { rect: { x: 0, y: 100, width: 200, height: 20 }, lines: [] }],
            ['u2', { rect: { x: 0, y: 200, width: 200, height: 20 }, lines: [] }],
          ])}
          scale={1}
          t={translate}
          sourceText={'AAAA\n\nBBBB'}
          ranges={[{ id: 'u1', start: 0, end: 4 }, { id: 'u2', start: 6, end: 10 }]}
        />
      </div>,
    )
    const slices = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-source-slice')]
      .filter(element => element.textContent?.trim() !== '')
    expect(slices.map(element => [element.textContent, element.style.top])).toEqual([
      ['AAAA', '100px'], ['BBBB', '200px'],
    ])
  })

  it('pointer: a cross-band unit uses each line box instead of its union', () => {
    const ui = render(
      <div data-bq-reading-body="">
        <InPlaceLayer
          units={[{ id: 'uB', status: 'missing' }, { id: 'uAC', status: 'missing' }]}
          blocks={new Map([
            ['uB', { rect: { x: 20, y: 190, width: 40, height: 14 }, lines: [{ rect: { x: 20, y: 190, width: 40, height: 14 }, fontSize: 10, fontFamily: 'serif', start: 0, end: 4 }] }],
            ['uAC', {
              rect: { x: 20, y: 90, width: 40, height: 214 },
              lines: [
                { rect: { x: 20, y: 90, width: 40, height: 14 }, fontSize: 10, fontFamily: 'serif', start: 5, end: 9 },
                { rect: { x: 20, y: 290, width: 40, height: 14 }, fontSize: 10, fontFamily: 'serif', start: 10, end: 15 },
              ],
            }],
          ])}
          scale={1}
          t={translate}
          sourceText={'BBBB\nAAAA\nCCCC'}
          ranges={[{ id: 'uB', start: 0, end: 4 }, { id: 'uAC', start: 5, end: 15 }]}
        />
      </div>,
    )
    const slices = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-source-slice')]
      .filter(element => element.textContent?.trim() !== '')
    expect(slices.map(element => [element.textContent, element.style.top, element.style.height])).toEqual([
      ['BBBB', '190px', '14px'],
      ['AAAA\n', '90px', '14px'],
      ['CCCC', '290px', '14px'],
    ])
  })

  it('pointer: an ununitized source line uses its own geometry in an inverted layout', () => {
    const lines = [
      { rect: { x: 20, y: 290, width: 40, height: 14 }, fontSize: 10, fontFamily: 'serif', start: 0, end: 4 },
      { rect: { x: 20, y: 90, width: 40, height: 14 }, fontSize: 10, fontFamily: 'serif', start: 5, end: 9 },
      { rect: { x: 20, y: 110, width: 60, height: 14 }, fontSize: 10, fontFamily: 'serif', start: 10, end: 16 },
      { rect: { x: 20, y: 190, width: 40, height: 14 }, fontSize: 10, fontFamily: 'serif', start: 17, end: 21 },
    ]
    const ui = render(
      <div data-bq-reading-body="">
        <InPlaceLayer
          units={[{ id: 'uA', status: 'missing' }, { id: 'uB', status: 'missing' }, { id: 'uC', status: 'missing' }]}
          blocks={new Map([
            ['uA', { rect: lines[0]!.rect, lines: [lines[0]!] }],
            ['uB', { rect: lines[1]!.rect, lines: [lines[1]!] }],
            ['uC', { rect: lines[3]!.rect, lines: [lines[3]!] }],
          ])}
          sourceLines={lines}
          scale={1}
          t={translate}
          sourceText={'AAAA\nBBBB\nHEADER\nCCCC'}
          ranges={[{ id: 'uA', start: 0, end: 4 }, { id: 'uB', start: 5, end: 9 }, { id: 'uC', start: 17, end: 21 }]}
        />
      </div>,
    )
    const slices = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-source-slice')]
      .filter(element => element.textContent?.trim() !== '')
    expect(slices.map(element => [element.textContent, element.style.top, element.style.height])).toEqual([
      ['AAAA', '290px', '14px'],
      ['BBBB', '90px', '14px'],
      ['\nHEADER\n', '110px', '14px'],
      ['CCCC', '190px', '14px'],
    ])
  })

  it('pointer: a later overlapping source slice stays selectable', () => {
    const ui = render(
      <div data-bq-reading-body="">
        <InPlaceLayer
          units={[{ id: 'u1', status: 'missing' }, { id: 'u2', status: 'missing' }]}
          blocks={new Map([
            ['u1', { rect: { x: 0, y: 100, width: 200, height: 20 }, lines: [{ rect: { x: 0, y: 100, width: 200, height: 20 }, fontSize: 10, fontFamily: 'serif', start: 0, end: 4 }] }],
            ['u2', { rect: { x: 0, y: 100, width: 200, height: 20 }, lines: [{ rect: { x: 0, y: 100, width: 200, height: 20 }, fontSize: 10, fontFamily: 'serif', start: 5, end: 9 }] }],
          ])}
          scale={1}
          t={translate}
          sourceText={'AAAA\nBBBB'}
          ranges={[{ id: 'u1', start: 0, end: 4 }, { id: 'u2', start: 5, end: 9 }]}
        />
      </div>,
    )
    const slices = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-source-slice')]
      .filter(element => element.textContent?.trim() !== '')
    expect(slices.map(element => [element.textContent, element.style.pointerEvents, element.style.display])).toEqual([
      ['AAAA', 'none', 'none'],
      ['BBBB', 'auto', ''],
    ])
    expect(ui.container.textContent).toBe('AAAA\nBBBB')
  })

  it('pointer: a partial overlap clips the earlier hit area without hiding its text', () => {
    const ui = render(
      <div data-bq-reading-body="">
        <InPlaceLayer
          units={[{ id: 'u1', status: 'missing' }, { id: 'u2', status: 'missing' }]}
          blocks={new Map([
            ['u1', { rect: { x: 0, y: 100, width: 200, height: 20 }, lines: [{ rect: { x: 0, y: 100, width: 200, height: 20 }, fontSize: 10, fontFamily: 'serif', start: 0, end: 4 }] }],
            ['u2', { rect: { x: 100, y: 100, width: 200, height: 20 }, lines: [{ rect: { x: 100, y: 100, width: 200, height: 20 }, fontSize: 10, fontFamily: 'serif', start: 5, end: 9 }] }],
          ])}
          scale={1}
          t={translate}
          sourceText={'AAAA\nBBBB'}
          ranges={[{ id: 'u1', start: 0, end: 4 }, { id: 'u2', start: 5, end: 9 }]}
        />
      </div>,
    )
    const slices = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-source-slice')]
      .filter(element => element.textContent?.trim() !== '')
    expect(slices.map(element => [element.textContent, element.style.pointerEvents])).toEqual([
      ['AAAA', 'auto'], ['BBBB', 'auto'],
    ])
    expect(slices[0]?.style.clipPath).toContain('100px 0px')
  })

  it('pointer: a source prefix stops at the following unit box', () => {
    const ui = render(
      <div data-bq-reading-body="">
        <InPlaceLayer
          units={[{ id: 'u1', status: 'missing' }, { id: 'u2', status: 'ready', text: '译' }]}
          blocks={new Map([
            ['u1', { rect: { x: 0, y: 100, width: 200, height: 20 }, lines: [] }],
            ['u2', { rect: { x: 0, y: 200, width: 200, height: 20 }, lines: [{ rect: { x: 0, y: 200, width: 200, height: 20 }, fontSize: 10, fontFamily: 'serif', start: 10, end: 14 }] }],
          ])}
          scale={1}
          t={translate}
          sourceText={'HEAD\nAAAA\nBBBB'}
          ranges={[{ id: 'u1', start: 5, end: 9 }, { id: 'u2', start: 10, end: 14 }]}
        />
      </div>,
    )
    const slices = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-source-slice')]
      .filter(element => element.textContent?.trim() !== '')
    expect(slices.map(element => [element.textContent, element.style.top, element.style.height])).toEqual([
      ['HEAD\n', '0px', '100px'], ['AAAA', '100px', '20px'],
    ])
  })

  it('pointer: overlap-rejected source slices split their shared gap', () => {
    const ui = render(
      <div data-bq-reading-body="">
        <InPlaceLayer
          units={[{ id: 'u1', status: 'ready', text: 'JJ' }, { id: 'u2', status: 'ready', text: 'ssss' }, { id: 'u3', status: 'ready', text: 'Third' }]}
          blocks={new Map([
            ['u3', { rect: { x: 0, y: 200, width: 200, height: 20 }, lines: [{ rect: { x: 0, y: 200, width: 200, height: 20 }, fontSize: 10, fontFamily: 'serif', start: 10, end: 15 }] }],
          ])}
          unplaceable={new Set(['u1', 'u2'])}
          scale={1}
          t={translate}
          sourceText={'BIG\nsmall\nThird'}
          ranges={[{ id: 'u1', start: 0, end: 3 }, { id: 'u2', start: 4, end: 9 }, { id: 'u3', start: 10, end: 15 }]}
        />
      </div>,
    )
    const slices = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-source-slice')]
      .filter(element => element.textContent?.trim() !== '')
    expect(slices.map(element => [element.textContent, element.style.top, element.style.height])).toEqual([
      ['BIG', '0px', '100px'], ['small', '100px', '100px'],
    ])
  })

  it('pointer: a repeated tail starts after the covered unit range', () => {
    const ui = render(
      <div data-bq-reading-body="">
        <InPlaceLayer
          units={[{ id: 'u1', status: 'ready', text: '译' }]}
          blocks={new Map([
            ['u1', { rect: { x: 0, y: 100, width: 200, height: 20 }, lines: [{ rect: { x: 0, y: 100, width: 200, height: 20 }, fontSize: 10, fontFamily: 'serif', start: 0, end: 5 }] }],
          ])}
          scale={1}
          t={translate}
          sourceText="xxABCABC"
          ranges={[{ id: 'u1', start: 0, end: 5 }]}
        />
      </div>,
    )
    const slices = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-source-slice')]
      .filter(element => element.textContent?.trim() !== '')
    expect(slices.map(element => [element.textContent, element.style.top, element.style.height])).toEqual([
      ['ABC', 'calc(0% + 120px)', 'calc(100% - 120px)'],
    ])
  })

  it('fit: nearby shares find a legal closing-mark break', () => {
    expect(layoutInSlots([
      { width: 26, fontSize: 10 },
      { width: 13, fontSize: 10 },
      { width: 40, fontSize: 10 },
      { width: 19, fontSize: 10 },
    ], '文A，中A，文')).toEqual({
      fits: true,
      slots: [
        { text: '文A，', size: 8.5 },
        { text: '中', size: 8.5 },
        { text: 'A，', size: 8.5 },
        { text: '文', size: 8.5 },
      ],
    })
  })

  it('fit: words are poured into the line boxes, shrinking toward the floor only when they overflow', () => {
    // Two boxes share the words at the original size.
    const roomy = layoutInSlots(SLOTS, '第一段')
    expect(roomy.fits).toBe(true)
    expect(roomy.slots.map(slot => slot?.text)).toEqual(['第一', '段'])
    expect(roomy.slots.map(slot => slot?.size)).toEqual([8, 8])
    // A single newline is the engine mirroring the original's line break: the words join and flow.
    expect(layoutInSlots(SLOTS, '第一\n第二段').slots.map(slot => slot?.text ?? '').join('')).toBe('第一第二段')
    // A blank line is a paragraph break: the next paragraph starts in the next box.
    expect(layoutInSlots(SLOTS, '第一\n\n第二段').slots.map(slot => slot?.text)).toEqual(['第一', '第二段'])
    // Latin words keep their separation across a joined line break.
    expect(layoutInSlots(SLOTS, 'alpha\nbeta').slots.map(slot => slot?.text ?? '').join('')).toBe('alpha beta')
    // Three characters need a shrink to share one box: at 10 they take 30 units, at the floor 25.5.
    const narrow: SlotLine[] = [{ width: 25.5, fontSize: 10 }]
    const fits = layoutInSlots(narrow, '中文译')
    expect(fits.fits).toBe(true)
    expect(fits.slots[0]?.size).toBeCloseTo(10 * FIT_FLOOR, 6)
    expect(fits.slots[0]?.size).toBeLessThan(10)
    // More words than the boxes can take at the floor never fit.
    expect(layoutInSlots(narrow, '这一段话明显比短译长得多').fits).toBe(false)
    // A character wider than the box at the floor never fits.
    expect(layoutInSlots([{ width: 5, fontSize: 10 }], '中').fits).toBe(false)
    // A character carried into a smaller box is measured at that box's own size, not the last box's:
    // the third character fits the small second box only if its width is re-taken there.
    const carried = layoutInSlots([{ width: 36, fontSize: 40 }, { width: 36, fontSize: 10 }], '中中中')
    expect(carried.fits).toBe(true)
    expect(carried.slots[0]?.size).toBeCloseTo(35.5, 6)
    expect(carried.slots[1]?.size).toBeCloseTo(8.875, 6)
    expect(carried.slots[1]?.text).toBe('中中')
    // A caller's own measure is asked of every candidate that fills the boxes, and of no other: a measure
    // that refuses the original size sends the words one step smaller rather than blocking them.
    const asked: number[] = []
    const accepted = layoutInSlots(SLOTS, '第一段', defaultAdvance, (slots) => {
      const size = slots[0]?.size ?? 0
      asked.push(size)
      return size < 7.45
    })
    expect(accepted.fits).toBe(true)
    expect(accepted.slots.map(slot => slot?.text)).toEqual(['第一', '段'])
    expect(accepted.slots[0]?.size).toBeCloseTo(7.4, 6)
    expect(asked.map(size => Number(size.toFixed(4)))).toEqual([8, 7.7, 7.4])
    // A measure that refuses every step down to the floor leaves the translation blocked, as no measure does.
    expect(layoutInSlots(SLOTS, '第一段', defaultAdvance, () => false)).toEqual({ slots: [undefined, undefined], fits: false })
  })

  it('fit: a short translation uses every source line', () => {
    // A paragraph of three source lines, each wide enough for far more than this short translation has.
    const lines: SlotLine[] = [
      { width: 120, fontSize: 8 },
      { width: 120, fontSize: 8 },
      { width: 120, fontSize: 8 },
    ]
    const short = layoutInSlots(lines, '这一段的译文很短。')
    expect(short.fits).toBe(true)
    // Every box carries a share of the words: the paragraph's tail is not left as bare paper.
    expect(short.slots.map(slot => slot?.text)).toEqual(['这一段', '的译文', '很短。'])
    expect(short.slots.every(slot => slot !== undefined && slot.text !== '')).toBe(true)
    // Spreading the words over the boxes never enlarges a line, and loses none of them.
    expect(short.slots.map(slot => slot?.size)).toEqual([8, 8, 8])
    expect(short.slots.map(slot => slot?.text ?? '').join('')).toBe('这一段的译文很短。')

    // Drawn over the page, the paragraph fills all three of its source line boxes.
    const threeLines: UnitBlock = {
      rect: { x: 10, y: 100, width: 120, height: 60 },
      lines: [
        { rect: { x: 10, y: 100, width: 120, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 0, end: 3 },
        { rect: { x: 10, y: 120, width: 120, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 3, end: 6 },
        { rect: { x: 10, y: 140, width: 120, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 6, end: 9 },
      ],
    }
    const ui = render(
      <InPlaceLayer
        units={[{ id: 'page-1-block-1', status: 'ready', text: '这一段的译文很短。' }]}
        blocks={new Map([['page-1-block-1', threeLines]])}
        scale={1}
        t={translate}
      />,
    )
    const drawn = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-line')]
    expect(drawn.map(element => element.textContent)).toEqual(['这一段', '的译文', '很短。'])
    expect(drawn.map(element => element.style.top)).toEqual(['0px', '20px', '40px'])
  })

  it('fit: uneven source line widths still fill every source line', () => {
    // The two-page sample's body paragraph: source lines 532, 457 and 260 wide, all set at 14, holding a
    // 57-character translation. An equal share of the characters (19 each) overflows the narrow third line,
    // the spread gives up, and the paragraph falls back to its greedy break with the third line left bare.
    const lines: SlotLine[] = [
      { width: 532, fontSize: 14 },
      { width: 457, fontSize: 14 },
      { width: 260, fontSize: 14 },
    ]
    const translation = '这一页正文的译文用来核对逐行槽位是否按每行可容纳的宽度分配文字，而不是把字符数简单三等分，不再留下尾部纸色空槽了。'
    expect([...translation].length).toBe(57)
    const laid = layoutInSlots(lines, translation)
    expect(laid.fits).toBe(true)
    expect(laid.slots).toHaveLength(3)
    const drawn = laid.slots.map(slot => slot?.text ?? '')
    // Every source line carries words of its own, the narrow last one included.
    expect(drawn.map(text => text !== '')).toEqual([true, true, true])
    expect(laid.slots.map(slot => slot?.size)).toEqual([14, 14, 14])
    // Each line fits the width of the box it lands in, at that box's own type size.
    for (const [index, text] of drawn.entries()) {
      const width = [...text].reduce((sum, character) => sum + defaultAdvance(character) * 14, 0)
      expect(width).toBeLessThanOrEqual(lines[index]?.width ?? 0)
    }
    // The share follows the room each box has, to within the character that rounding moves: the narrow box
    // takes its proportional part, not a part of the character count.
    const room = lines.reduce((sum, line) => sum + line.width, 0)
    for (const [index, text] of drawn.entries()) {
      const fair = (translation.length * (lines[index]?.width ?? 0)) / room
      expect(Math.abs([...text].length - fair)).toBeLessThan(1)
    }
    // Nothing is dropped between the boxes: the lines join back into exactly the translation.
    expect(drawn.join('')).toBe(translation)
  })

  it('fit: wide Latin and unnamed glyphs reserve enough width', () => {
    // A glyph can be wider than any per-character table guesses: an @ runs about 0.9 em in the body face, so
    // four of them measure 29 wide inside the 20.81 box a two-thirds em estimate called a fit, and the card
    // clipped the letters it could not hold. Every character but the space reserves a full em.
    expect(defaultAdvance('W')).toBeGreaterThanOrEqual(1)
    expect(defaultAdvance('@')).toBeGreaterThanOrEqual(1)
    expect(defaultAdvance('a')).toBeGreaterThanOrEqual(1)
    expect(defaultAdvance(' ')).toBe(0.5)
    // A Chinese character keeps its own full em, and so does the full-width space, which is drawn blank at
    // an em and would be under-estimated by the half em of a plain space.
    expect(defaultAdvance('中')).toBe(1)
    expect(defaultAdvance('\u3000')).toBe(1)

    // The boxes the review found clipped: four W's in 17.6 and four @'s in 20.81, both at 8, and the same
    // pair crossed over. None is a layout, so the paragraph keeps its original words instead of a patch the
    // browser cuts them in.
    for (const [width, word] of [[17.6, 'WWWW'], [17.6, '@@@@'], [20.81, 'WWWW'], [20.81, '@@@@']] as const) {
      const clipped = layoutInSlots([{ width, fontSize: 8 }], word)
      expect(clipped.fits).toBe(false)
      expect(clipped.slots).toEqual([undefined])
    }

    // Four ems of room do hold four characters — an estimate over the painted width is not a refusal to set
    // Latin at all — and they hold them at the original size, so the reserve is the whole em and no wider.
    for (const word of ['WWWW', '@@@@'] as const) {
      const roomy = layoutInSlots([{ width: 32, fontSize: 8 }], word)
      expect(roomy.fits).toBe(true)
      expect(roomy.slots.map(slot => slot?.text)).toEqual([word])
      expect(roomy.slots.map(slot => slot?.size)).toEqual([8])
      // Nothing is dropped between the boxes: the lines join back into exactly the translation.
      expect(roomy.slots.map(slot => slot?.text ?? '').join('')).toBe(word)
    }

    // Drawn over the page, both clipped boxes keep their original words and mark themselves blocked instead
    // of painting a patch the words are cut in.
    const narrow: UnitBlock = {
      rect: { x: 10, y: 100, width: 17.6, height: 20 },
      lines: [{ rect: { x: 10, y: 100, width: 17.6, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 0, end: 4 }],
    }
    const narrower: UnitBlock = {
      rect: { x: 10, y: 140, width: 20.81, height: 20 },
      lines: [{ rect: { x: 10, y: 140, width: 20.81, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 0, end: 4 }],
    }
    const ui = render(
      <InPlaceLayer
        units={[
          { id: 'page-1-block-1', status: 'ready', text: 'WWWW' },
          { id: 'page-1-block-2', status: 'ready', text: '@@@@' },
        ]}
        blocks={new Map<string, UnitBlock>([['page-1-block-1', narrow], ['page-1-block-2', narrower]])}
        scale={1}
        t={translate}
      />,
    )
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelector('[data-bq-inplace-patch]')).toBeNull()
    expect([...ui.container.querySelectorAll<HTMLElement>('[data-bq-inplace-waiting]')]
      .map(element => [element.getAttribute('data-bq-inplace-waiting'), element.getAttribute('data-bq-mark')]))
      .toEqual([
        ['page-1-block-1', interactionZh['translation.blockedMark']],
        ['page-1-block-2', interactionZh['translation.blockedMark']],
      ])
    // A blocked unit draws no words: the page's own text stays the only text in the projection.
    expect(ui.container.textContent).toBe('')

    // The em is what the fitter reserves, not what a face paints: a display face may draw a W wider than the
    // box one reserved em fills, and the page's own face — not a table — answers the width.
    expect(layoutInSlots([{ width: 8, fontSize: 8 }], 'W').fits).toBe(true)
    withFaces(
      FACES,
      () => {
        // The face paints the W at 1.885 em, so the box the reserved em fills exactly is a patch the face
        // would be cut in: the words keep the original instead.
        expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'W' }, boxed('Zapfino', 8, 20)))
          .toBeUndefined()
        // Room for the W the face paints does hold it: measuring the face is not a refusal to set its words.
        expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'W' }, boxed('Zapfino', 15.5, 20))?.layout.slots.map(slot => slot?.text))
          .toEqual(['W'])
        const cut = render(
          <InPlaceLayer
            units={[{ id: 'page-1-block-1', status: 'ready', text: 'W' }]}
            blocks={new Map([['page-1-block-1', boxed('Zapfino', 8, 20)]])}
            scale={1}
            t={translate}
          />,
        )
        expect(cut.container.querySelector('[data-bq-inplace-block]')).toBeNull()
        expect(cut.container.querySelector('[data-bq-inplace-patch]')).toBeNull()
        expect(cut.container.querySelector('[data-bq-inplace-waiting]')?.getAttribute('data-bq-mark'))
          .toBe(interactionZh['translation.blockedMark'])
        expect(cut.container.textContent).toBe('')

        // The line the review measured on the page: 17.96 wide and 10.08 tall. It holds the W's 15.08 width
        // and cuts it vertically — Chrome's line box is 18 by 10, the words inside it 18 by 19, and the line
        // hides what it cannot hold. A box shorter than the ink is no place for the words either.
        expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'W' }, boxed('Zapfino', 17.96, 10.08)))
          .toBeUndefined()
        // The same box and the same W in the body's serif: its ink stays inside the line, so the vertical
        // measure refuses a box too short for a glyph, not the words of a face the page has room for.
        expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'W' }, boxed('Source Serif', 17.96, 10.08))?.layout.slots.map(slot => slot?.text))
          .toEqual(['W'])
        // A line as tall as the ink the face paints holds the W: the height refused is the one the glyph
        // overflows, not the face that paints it.
        expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'W' }, boxed('Zapfino', 17.96, 20))?.layout.slots.map(slot => slot?.text))
          .toEqual(['W'])
        // The tall box that holds the W and the one just short of it: a 19.5 line draws it at its original 8,
        // and an 18.9 line draws it a step smaller, at the 7.7 that puts the glyph's foot at 18.59 — the
        // measure taken is the glyph's own height, and the step it takes is the first size the height holds.
        expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'W' }, boxed('Zapfino', 17.96, 19.5))?.layout.slots.map(slot => slot?.size))
          .toEqual([8])
        const shortened = placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'W' }, boxed('Zapfino', 17.96, 18.9))
        expect(shortened?.layout.slots.map(slot => slot?.text)).toEqual(['W'])
        expect(shortened?.layout.slots[0]?.size).toBeCloseTo(7.7, 6)
        // Drawn over the page, the short box paints no words and no patch: the paragraph keeps its original
        // words and says it was blocked.
        const short = render(
          <InPlaceLayer
            units={[{ id: 'page-1-block-1', status: 'ready', text: 'W' }]}
            blocks={new Map([['page-1-block-1', boxed('Zapfino', 17.96, 10.08)]])}
            scale={1}
            t={translate}
          />,
        )
        expect(short.container.querySelector('[data-bq-inplace-block]')).toBeNull()
        expect(short.container.querySelector('[data-bq-inplace-patch]')).toBeNull()
        expect(short.container.querySelector('[data-bq-inplace-waiting]')?.getAttribute('data-bq-mark'))
          .toBe(interactionZh['translation.blockedMark'])
        expect(short.container.textContent).toBe('')

        // The fitter lays words out by character, and a face may paint a run wider than its characters add up
        // to. Two W's advance 30.16 into a 31 box, and the run itself paints 33.6 there: at the original size
        // the box would cut it, so the run is set a step down, at 7.1, where it paints 29.82 inside the 31.
        const run = placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'WW' }, boxed('Zapfino', 31, 20))
        expect(run?.layout.slots.map(slot => slot?.text)).toEqual(['WW'])
        expect(run?.layout.slots[0]?.size).toBeCloseTo(7.1, 6)
        // A box the run paints past at every step down to the floor keeps the original words: 26 holds the two
        // advances at 6.8 and the face still paints 28.56 there.
        expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'WW' }, boxed('Zapfino', 26, 20)))
          .toBeUndefined()
        // The same run in a box that holds what the run paints is drawn at the original size: the width
        // refused is the one the run overflows, not the words of a face.
        expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'WW' }, boxed('Zapfino', 34, 20))?.layout.slots.map(slot => slot?.text))
          .toEqual(['WW'])
        // An unnamed face may inherit a wider display face in the browser, so reserved ems cannot prove a fit.
        expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: '中' }, boxed('', 8, 6)))
          .toBeUndefined()
      },
    )
  })

  it('fit: horizontal ink overhang keeps the original', () => {
    withFaces({
      'Probe Face': {
        box: TEXT_FONT_BOX,
        glyphs: { W: { advance: 1, ascent: 0.5, descent: 0.2, left: 0.25, right: 1.25 } },
      },
    }, () => {
      expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'W' }, boxed('Probe Face', 10, 12))).toBeUndefined()
    })
  })

  it('fit: wide Latin glyphs stay inside the line box their face paints', () => {
    // A line box is not the ink. The browser centres the face's own font box in the line box and stands the
    // baseline on that box's ascent, so a face whose font box is taller than the line starts with its ink
    // above the line's top, and a glyph whose ink is shorter than the line still runs past its bottom.
    withFaces(FACES, () => {
      // Zapfino's W at 8 paints 19 units of ink into a 12-high line: the glyph is taller than the box it is
      // drawn in, so the box is no place for the words and the paragraph keeps its original.
      expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'W' }, boxed('Zapfino', 17.96, 12)))
        .toBeUndefined()
      // The same W in a line tall enough for the face's font box: the whole glyph is drawn.
      expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'W' }, boxed('Zapfino', 17.96, 20))?.layout.slots.map(slot => slot?.text))
        .toEqual(['W'])
      // Times New Roman's @ at 8 is 7.28 units of ink, shorter than the 8-high line it is set in, and at the
      // full size it still loses its foot: the face's font box is 8.856 tall, so the line centres it 0.428
      // above the line's top, stands the baseline at 6.7, and the ink ends 8.22, past the line's bottom. An
      // ascent plus a descent short of the line height is no proof that the line holds the words.
      // The line is wide enough for the mark at its own size — an @ advances one em — so nothing but the ink
      // refuses it: the same mark in a 9-high line is set at its original 8.
      expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: '@' }, boxed('Times New Roman', 17.96, 9))?.layout.slots[0]?.size)
        .toEqual(8)
      // A step down the line holds it: at 0.925 the mark is set at 7.4, the line centres the face's 8.19 font
      // box 0.096 above its top, stands the baseline at 6.5, and the ink ends at 7.9 inside the line. The
      // paragraph takes that step instead of keeping the original at the size the ems alone fitted.
      const mark = placedUnit({ id: 'page-1-block-1', status: 'ready', text: '@' }, boxed('Times New Roman', 17.96, 8))
      expect(mark?.layout.slots.map(slot => slot?.text)).toEqual(['@'])
      expect(mark?.layout.slots[0]?.size).toBeCloseTo(7.4, 6)
      // A line the mark overflows at every step down to the floor keeps the original: the 6.8 the floor sets
      // puts the glyph's foot at 7.09, past a 7-high line's bottom, and every larger step stands lower.
      expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: '@' }, boxed('Times New Roman', 17.96, 7)))
        .toBeUndefined()
      // A body serif in a line of the same height: its ink stands inside the font box the browser centres, so
      // the measure refuses a line too short for its face, not the words of a face the line has room for.
      expect(placedUnit({ id: 'page-1-block-1', status: 'ready', text: 'W' }, boxed('Source Serif', 17.96, 12))?.layout.slots.map(slot => slot?.text))
        .toEqual(['W'])
      // Drawn over the page, the line the faces hold is drawn at the size they hold it: the mark lands at 7.4
      // with its patch, rather than keeping the original words at the 8 the line would cut.
      const shrunk = render(
        <InPlaceLayer
          units={[{ id: 'page-1-block-1', status: 'ready', text: '@' }]}
          blocks={new Map([['page-1-block-1', boxed('Times New Roman', 17.96, 8)]])}
          scale={1}
          t={translate}
        />,
      )
      const drawn = shrunk.container.querySelector<HTMLElement>('.bq-inplace-line')
      expect(drawn?.textContent).toBe('@')
      expect(Number.parseFloat(drawn?.style.fontSize ?? '')).toBeCloseTo(7.4, 6)
      expect(shrunk.container.querySelectorAll('[data-bq-inplace-patch]').length).toBe(1)
      // The line no step holds paints no words and no patch: the paragraph keeps its original words and says
      // it was blocked.
      const cut = render(
        <InPlaceLayer
          units={[{ id: 'page-1-block-1', status: 'ready', text: '@' }]}
          blocks={new Map([['page-1-block-1', boxed('Times New Roman', 17.96, 7)]])}
          scale={1}
          t={translate}
        />,
      )
      expect(cut.container.querySelector('[data-bq-inplace-block]')).toBeNull()
      expect(cut.container.querySelector('[data-bq-inplace-patch]')).toBeNull()
      expect(cut.container.querySelector('[data-bq-inplace-waiting]')?.getAttribute('data-bq-mark'))
        .toBe(interactionZh['translation.blockedMark'])
      expect(cut.container.textContent).toBe('')
    })
  })

  it('fit: closing punctuation never starts a line', () => {
    // Two source lines of four full-width characters each, and a translation whose comma lands on the break.
    const lines: SlotLine[] = [{ width: 32, fontSize: 8 }, { width: 32, fontSize: 8 }]
    const wrapped = layoutInSlots(lines, '中文译文，继续')
    expect(wrapped.fits).toBe(true)
    // The character before the comma moves down with it, so the line before breaks one character earlier.
    expect(wrapped.slots.map(slot => slot?.text)).toEqual(['中文译', '文，继续'])
    expect(wrapped.slots.map(slot => slot?.size)).toEqual([8, 8])

    // Shares spread over three boxes move the same way when a comma falls on a share boundary: the third
    // character would have been a comma, so the share before it ends one character earlier.
    const spaced: SlotLine[] = [
      { width: 40, fontSize: 8 },
      { width: 40, fontSize: 8 },
      { width: 40, fontSize: 8 },
    ]
    const spread = layoutInSlots(spaced, '中文译，文，继续')
    expect(spread.fits).toBe(true)
    expect(spread.slots.map(slot => slot?.text)).toEqual(['中文', '译，文，', '继续'])

    // Nothing is dropped or hidden: the lines join back into exactly the translation.
    expect(wrapped.slots.map(slot => slot?.text ?? '').join('')).toBe('中文译文，继续')
    expect(spread.slots.map(slot => slot?.text ?? '').join('')).toBe('中文译，文，继续')
    for (const [laid, width] of [[wrapped, 32], [spread, 40]] as const) {
      // No line opens with a closing mark, and each has room for its own words at its own size.
      expect(laid.slots.map(slot => slot?.text.charAt(0) ?? '').filter(first => CLOSING.includes(first)))
        .toEqual([])
      for (const slot of laid.slots) {
        expect([...(slot?.text ?? '')].length * (slot?.size ?? 0)).toBeLessThanOrEqual(width)
      }
    }
  })

  it('fit: closing punctuation finds a feasible break', () => {
    // The sample's heading boxes, 40, 32 and 16 wide at 8, and four characters whose comma falls on a share
    // boundary. The shares alone give the last box a comma of its own; the boundaries before it move one
    // character back, each box after them keeping the words it had, and every box still holds a character.
    const lines: SlotLine[] = [
      { width: 40, fontSize: 8 },
      { width: 32, fontSize: 8 },
      { width: 16, fontSize: 8 },
    ]
    const laid = layoutInSlots(lines, '中中中，')
    expect(laid.fits).toBe(true)
    expect(laid.slots.map(slot => slot?.text)).toEqual(['中', '中', '中，'])
    // Nothing is dropped, no line opens on a closing mark, and no line is a closing mark on its own.
    const drawn = laid.slots.map(slot => slot?.text ?? '')
    expect(drawn.join('')).toBe('中中中，')
    expect(drawn.filter(text => CLOSING.includes(text.charAt(0)))).toEqual([])
    expect(drawn.filter(text => [...text].length === 1 && CLOSING.includes(text))).toEqual([])
    // Every line stays inside the box it landed in.
    for (const [index, text] of drawn.entries()) {
      expect([...text].length * (laid.slots[index]?.size ?? 0)).toBeLessThanOrEqual(lines[index]?.width ?? 0)
    }

    // Two boxes of one character each leave the comma nothing to hold on to: the character before it has no
    // room to move down with it, so the break the boxes take would open the second line on the mark. The
    // paragraph takes no such break, and keeps its original words instead of a line of punctuation.
    const crowded = layoutInSlots([{ width: 8, fontSize: 8 }, { width: 8, fontSize: 8 }], '中，')
    expect(crowded.fits).toBe(false)
    expect(crowded.slots).toEqual([undefined, undefined])

    // Room in the box below is not what decides this one: the second box holds the mark with twenty-four units
    // to spare, and the break is refused anyway, because the box before it holds a single character and has
    // none to give up. A wide box under a one-character box is still no place for the mark to stand.
    const lopsided = layoutInSlots([{ width: 8, fontSize: 8 }, { width: 32, fontSize: 8 }], '中，')
    expect(lopsided.fits).toBe(false)
    expect(lopsided.slots).toEqual([undefined, undefined])

    // Marks that run together find no break between them either. Two 24-wide boxes at 8 take three characters
    // each, and the translation ends in two marks: the box before them gives up its own last character as well,
    // so the line that takes the run opens on 文 rather than on a mark of its own. Either the paragraph keeps
    // its original words, or every line it draws opens on a character that may open one — never on a mark.
    const marks = layoutInSlots([{ width: 24, fontSize: 8 }, { width: 24, fontSize: 8 }], '中文，。')
    const marksLines = marks.slots.map(slot => slot?.text ?? '')
    expect(marks.fits === false || marksLines.every(text => text !== '' && !CLOSING.includes(text.charAt(0))))
      .toBe(true)
    // This translation has a break the boxes can take, so the paragraph is drawn rather than kept.
    expect(marks.fits).toBe(true)
    expect(marksLines).toEqual(['中', '文，。'])
    expect(marksLines.join('')).toBe('中文，。')
    for (const [index, text] of marksLines.entries()) {
      expect([...text].length * (marks.slots[index]?.size ?? 0)).toBeLessThanOrEqual(24)
    }

    // Drawn over the page, all three boxes carry words: the feasible break is a layout, not a refusal.
    const heading: UnitBlock = {
      rect: { x: 10, y: 100, width: 40, height: 60 },
      lines: [
        { rect: { x: 10, y: 100, width: 40, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 0, end: 2 },
        { rect: { x: 10, y: 120, width: 32, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 2, end: 3 },
        { rect: { x: 10, y: 140, width: 16, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 3, end: 4 },
      ],
    }
    const ui = render(
      <InPlaceLayer
        units={[{ id: 'page-1-block-1', status: 'ready', text: '中中中，' }]}
        blocks={new Map([['page-1-block-1', heading]])}
        scale={1}
        t={translate}
      />,
    )
    const drawnLines = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-line')]
    expect(drawnLines.map(line => line.textContent)).toEqual(['中', '中', '中，'])
    expect(ui.container.querySelectorAll('[data-bq-inplace-patch]').length).toBe(3)
  })

  it('fit render: each translation line keeps its original line box and type size', () => {
    const ui = render(
      <InPlaceLayer
        units={[{ id: 'page-1-block-1', status: 'ready', text: '章节标题\n\n正文一段' }]}
        blocks={new Map([['page-1-block-1', TITLED]])}
        scale={2}
        t={translate}
      />,
    )
    const lines = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-line')]
    // The heading's words are set in the heading's box at the heading's size; the body's in its own.
    expect(lines.map(line => [line.textContent, line.style.fontSize, line.style.height]))
      .toEqual([['章节标题', '24px', '52px'], ['正文一段', '16px', '40px']])
    expect([lines[0]?.style.left, lines[0]?.style.top]).toEqual(['0px', '0px'])
    expect([lines[1]?.style.left, lines[1]?.style.top]).toEqual(['0px', '68px'])
    // The drawn box is the paragraph's own rectangle on the card, scaled with it.
    const block = ui.container.querySelector<HTMLElement>('[data-bq-inplace-block="page-1-block-1"]')
    expect([block?.style.left, block?.style.top, block?.style.width, block?.style.height])
      .toEqual(['20px', '200px', '400px', '120px'])
  })

  it('fit render: a translated line keeps its source font family', () => {
    const ui = render(
      <InPlaceLayer
        units={[{ id: 'page-1-block-1', status: 'ready', text: '章节标题\n\n正文一段' }]}
        blocks={new Map([['page-1-block-1', TITLED]])}
        scale={2}
        t={translate}
      />,
    )
    const lines = [...ui.container.querySelectorAll<HTMLElement>('.bq-inplace-line')]
    // Each translated line is declared in its own source line's face: the heading's display serif stays on
    // the heading's words, the body's text serif on the body's, rather than the layer imposing one face.
    expect(lines.map(line => line.style.fontFamily)).toEqual(['Cormorant Garamond', 'Source Serif'])
    // The face reaches the drawn line's own style, so the words are measured and painted in it.
    expect(lines.map(line => getComputedStyle(line).fontFamily)).toEqual(['Cormorant Garamond', 'Source Serif'])

    // An unnamed face may inherit a wider display face in the browser, so the layer cannot prove a fit.
    const nameless: UnitBlock = {
      rect: { x: 10, y: 100, width: 120, height: 20 },
      lines: [{ rect: { x: 10, y: 100, width: 120, height: 20 }, fontSize: 8, fontFamily: '', start: 0, end: 4 }],
    }
    const inherited = render(
      <InPlaceLayer
        units={[{ id: 'page-1-block-1', status: 'ready', text: '无名一段' }]}
        blocks={new Map([['page-1-block-1', nameless]])}
        scale={1}
        t={translate}
      />,
    )
    expect(inherited.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(inherited.container.querySelector('[data-bq-inplace-waiting]')?.getAttribute('data-bq-mark'))
      .toBe(interactionZh['translation.blockedMark'])
  })

  it('states: overlap-rejected ready units carry blocked marks', () => {
    const ui = render(
      <InPlaceLayer
        units={[{ id: 'u1', status: 'ready', text: 'JJ' }, { id: 'u2', status: 'ready', text: 'ssss' }]}
        blocks={new Map()}
        unplaceable={new Set(['u1', 'u2'])}
        scale={1}
        t={translate}
      />,
    )
    expect([...ui.container.querySelectorAll('[data-bq-inplace-waiting]')].map(element => element.getAttribute('data-bq-mark')))
      .toEqual([interactionZh['translation.blockedMark'], interactionZh['translation.blockedMark']])
  })

  it('states: waiting, failed, blocked and unplaced units keep the original and carry a mark', () => {
    const units: InPlaceUnit[] = [
      { id: 'page-1-block-1', status: 'missing' },
      { id: 'page-1-block-2', status: 'failed' },
      { id: 'page-1-block-3', status: 'ready', text: '放不下放不下放不下放不下' },
      // A ready paragraph the page gave no geometry for is treated as untranslated, not as blocked.
      { id: 'page-1-block-4', status: 'ready', text: '无框译文' },
    ]
    const tiny: UnitBlock = { rect: { x: 30, y: 40, width: 20, height: 10 }, lines: [{ rect: { x: 30, y: 40, width: 20, height: 10 }, fontSize: 8, fontFamily: 'Source Serif', start: 0, end: 12 }] }
    const ui = render(
      <InPlaceLayer
        units={units}
        blocks={new Map([['page-1-block-3', tiny]])}
        scale={1}
        t={translate}
      />,
    )
    const waiting = [...ui.container.querySelectorAll<HTMLElement>('[data-bq-inplace-waiting]')]
    expect(waiting.map(element => [element.getAttribute('data-bq-inplace-waiting'), element.getAttribute('data-bq-mark')]))
      .toEqual([
        ['page-1-block-1', interactionZh['translation.pendingMark']],
        ['page-1-block-2', interactionZh['translation.failedMark']],
        ['page-1-block-3', interactionZh['translation.blockedMark']],
        ['page-1-block-4', interactionZh['translation.pendingMark']],
      ])
    // A blocked mark stands at its own paragraph box; a paragraph with no geometry stacks in the corner.
    expect([waiting[2]?.style.left, waiting[2]?.style.top]).toEqual(['30px', '40px'])
    expect([waiting[0]?.style.top, waiting[1]?.style.top, waiting[3]?.style.top]).toEqual(['0px', '12px', '36px'])
    // The visible mark is generated content from the attribute, never text in the projection.
    expect(ruleOf('.bq-inplace-waiting::before')).toMatch(/content: attr\(data-bq-mark\)/)
    expect(ui.container.textContent).toBe('')
    // Nothing is drawn over a paragraph that keeps its original.
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelector('[data-bq-inplace-patch]')).toBeNull()

    // A page whose layout is not one column of prose says so, instead of reading as still waiting.
    const refused = render(
      <InPlaceLayer
        units={[{ id: 'page-1-block-1', status: 'ready', text: '整页译文' }]}
        blocks={new Map()}
        complex
        scale={1}
        t={translate}
      />,
    )
    expect(refused.container.querySelector('[data-bq-inplace-waiting]')?.getAttribute('data-bq-mark'))
      .toBe(interactionZh['translation.complexMark'])
  })

  it('states: a translation that cannot fill every line keeps the original', () => {
    // The sample's heading boxes, 40, 16 and 16 wide at 8, holding three characters. Shares taken by the
    // words' own room leave both narrow boxes empty — patches with no words under them — so every box takes
    // a character before the rest of the words are shared out.
    const heading: SlotLine[] = [
      { width: 40, fontSize: 8 },
      { width: 16, fontSize: 8 },
      { width: 16, fontSize: 8 },
    ]
    const laid = layoutInSlots(heading, '中中中')
    expect(laid.fits).toBe(true)
    expect(laid.slots.map(slot => slot?.text)).toEqual(['中', '中', '中'])
    // A short box beside a wide one: the shares alone hand both characters to the wide box and leave the
    // narrow one bare.
    const indented = layoutInSlots([{ width: 40, fontSize: 8 }, { width: 200, fontSize: 8 }], '中中')
    expect(indented.fits).toBe(true)
    expect(indented.slots.map(slot => slot?.text)).toEqual(['中', '中'])
    const headingBlock: UnitBlock = {
      rect: { x: 10, y: 100, width: 40, height: 60 },
      lines: [
        { rect: { x: 10, y: 100, width: 40, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 0, end: 1 },
        { rect: { x: 10, y: 120, width: 16, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 1, end: 2 },
        { rect: { x: 10, y: 140, width: 16, height: 20 }, fontSize: 8, fontFamily: 'Source Serif', start: 2, end: 3 },
      ],
    }
    const filled = render(
      <InPlaceLayer
        units={[{ id: 'page-1-block-1', status: 'ready', text: '中中中' }]}
        blocks={new Map([['page-1-block-1', headingBlock]])}
        scale={1}
        t={translate}
      />,
    )
    const drawn = filled.container.querySelector('[data-bq-inplace-block="page-1-block-1"]')
    expect(drawn?.querySelectorAll('[data-bq-inplace-patch]').length).toBe(3)
    expect([...(drawn?.querySelectorAll('.bq-inplace-line') ?? [])].map(line => line.textContent))
      .toEqual(['中', '中', '中'])

    // A translation with fewer characters than the paragraph has lines cannot fill them. It is blocked as a
    // whole: painting the boxes it reached would cover the original lines under the boxes it did not, and the
    // projection would lose lines the reader can no longer read.
    expect(layoutInSlots(SLOTS, '中').fits).toBe(false)
    const short: InPlaceUnit = { id: 'page-1-block-1', status: 'ready', text: '中' }
    // The layer and the projection share this predicate: what covers the page leaves the projection.
    expect(placedUnit(short, BLOCK)).toBeUndefined()
    const ui = render(
      <InPlaceLayer units={[short]} blocks={blocks()} scale={1} t={translate} />,
    )
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelector('[data-bq-inplace-patch]')).toBeNull()
    expect(ui.container.querySelector('[data-bq-inplace-waiting]')?.getAttribute('data-bq-mark'))
      .toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.textContent).toBe('')
  })

  it('states: a whitespace-only slot keeps the original unit', () => {
    const lines: SlotLine[] = Array.from({ length: 4 }, () => ({ width: 40, fontSize: 8 }))
    const laid = layoutInSlots(lines, '甲  乙')
    expect(laid.fits).toBe(false)
    expect(laid.slots).toEqual([undefined, undefined, undefined, undefined])
    expect(layoutInSlots(lines, '\u200B\u200B').fits).toBe(false)
    expect(layoutInSlots(lines, '甲\uFE0F').fits).toBe(false)

    const block: UnitBlock = {
      rect: { x: 10, y: 100, width: 40, height: 80 },
      lines: lines.map((_line, index) => ({
        rect: { x: 10, y: 100 + index * 20, width: 40, height: 20 },
        fontSize: 8,
        fontFamily: 'Source Serif',
        start: index,
        end: index + 1,
      })),
    }
    const unit: InPlaceUnit = { id: 'page-1-block-1', status: 'ready', text: '甲  乙' }
    expect(placedUnit(unit, block)).toBeUndefined()
    const ui = render(<InPlaceLayer units={[unit]} blocks={new Map([[unit.id, block]])} scale={1} t={translate} />)
    expect(ui.container.querySelector('[data-bq-inplace-block]')).toBeNull()
    expect(ui.container.querySelector('[data-bq-inplace-patch]')).toBeNull()
    expect(ui.container.querySelector('[data-bq-inplace-waiting]')?.getAttribute('data-bq-mark'))
      .toBe(interactionZh['translation.blockedMark'])
    expect(ui.container.textContent).toBe('')
  })
})
