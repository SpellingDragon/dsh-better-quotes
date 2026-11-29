/**
 * The ground a page paints under one line box, read from the page's raster: the card's paper, one color of
 * the page's own, or a refusal that keeps the line's original words.
 */
import { describe, expect, it } from 'vitest'
import type { UnitLine } from '../src/client/pdf/page-blocks.ts'
import { classifyLineBackground, type PixelSampler, type RasterPixel } from '../src/client/reading/inplace-background.ts'

/** A raster pixel of one ground. */
function ground(r: number, g: number, b: number, a = 255): RasterPixel {
  return { r, g, b, a }
}

/** The paper a rendered PDF page shows where it paints nothing at all. */
const UNPAINTED = ground(0, 0, 0, 0)
/** A rendered page's paper, painted white by the producer. */
const PAPER = ground(255, 255, 255)
/** A colored band of the page's own, a figure's fill. */
const BROWN = ground(139, 69, 19)
/** A paper a producer tinted, and a scan's stock: paper, but a color of the page's own. */
const CREAM = ground(245, 240, 225)
/** A glyph's ink. */
const INK = ground(32, 32, 32)
/** A rule a table paints across a row. */
const RULE = ground(96, 96, 96)

/** Raster pixels per page-space unit of the fixtures below. */
const QUALITY = 1.5

/** One line box of a page rasterized at {@link QUALITY}, over raster pixels 15–195 wide and 150–180 tall. */
function lineOf(
  rect: { x: number; y: number; width: number; height: number },
  fontSize = 10,
  glyphBoxes?: readonly { readonly x: number; readonly y: number; readonly width: number; readonly height: number }[],
): UnitLine {
  return { rect, fontSize, fontFamily: '', start: 0, end: 1, ...(glyphBoxes === undefined ? {} : { glyphBoxes }) }
}

/** The box the fixture line occupies in raster pixels. */
const PAGE = { left: 15, right: 195, top: 150, bottom: 180 }

/**
 * A page raster painted by `paint`, as the sampler the classification reads it through.
 *
 * The sampler answers a rectangle only when the page covers it, as a canvas does when `getImageData` is
 * asked for pixels outside the image.
 * @param paint - the ground the page paints at one raster pixel.
 * @returns the sampler, and the rectangles it was asked for.
 */
function pageOf(paint: (x: number, y: number) => RasterPixel): PixelSampler & { readonly reads: { x: number; y: number; width: number; height: number }[] } {
  const reads: { x: number; y: number; width: number; height: number }[] = []
  const sample = (x: number, y: number, width: number, height: number): readonly RasterPixel[] | undefined => {
    reads.push({ x, y, width, height })
    if (x < PAGE.left || y < PAGE.top || x + width > PAGE.right || y + height > PAGE.bottom) return undefined
    const pixels: RasterPixel[] = []
    for (let row = y; row < y + height; row += 1) {
      for (let column = x; column < x + width; column += 1) pixels.push(paint(column, row))
    }
    return pixels
  }
  return Object.assign(sample, { reads })
}

describe('line background from the page raster', () => {
  it('background: a line keeps a solid page color and refuses a ruled area', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 })
    // A paragraph set on a figure's brown fill: every corner nook is the fill, so the patch repaints it.
    expect(classifyLineBackground(line, QUALITY, pageOf(() => BROWN))).toEqual({ kind: 'color', css: 'rgb(139, 69, 19)' })
    // The same box with a table's rule across its top edge: the two upper nooks hold the rule and the two
    // lower ones hold paper, so no three corners agree and the line keeps its own pixels.
    const ruled = pageOf((_x, y) => (y <= PAGE.top + 1 ? RULE : PAPER))
    expect(classifyLineBackground(line, QUALITY, ruled)).toEqual({ kind: 'refuse' })
    // A fill that reaches three nooks is still the box's ground: the fourth corner is the page beside it.
    const threeCorners = pageOf((x, y) => (x <= 16 && y <= 151 ? PAPER : BROWN))
    expect(classifyLineBackground(line, QUALITY, threeCorners)).toEqual({ kind: 'refuse' })
  })

  it('background: three readable corners agree when one corner is unreadable', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 })
    const paper = pageOf(() => PAPER)
    const oneUnreadable: PixelSampler = (x, y, width, height) => (
      x === 193 && y === 150 ? undefined : paper(x, y, width, height)
    )
    expect(classifyLineBackground(line, QUALITY, oneUnreadable)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)' })
  })

  it('background: a short antialiased rim fragment keeps the source ink', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const rim = pageOf((x, y) => (x === 58 && y >= 160 && y < 164 ? INK : PAPER))
    expect(classifyLineBackground(line, QUALITY, rim)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
  })

  it('background: a rule between the corner probes keeps the original words', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const centerRuled = pageOf((_x, y) => (y === 165 ? RULE : PAPER))
    expect(classifyLineBackground(line, QUALITY, centerRuled)).toEqual({ kind: 'refuse' })
    const verticalRuled = pageOf(x => (x === 100 ? RULE : PAPER))
    expect(classifyLineBackground(line, QUALITY, verticalRuled)).toEqual({ kind: 'refuse' })
    // Ordinary glyph ink is short strokes inside the box, not a line crossing most of it.
    const glyph = pageOf((x, y) => (
      x >= 80 && x < 90 && y >= 158 && y < 170
      && ((x >= 84 && x < 86) || (y >= 164 && y < 166)) ? INK : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, glyph)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
  })

  it('background: an ordinary horizontal glyph stroke keeps the source ink', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const glyph = pageOf((x, y) => (
      (x >= 80 && x < 92 && y >= 164 && y < 166)
      || (x >= 85 && x < 87 && y >= 164 && y < 172) ? INK : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, glyph)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
  })

  it('background: short dashes, curves, icons and gradients outside the words keep the original', () => {
    const words = [{ x: 40, y: 102, width: 40, height: 16 }]
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, words)
    const dash = pageOf((x, y) => (x >= 130 && x < 150 && y === 165 ? RULE : PAPER))
    const dashed = pageOf((x, y) => (x >= 130 && x < 180 && (x - 130) % 6 < 3 && y === 165 ? RULE : PAPER))
    const curve = pageOf((x, y) => (x >= 130 && x < 150 && y === 165 + Math.round(Math.sin((x - 130) / 4) * 3) ? RULE : PAPER))
    const icon = pageOf((x, y) => (x >= 160 && x < 169 && y >= 158 && y < 167 ? INK : PAPER))
    const gradient = pageOf(x => ground(230 + Math.round((x - PAGE.left) / (PAGE.right - PAGE.left - 1) * 20), 255, 255))
    for (const page of [dash, dashed, curve, icon, gradient]) {
      expect(classifyLineBackground(line, QUALITY, page)).toEqual({ kind: 'refuse' })
    }
    // Ink inside the original word range is the text being replaced, not a page graphic.
    const glyph = pageOf((x, y) => (
      x >= 80 && x < 90 && y >= 158 && y < 170
      && ((x >= 84 && x < 86) || (y >= 164 && y < 166)) ? INK : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, glyph)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
    const rim = pageOf((x, y) => (x === 122 && y === 160 ? INK : PAPER))
    expect(classifyLineBackground(line, QUALITY, rim)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
  })

  it('background: a filled graphic inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (x >= 90 && x < 102 && y >= 156 && y < 162 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a multicolor graphic inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (
      x >= 90 && x < 98 && y >= 156 && y < 162
        ? ((x + y) % 2 === 0 ? ground(220, 20, 20) : ground(20, 20, 220))
        : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a small solid graphic inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (x >= 90 && x < 96 && y >= 156 && y < 162 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: one-dimensional multicolor stripes inside a word range keep the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (
      x >= 90 && x < 98 && y >= 156 && y < 162
        ? ((x - 90) % 2 === 0 ? ground(220, 20, 20) : ground(20, 20, 220))
        : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a near-ground graphic outside the words keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (x >= 150 && x < 162 && y >= 160 && y < 162 ? ground(245, 245, 245) : PAPER))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a two-dimensional grayscale checkerboard keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (
      x >= 90 && x < 98 && y >= 156 && y < 162
        ? ((x + y) % 2 === 0 ? ground(32, 32, 32) : ground(96, 96, 96))
        : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a small solid triangle inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => {
      const row = y - 156
      const half = Math.floor((row + 1) / 2)
      return x >= 94 - half && x < 94 + half && row >= 0 && row < 6 ? ground(220, 20, 20) : PAPER
    })
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a detached short horizontal bar inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (x >= 90 && x < 97 && y === 160 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a small near-square solid rectangle inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (x >= 90 && x < 94 && y >= 156 && y < 160 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a twelve-by-twelve solid graphic inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    for (const color of [ground(220, 20, 20), INK]) {
      const graphic = pageOf((x, y) => (x >= 90 && x < 102 && y >= 156 && y < 168 ? color : PAPER))
      expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
    }
  })

  it('background: a large irregular connected graphic inside a word range keeps the original', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 12, [{ x: 57, y: 155, width: 36, height: 20 }])
    const graphic = pageOf((x, y) => (
      ((x - 75) / 8) ** 2 + ((y - 165) / 6) ** 2 <= 1 ? ground(200, 30, 30) : PAPER
    ))
    expect(classifyLineBackground(line, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a chromatic slender vertical bar inside a word range keeps the original', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 55, y: 151, width: 40, height: 28 }])
    const graphic = pageOf((x, y) => (x >= 75 && x < 77 && y >= 153 && y < 179 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground(line, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a thin achromatic vertical rule inside a word range keeps the original', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 55, y: 151, width: 40, height: 28 }])
    const graphic = pageOf((x, y) => (x >= 75 && x < 77 && y >= 153 && y < 179 ? INK : PAPER))
    expect(classifyLineBackground({ ...line, text: '田' }, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a single Han line does not exempt an added solid block', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 55, y: 151, width: 40, height: 28 }])
    const graphic = pageOf((x, y) => (x >= 75 && x < 78 && y >= 155 && y < 158 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground({ ...line, text: '一' }, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a single Han line does not exempt an added non-full chromatic bar', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 55, y: 151, width: 40, height: 28 }])
    const graphic = pageOf((x, y) => (
      x >= 75 && x < 78 && y >= 153 && y < 179 && !(x === 76 && y === 165) ? ground(220, 20, 20) : PAPER
    ))
    expect(classifyLineBackground({ ...line, text: '一' }, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a non-full chromatic slender graphic inside a word range keeps the original', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 55, y: 151, width: 40, height: 28 }])
    const graphic = pageOf((x, y) => (
      x >= 75 && x < 77 && y >= 153 && y < 179 && !(x === 76 && y === 165) ? ground(220, 20, 20) : PAPER
    ))
    expect(classifyLineBackground({ ...line, text: 'l' }, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a one-pixel chromatic vertical graphic inside a word range keeps the original', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 55, y: 151, width: 40, height: 28 }])
    const graphic = pageOf((x, y) => (x === 75 && y >= 153 && y < 179 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground({ ...line, text: 'l' }, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a broad single Han glyph remains source text', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 55, y: 151, width: 40, height: 28 }])
    const graphic = pageOf((x, y) => (
      (x >= 78 && x < 84 && y >= 155 && y < 177) || (x >= 72 && x < 90 && y >= 163 && y < 169)
        ? ground(220, 20, 20)
        : PAPER
    ))
    expect(classifyLineBackground({ ...line, text: '田' }, 1, graphic))
      .toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(220, 20, 20)' })
  })

  it('background: detached strokes of a single Han glyph remain source text', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 55, y: 151, width: 40, height: 28 }])
    const graphic = pageOf((x, y) => (
      x >= 68 && x < 88 && ((y >= 155 && y < 157) || (y >= 164 && y < 166) || (y >= 173 && y < 175))
        ? INK
        : PAPER
    ))
    expect(classifyLineBackground({ ...line, text: '三' }, 1, graphic))
      .toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
  })

  it('background: a narrow Latin glyph remains source text', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 75, y: 153, width: 8, height: 22 }])
    const graphic = pageOf((x, y) => (
      (x === 78 && y >= 155 && y < 173) || (x >= 78 && x < 82 && y >= 171 && y < 173) ? INK : PAPER
    ))
    expect(classifyLineBackground({ ...line, text: 'l' }, 1, graphic))
      .toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
  })

  it('background: a same-color block touching a glyph keeps the original', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 32, [{ x: 55, y: 151, width: 40, height: 28 }])
    const graphic = pageOf((x, y) => {
      const ring = (x - 75) ** 2 + (y - 165) ** 2 <= 100 && (x - 75) ** 2 + (y - 165) ** 2 >= 36
      const block = x >= 65 && x < 75 && y >= 155 && y < 165
      return ring || block ? INK : PAPER
    })
    expect(classifyLineBackground({ ...line, text: '@' }, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a larger detached solid component keeps a multi-glyph line original', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 16, [{ x: 55, y: 151, width: 60, height: 28 }])
    const graphic = pageOf((x, y) => (
      (x >= 100 && x < 116 && y >= 155 && y < 171)
      || (x === 62 && y >= 158 && y < 174)
      || (x >= 70 && x < 76 && y >= 164 && y < 168) ? INK : PAPER
    ))
    expect(classifyLineBackground({ ...line, text: 'Alpha' }, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a touching extension of a single horizontal stroke keeps the original', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 32, [{ x: 55, y: 151, width: 40, height: 28 }])
    const graphic = pageOf((x, y) => (x >= 65 && x < 105 && y >= 164 && y < 166 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground({ ...line, text: '一' }, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: source ink color favors the glyph core over pale antialiasing', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const ink = pageOf((x, y) => (
      y === 164 && x >= 80 && x < 92
        ? ((x - 80) % 5 === 0 ? ground(32, 32, 32) : ground(164, 164, 164))
        : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, ink)).toEqual({
      kind: 'color',
      css: 'rgb(255, 255, 255)',
      ink: 'rgb(32, 32, 32)',
    })
  })

  it('background: a text mask distinguishes a small attached graphic from glyph ink', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const glyph = (x: number, y: number): boolean => (
      (x >= 80 && x < 84 && y >= 158 && y < 170) || (x >= 78 && x < 86 && y >= 164 && y < 166)
    )
    const actual = pageOf((x, y) => glyph(x, y) || (x >= 88 && x < 91 && y >= 160 && y < 163) ? INK : PAPER)
    const mask = pageOf((x, y) => glyph(x, y) ? INK : UNPAINTED)
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
  })

  it('background: a text mask rejects a different-colored pixel inside the glyph', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const glyph = (x: number, y: number): boolean => (
      (x >= 80 && x < 84 && y >= 158 && y < 170) || (x >= 78 && x < 86 && y >= 164 && y < 166)
    )
    const actual = pageOf((x, y) => glyph(x, y) ? (x === 82 && y === 165 ? INK : ground(200, 200, 200)) : PAPER)
    const mask = pageOf((x, y) => glyph(x, y) ? ground(200, 200, 200) : UNPAINTED)
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
  })

  it('background: a text mask rejects an attached hollow frame outside the glyph', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const stem = (x: number, y: number): boolean => x === 80 && y >= 156 && y < 165
    const hollow = (x: number, y: number): boolean => x >= 79 && x <= 81 && y >= 158 && y <= 160 && (x !== 80 || y === 158 || y === 160)
    const actual = pageOf((x, y) => stem(x, y) || hollow(x, y) ? INK : PAPER)
    const mask = pageOf((x, y) => stem(x, y) ? INK : UNPAINTED)
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
  })

  it('background: a text mask rejects a foreign-colored pixel beside black text', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const glyph = (x: number, y: number): boolean => x >= 80 && x < 84 && y >= 158 && y < 170
    const actual = pageOf((x, y) => glyph(x, y) ? INK : x === 84 && y === 164 ? ground(220, 20, 20) : PAPER)
    const mask = pageOf((x, y) => glyph(x, y) ? INK : UNPAINTED)
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
  })

  it('background: a translucent text mask preserves source alpha', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const glyph = (x: number, y: number): boolean => x >= 80 && x < 84 && y >= 158 && y < 170
    const actual = pageOf((x, y) => glyph(x, y) ? ground(128, 128, 128) : PAPER)
    const mask = pageOf((x, y) => glyph(x, y) ? ground(0, 0, 0, 128) : UNPAINTED)
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({
      kind: 'color',
      css: 'rgb(255, 255, 255)',
      ink: 'rgba(0, 0, 0, 0.5019607843137255)',
    })
  })

  it('background: a text mask refuses a near-ground graphic outside the text', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const actual = pageOf((x, y) => x >= 90 && x < 100 && y >= 158 && y < 168 ? ground(252, 252, 252) : PAPER)
    const mask = pageOf(() => UNPAINTED)
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
  })

  it('background: a text mask preserves near-ground source fill', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const glyph = (x: number, y: number): boolean => x >= 80 && x < 84 && y >= 158 && y < 170
    const actual = pageOf((x, y) => glyph(x, y) ? ground(252, 252, 252) : PAPER)
    const mask = pageOf((x, y) => glyph(x, y) ? ground(252, 252, 252) : UNPAINTED)
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(252, 252, 252)' })
  })

  it('background: a text mask refuses text hidden by a later ground-colored shape', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const glyph = (x: number, y: number): boolean => x >= 80 && x < 90 && y >= 158 && y < 170
    const actual = pageOf(() => PAPER)
    const mask = pageOf((x, y) => glyph(x, y) ? ground(255, 0, 0) : UNPAINTED)
    expect(classifyLineBackground({ ...line, text: 'H' }, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
  })

  it('background: a text mask refuses multiple visible source colors', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const red = (x: number, y: number): boolean => x >= 80 && x < 85 && y >= 158 && y < 170
    const black = (x: number, y: number): boolean => x >= 90 && x < 95 && y >= 158 && y < 170
    const actual = pageOf((x, y) => red(x, y) ? ground(220, 20, 20) : black(x, y) ? INK : PAPER)
    const mask = pageOf((x, y) => red(x, y) ? ground(220, 20, 20) : black(x, y) ? INK : UNPAINTED)
    expect(classifyLineBackground({ ...line, text: 'HH' }, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
  })

  it('background: a text mask refuses a meaningful minority source color', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 70, height: 16 }])
    const black = (x: number, y: number): boolean => x >= 80 && x < 90 && y >= 156 && y < 176
    const red = (x: number, y: number): boolean => x >= 92 && x < 95 && y >= 158 && y < 160
    const actual = pageOf((x, y) => black(x, y) ? INK : red(x, y) ? ground(255, 0, 0) : PAPER)
    const mask = pageOf((x, y) => black(x, y) ? INK : red(x, y) ? ground(255, 0, 0) : UNPAINTED)
    expect(classifyLineBackground({ ...line, text: 'HHHHHHHHl' }, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
  })

  it('background: a stronger-alpha minority source color still makes the line ambiguous', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 70, height: 16 }])
    const black = (x: number, y: number): boolean => x >= 80 && x < 90 && y >= 156 && y < 176
    const red = (x: number, y: number): boolean => x >= 92 && x < 95 && y >= 158 && y < 160
    const actual = pageOf((x, y) => black(x, y) ? ground(127, 127, 127) : red(x, y) ? ground(255, 51, 51) : PAPER)
    const mask = pageOf((x, y) => black(x, y) ? ground(0, 0, 0, 128) : red(x, y) ? ground(255, 0, 0, 204) : UNPAINTED)
    expect(classifyLineBackground({ ...line, text: 'HHHHHHHHl' }, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
  })

  it('background: one source color across antialiased alpha layers keeps its transparency', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 70, height: 16 }])
    const core = (x: number, y: number): boolean => x >= 80 && x < 90 && y >= 158 && y < 170
    const edge = (x: number, y: number): boolean => x >= 80 && x < 94 && y >= 156 && y < 172 && !core(x, y)
    const actual = pageOf((x, y) => core(x, y) ? ground(127, 127, 127) : edge(x, y) ? ground(192, 192, 192) : PAPER)
    const mask = pageOf((x, y) => core(x, y) ? ground(0, 0, 0, 128) : edge(x, y) ? ground(0, 0, 0, 64) : UNPAINTED)
    expect(classifyLineBackground({ ...line, text: 'HHHHHHHH' }, QUALITY, actual, mask)).toEqual({
      kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgba(0, 0, 0, 0.5019607843137255)',
    })
  })

  it('background: a text mask refuses extracted text with no visible ink', () => {
    const line = { ...lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }]), text: 'H' }
    expect(classifyLineBackground(line, QUALITY, pageOf(() => PAPER), pageOf(() => UNPAINTED))).toEqual({ kind: 'refuse' })
  })

  it('background: a single stronger-alpha outlier does not choose the line color', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const black = (x: number, y: number): boolean => x >= 80 && x < 90 && y >= 158 && y < 170
    const actual = pageOf((x, y) => x === 82 && y === 160 ? ground(228, 71, 71) : black(x, y) ? ground(128, 128, 128) : PAPER)
    const mask = pageOf((x, y) => x === 82 && y === 160 ? ground(220, 20, 20, 200) : black(x, y) ? ground(0, 0, 0, 128) : UNPAINTED)
    expect(classifyLineBackground({ ...line, text: 'H' }, QUALITY, actual, mask)).toEqual({
      kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgba(0, 0, 0, 0.5019607843137255)',
    })
  })

  it('background: one source pixel per alpha layer keeps the highest source alpha', () => {
    // One source color across singleton alpha levels still proves the strongest level's transparency.
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const level = (x: number): number => x - 60
    const glyph = (x: number, y: number): boolean => x >= 61 && x <= 72 && y === 155
    const actual = pageOf((x, y) => (
      glyph(x, y) ? ground(255 - level(x), 255 - level(x), 255 - level(x)) : PAPER
    ))
    const mask = pageOf((x, y) => (glyph(x, y) ? ground(0, 0, 0, level(x)) : UNPAINTED))
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({
      kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgba(0, 0, 0, 0.047058823529411764)',
    })
  })

  it('background: a lone foreign pixel on the strongest alpha layer does not choose the line color', () => {
    // A singleton foreign color on the strongest level cannot replace the globally proven source color.
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const level = (x: number): number => x - 60
    const glyph = (x: number, y: number): boolean => x >= 61 && x <= 72 && y === 155
    const red = (x: number, y: number): boolean => x === 82 && y === 160
    const actual = pageOf((x, y) => (
      red(x, y) ? ground(228, 71, 71) : glyph(x, y) ? ground(255 - level(x), 255 - level(x), 255 - level(x)) : PAPER
    ))
    const mask = pageOf((x, y) => (
      red(x, y) ? ground(220, 20, 20, 200) : glyph(x, y) ? ground(0, 0, 0, level(x)) : UNPAINTED
    ))
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({
      kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgba(0, 0, 0, 0.047058823529411764)',
    })
  })

  it('background: a text mask supplies the source fill color instead of pale raster edges', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const glyph = (x: number, y: number): boolean => (
      (x >= 80 && x < 84 && y >= 158 && y < 170) || (x >= 78 && x < 86 && y >= 164 && y < 166)
    )
    const actual = pageOf((x, y) => (glyph(x, y) ? ground(220, 220, 220) : PAPER))
    const mask = pageOf((x, y) => (glyph(x, y) ? ground(200, 200, 200) : UNPAINTED))
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({
      kind: 'color',
      css: 'rgb(255, 255, 255)',
      ink: 'rgb(200, 200, 200)',
    })
  })

  it('background: a one-pixel source color in a glyph box of its own keeps the original words', () => {
    // Two words: the capitals' box, and a box of the small dot's own further right. The page paints a 3-pt
    // red dot beside 40-pt black capitals, so the text mask holds one red pixel beside the black glyph. That
    // pixel is a glyph the page paints, not a raster sample of the capitals, and covering the line would
    // erase it: a color alone in its own glyph box is meaningful however few pixels it holds.
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [
      { x: 40, y: 102, width: 40, height: 16 },
      { x: 85, y: 104, width: 6, height: 4 },
    ])
    const capitals = (x: number, y: number): boolean => x >= 80 && x < 90 && y >= 158 && y < 170
    const actual = pageOf((x, y) => (
      capitals(x, y) ? INK : x === 130 && y === 158 ? ground(255, 206, 206) : PAPER
    ))
    const mask = pageOf((x, y) => (
      capitals(x, y) ? INK : x === 130 && y === 158 ? ground(255, 0, 0, 49) : UNPAINTED
    ))
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
  })

  it('background: a one-pixel source color outside every glyph box keeps the original words', () => {
    // The same lone red pixel as the test above, this time past the capitals' box but still inside the rim
    // the whole-box scan pads it by. No glyph box covers the pixel: the extraction dropped the mark, or
    // mapped it to a space, so the page's own ink is here and no word box claims it. Nothing proves it is a
    // raster sample of the capitals, and covering the line would erase it, so one pixel refuses.
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const capitals = (x: number, y: number): boolean => x >= 80 && x < 90 && y >= 158 && y < 170
    const actual = pageOf((x, y) => (
      capitals(x, y) ? INK : x === 122 && y === 158 ? ground(255, 206, 206) : PAPER
    ))
    const mask = pageOf((x, y) => (
      capitals(x, y) ? INK : x === 122 && y === 158 ? ground(255, 0, 0, 49) : UNPAINTED
    ))
    expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
  })

  it('background: one outlier pixel sharing the glyph box with the main color does not refuse the line', () => {
    // The same single red pixel, this time inside the capitals' own glyph box: one raster sample of one
    // glyph, which no glyph box attributes to a color of its own. The line keeps the black source ink.
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const capitals = (x: number, y: number): boolean => x >= 80 && x < 90 && y >= 158 && y < 170
    const actual = pageOf((x, y) => (
      capitals(x, y) ? (x === 82 && y === 160 ? ground(255, 206, 206) : INK) : PAPER
    ))
    const mask = pageOf((x, y) => (
      capitals(x, y) ? (x === 82 && y === 160 ? ground(255, 0, 0, 49) : INK) : UNPAINTED
    ))
    expect(classifyLineBackground(line, QUALITY, actual, mask))
      .toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
  })

  it('background: a one-pixel source color under overlapping glyph boxes keeps the original words', () => {
    // The 3-pt dot beside 40-pt capitals again, now where raster rounding makes the capitals' padded box
    // reach the dot: the red mask pixel sits under both boxes, so no single glyph owns it. Reading the first
    // box would attribute the pixel to the capitals, and covering the line would erase the dot. Either box
    // order has to refuse.
    const main = { x: 40, y: 102, width: 40, height: 16 }
    const dot = { x: 76, y: 104, width: 6, height: 4 }
    const capitals = (x: number, y: number): boolean => x >= 80 && x < 90 && y >= 158 && y < 170
    const actual = pageOf((x, y) => (
      capitals(x, y) ? INK : x === 117 && y === 158 ? ground(255, 206, 206) : PAPER
    ))
    const mask = pageOf((x, y) => (
      capitals(x, y) ? INK : x === 117 && y === 158 ? ground(255, 0, 0, 49) : UNPAINTED
    ))
    for (const glyphBoxes of [[main, dot], [dot, main]]) {
      const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, glyphBoxes)
      expect(classifyLineBackground(line, QUALITY, actual, mask)).toEqual({ kind: 'refuse' })
    }
  })

  it('background: one antialiased source color under overlapping glyph boxes keeps the source ink', () => {
    // Ordinary type: two word boxes round out over the same pixels, and the one glyph's ink — opaque core
    // and antialiased edge alike — sits under both. Both boxes carry one color, so the line keeps its black
    // source ink rather than refusing the whole paragraph.
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [
      { x: 40, y: 102, width: 40, height: 16 },
      { x: 76, y: 104, width: 24, height: 16 },
    ])
    const core = (x: number, y: number): boolean => x >= 112 && x < 114 && y >= 158 && y < 170
    const edge = (x: number, y: number): boolean => x >= 114 && x < 118 && y >= 158 && y < 170
    const actual = pageOf((x, y) => (core(x, y) ? INK : edge(x, y) ? ground(143, 143, 143) : PAPER))
    const mask = pageOf((x, y) => (core(x, y) ? INK : edge(x, y) ? ground(32, 32, 32, 128) : UNPAINTED))
    expect(classifyLineBackground({ ...line, text: 'H' }, QUALITY, actual, mask))
      .toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
  })

  it('background: a single glyph does not exempt an added striped component', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 55, y: 151, width: 60, height: 28 }])
    const graphic = pageOf((x, y) => {
      const ring = (x - 85) ** 2 + (y - 165) ** 2 <= 64 && (x - 85) ** 2 + (y - 165) ** 2 >= 16
      const stripe = x >= 100 && x < 108 && y >= 160 && y < 168
      return ring ? INK : stripe ? ground((x - 100) % 2 === 0 ? 220 : 20, 20, (x - 100) % 2 === 0 ? 20 : 220) : PAPER
    })
    expect(classifyLineBackground({ ...line, text: '@' }, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a single Han stroke does not exempt an added short bar', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 55, y: 151, width: 40, height: 28 }])
    const graphic = pageOf((x, y) => (
      (x >= 65 && x < 85 && y >= 164 && y < 166) || (x >= 75 && x < 80 && y === 158) ? ground(220, 20, 20) : PAPER
    ))
    expect(classifyLineBackground({ ...line, text: '一' }, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a single Han glyph does not exempt an added thin achromatic rule', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 30 }, 20, [{ x: 55, y: 151, width: 60, height: 28 }])
    const graphic = pageOf((x, y) => (
      (x >= 70 && x < 86 && y >= 158 && y < 172 && ((x >= 76 && x < 78) || (y >= 163 && y < 166)))
      || (x === 95 && y >= 155 && y < 172) ? INK : PAPER
    ))
    expect(classifyLineBackground({ ...line, text: '田' }, 1, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: surrounding whitespace does not change a single vertical Han stroke', () => {
    const line = lineOf({ x: 15, y: 150, width: 120, height: 14 }, 8, [{ x: 55, y: 154, width: 40, height: 10 }])
    const graphic = pageOf((x, y) => (x === 80 && y >= 156 && y < 162 ? INK : PAPER))
    for (const text of ['丨', ' 丨 ', '\n丨\n']) {
      expect(classifyLineBackground({ ...line, text }, 1, graphic))
        .toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
    }
  })

  it('background: a small grayscale hollow rectangle inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    for (const height of [4, 5]) {
      const graphic = pageOf((x, y) => (
        x >= 90 && x < 93 && y >= 158 && y < 158 + height
          ? (x === 90 || x === 92 || y === 158 || y === 157 + height ? INK : PAPER)
          : PAPER
      ))
      expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
    }
  })

  it('background: a two-by-two colored graphic inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (x >= 90 && x < 92 && y >= 156 && y < 158 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a three-by-three hollow frame inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (
      x >= 90 && x < 93 && y >= 158 && y < 161
        ? (x === 90 || x === 92 || y === 158 || y === 160 ? INK : PAPER)
        : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a five-pixel colored bar inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (x >= 90 && x < 95 && y === 160 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a nine-by-nine solid graphic inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (x >= 90 && x < 99 && y >= 156 && y < 165 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a three-by-three solid graphic inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (x >= 90 && x < 93 && y >= 158 && y < 161 ? INK : PAPER))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a small hollow square inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (
      x >= 90 && x < 94 && y >= 158 && y < 162
        ? (x === 90 || x === 93 || y === 158 || y === 161 ? INK : PAPER)
        : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a small solid right triangle inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => {
      const dx = x - 100
      const dy = y - 158
      return dx >= 0 && dy >= 0 && dx + dy <= 4 ? INK : PAPER
    })
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a ten-by-four solid rectangle inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (x >= 90 && x < 100 && y >= 156 && y < 160 ? ground(220, 20, 20) : PAPER))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a sparse diagonal dot pattern inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const graphic = pageOf((x, y) => (
      x >= 90 && x <= 106 && y >= 156 && y <= 172 && (x - 90) % 4 === 0 && y - 156 === x - 90
        ? ground(220, 20, 20)
        : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: a small sparse two-dimensional dot grid inside a word range keeps the original', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    for (const [columns, rows, horizontalStep, verticalStep] of [[3, 3, 4, 4], [3, 2, 3, 5]] as const) {
      const graphic = pageOf((x, y) => (
        x >= 70 && x <= 70 + (columns - 1) * horizontalStep
        && y >= 158 && y <= 158 + (rows - 1) * verticalStep
        && (x - 70) % horizontalStep === 0 && (y - 158) % verticalStep === 0
          ? ground(220, 20, 20)
          : PAPER
      ))
      expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
    }
  })

  it('background: repeated punctuation and braille dots remain source text', () => {
    const base = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 60, height: 16 }])
    const fixtures = [
      { text: '::::::', paint: (x: number, y: number) => (x >= 80 && x <= 100 && (x - 80) % 4 === 0 && y === 165 ? INK : PAPER) },
      { text: '""""""', paint: (x: number, y: number) => (x >= 80 && x <= 100 && (x - 80) % 4 === 0 && y === 165 ? INK : PAPER) },
      { text: '⠟', paint: (x: number, y: number) => (x >= 80 && x <= 84 && y >= 162 && y <= 166 && (x - 80) % 2 === 0 && (y - 162) % 2 === 0 ? INK : PAPER) },
    ] as const
    for (const fixture of fixtures) {
      expect(classifyLineBackground({ ...base, text: fixture.text }, QUALITY, pageOf(fixture.paint)))
        .toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
    }
  })

  it('background: a thick CJK vertical stroke inside the word range remains source text', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 20, [{ x: 70, y: 100, width: 20, height: 20 }])
    const glyph = pageOf((x, y) => (x >= 120 && x < 126 && y >= 152 && y < 179 ? INK : PAPER))
    expect(classifyLineBackground({ ...line, text: '田' }, QUALITY, glyph))
      .toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
  })

  it('background: one isolated antialiased pixel outside a word rim keeps the source ink', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const rim = pageOf((x, y) => (x === 123 && y === 165 ? INK : PAPER))
    expect(classifyLineBackground(line, QUALITY, rim)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
    const graphic = pageOf((x, y) => (x >= 123 && x < 125 && y === 165 ? INK : PAPER))
    expect(classifyLineBackground(line, QUALITY, graphic)).toEqual({ kind: 'refuse' })
  })

  it('background: grayscale antialiasing is not multicolor striping', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const ink = pageOf((x, y) => (
      x === 85 && y >= 158 && y < 166 ? ground((y - 158) % 2 === 0 ? 32 : 96, (y - 158) % 2 === 0 ? 32 : 96, (y - 158) % 2 === 0 ? 32 : 96) : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, ink)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
  })

  it('background: near-ground source text color is sampled and applied', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const ink = pageOf((x, y) => (
      x >= 80 && x < 92 && y >= 158 && y < 170
      && (x >= 84 && x < 86) ? ground(245, 245, 245) : PAPER
    ))
    expect(classifyLineBackground(line, QUALITY, ink)).toEqual({
      kind: 'color',
      css: 'rgb(255, 255, 255)',
      ink: 'rgb(245, 245, 245)',
    })
  })

  it('background: source text color is sampled and applied', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 40, y: 102, width: 40, height: 16 }])
    const dark = pageOf((x, y) => (
      x >= 80 && x < 90 && y >= 158 && y < 170
      && ((x >= 84 && x < 86) || (y >= 164 && y < 166)) ? PAPER : ground(20, 20, 20)
    ))
    expect(classifyLineBackground(line, QUALITY, dark)).toEqual({
      kind: 'color',
      css: 'rgb(20, 20, 20)',
      ink: 'rgb(255, 255, 255)',
    })
  })

  it('background: only an opaque page color can be repainted', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 })
    // Production PDF.js fills an opaque white canvas. A sampler that reports unpainted pixels cannot give
    // an RGB patch a ground to reproduce, so it keeps the original just like a partially transparent fill.
    expect(classifyLineBackground(line, QUALITY, pageOf(() => UNPAINTED))).toEqual({ kind: 'refuse' })
    // Every opaque painted ground keeps its sampled color, including white and a near-white tint: the card's
    // paper is not evidence of what the page painted.
    expect(classifyLineBackground(line, QUALITY, pageOf(() => PAPER)))
      .toEqual({ kind: 'color', css: 'rgb(255, 255, 255)' })
    expect(classifyLineBackground(line, QUALITY, pageOf(() => ground(243, 243, 243))))
      .toEqual({ kind: 'color', css: 'rgb(243, 243, 243)' })
    expect(classifyLineBackground(line, QUALITY, pageOf(() => ground(239, 239, 239))))
      .toEqual({ kind: 'color', css: 'rgb(239, 239, 239)' })
  })

  it('background: canvas bytes are read as pixels rather than channels', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 })
    const pixels = new Uint8ClampedArray(180 * 30 * 4).fill(255)
    expect(classifyLineBackground(line, QUALITY, () => pixels)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)' })
  })

  it('background: a tinted ground is repainted with the page\'s own color', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 })
    // Cream is paper in the reader's eye but not the card's paper: covering it with the card's white would
    // leave a pale band where the page has a tinted one.
    expect(classifyLineBackground(line, QUALITY, pageOf(() => CREAM))).toEqual({ kind: 'color', css: 'rgb(245, 240, 225)' })
  })

  it('background: a translucent ground keeps the original words', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 })
    expect(classifyLineBackground(line, QUALITY, pageOf(() => ground(255, 0, 0, 16)))).toEqual({ kind: 'refuse' })
  })

  it('background: corners that disagree keep the original words', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 })
    // A tint ends inside the box: the left corners are the fill and the right corners are paper.
    const boundary = pageOf(x => (x < 96 ? BROWN : PAPER))
    expect(classifyLineBackground(line, QUALITY, boundary)).toEqual({ kind: 'refuse' })
  })

  it('background: one ink nook leaves the sampled ground', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 }, 10, [{ x: 10, y: 100, width: 4, height: 4 }])
    // A capital at the head of the line reaches the upper-left nook. Ink is not ground: three paper corners
    // still make the box paper, so the paragraph is translated rather than kept for a glyph's edge.
    const inked = pageOf((x, y) => (x <= 16 && y <= 151 ? INK : PAPER))
    expect(classifyLineBackground(line, QUALITY, inked)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)', ink: 'rgb(32, 32, 32)' })
  })

  it('background: a corner probe split between a rule and the page keeps the original words', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 })
    // A rule lies inside the upper nooks and fills half of each: the probe holds no single ground even
    // though the corners agree with each other, because the line would be covered by a color the page
    // paints only part of.
    const halfRuled = pageOf((_x, y) => (y === PAGE.top ? RULE : PAPER))
    expect(classifyLineBackground(line, QUALITY, halfRuled)).toEqual({ kind: 'refuse' })
  })

  it('background: a raster that cannot answer keeps the original words', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 })
    // A page whose image cannot be decoded, or whose box falls outside the raster, has no ground to paint.
    expect(classifyLineBackground(line, QUALITY, () => undefined)).toEqual({ kind: 'refuse' })
    const offPage = pageOf(() => PAPER)
    expect(classifyLineBackground(lineOf({ x: 10, y: 900, width: 120, height: 20 }), QUALITY, offPage))
      .toEqual({ kind: 'refuse' })
  })

  it('background: a box too small to hold a probe keeps the original words', () => {
    const tiny = lineOf({ x: 0, y: 0, width: 0.5, height: 0.5 }, 0.1)
    const page = pageOf(() => PAPER)
    expect(classifyLineBackground(tiny, 1, page)).toEqual({ kind: 'refuse' })
    // Nothing was read: the box holds no nook, so the raster is not asked for pixels it cannot place.
    expect(page.reads).toHaveLength(0)
  })

  it('background: the probes sit inside the line box\'s four corners', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 })
    const page = pageOf(() => PAPER)
    classifyLineBackground(line, QUALITY, page)
    expect(page.reads).toEqual([
      { x: 15, y: 150, width: 2, height: 2 },
      { x: 193, y: 150, width: 2, height: 2 },
      { x: 15, y: 178, width: 2, height: 2 },
      { x: 193, y: 178, width: 2, height: 2 },
      { x: 15, y: 150, width: 180, height: 30 },
    ])
  })

  it('background: a page read at a higher quality probes the same nooks at its own scale', () => {
    const line = lineOf({ x: 10, y: 100, width: 120, height: 20 })
    // Twice the density, twice the probe's side and twice its distance from the corner: the same nook of the
    // page, measured in that raster's pixels.
    const page: PixelSampler & { reads: { x: number; y: number; width: number; height: number }[] } = Object.assign(
      (x: number, y: number, width: number, height: number): readonly RasterPixel[] => {
        page.reads.push({ x, y, width, height })
        return Array.from({ length: width * height }, () => PAPER)
      },
      { reads: [] as { x: number; y: number; width: number; height: number }[] },
    )
    expect(classifyLineBackground(line, 2, page)).toEqual({ kind: 'color', css: 'rgb(255, 255, 255)' })
    expect(page.reads[0]).toEqual({ x: 20, y: 200, width: 3, height: 3 })
  })
})
