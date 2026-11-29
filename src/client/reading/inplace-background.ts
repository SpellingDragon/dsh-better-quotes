/**
 * The ground a page paints under a translation patch, read from the page's own raster.
 *
 * The layer covers a paragraph's line boxes to set the translation where the original words stood, so
 * whatever the page painted in those boxes — a figure's fill, a table's tint, a rule — leaves with the
 * words unless the patch repaints it. Only the raster describes that ground: a book's bands, cells and
 * rules are pixels, not extraction.
 *
 * A line of type leaves its line box's four corners empty: the geometry widens each box past its glyphs by
 * the anti-alias pad, and the ink starts inside that pad. The classification probes those four nooks, and
 * covers the line only when three of them agree on one flat opaque color. A ground that is none of those, a
 * ruled area or a tint that crosses the box keeps the line's original words, which is the side that cannot
 * be wrong.
 *
 * The corners settle what one probe cannot: a rule or a fill the page paints across a line reaches at least
 * the two corners of one edge, which leaves two against two and no majority, while a glyph's ink reaches one
 * nook and no second. The whole box is then scanned once: non-ground pixels outside the original word ranges
 * refuse the line, and a long horizontal or vertical stroke inside them catches an underline, strikethrough or
 * rule without mistaking a glyph's short stroke for a line across the page.
 * @module src/client/reading/inplace-background
 */
import type { UnitLine } from '../pdf/page-blocks.ts'

/** One pixel of a page raster: its channels 0–255 and its alpha straight, as a canvas reports them. */
export interface RasterPixel {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a: number
}

/** One rectangle of raster pixels, either decoded canvas bytes or fixture pixels. */
export type PixelRect = Uint8ClampedArray | readonly RasterPixel[]

/**
 * Reads the pixels of one rectangle of the page raster.
 *
 * This is the seam between the classification and the page image: the raster is decoded once into a canvas
 * and read as corner probes and one whole-box rectangle, so the classification needs no document.
 * @param x - left edge of the rectangle, in raster pixels.
 * @param y - top edge of the rectangle, in raster pixels.
 * @param width - width of the rectangle, in raster pixels.
 * @param height - height of the rectangle, in raster pixels.
 * @returns the rectangle's pixels as canvas bytes or fixture values, or undefined when the raster has none.
 */
export type PixelSampler = (x: number, y: number, width: number, height: number) => PixelRect | undefined

/** What a patch may paint under one line, as the raster measures the ground there. */
export type LineBackground =
  /** One opaque color of the page's own, as the CSS value the patch repaints it with. */
  | { readonly kind: 'color'; readonly css: string; readonly ink?: string | undefined }
  /** Ground the raster cannot prove flat and opaque, or a rule crosses: the line keeps its original words. */
  | { readonly kind: 'refuse' }

/**
 * Side of the square probed at each corner of a line box, in ems of the line's own type.
 *
 * A line box is widened past its glyphs by 0.18 em on the top and sides and 0.22 em at the bottom (see `page-blocks`),
 * and that pad is the one band of the box no glyph reaches. A probe of 0.16 em set 0.02 em inside the corner
 * stays within the pad on both axes, and still covers several pixels of a page rasterized at reading scale:
 * a 10-unit type size gives a probe of about 1.6 page-space units, which the raster's quality factor turns
 * into two to four pixels as the reader's display density raises it.
 */
const PROBE_EM = 0.16

/** Distance of a probe from the box's edges, in ems: the rim the pad's outer boundary antialiases into. */
const PROBE_INSET_EM = 0.02

/**
 * Distance, per channel, at which two pixels of one probe or two probes count as the same ground.
 *
 * A PNG holds one ground at exactly one triple, but the raster is scaled and re-encoded on its way to the
 * page, which moves a flat ground by a few levels; a page's paper drifts by about as much across a scan. A
 * colored fill, a rule, and a glyph's rim stand tens of levels away from paper and from each other, so they
 * stay apart from it and from one another.
 */
const SAME_GROUND = 12

/** Tighter scan tolerance so pale source ink and pale graphics stay distinct from the sampled ground. */
const SCAN_GROUND_TOLERANCE = 4

/**
 * Share of a probe one color must hold for the probe to be that ground.
 *
 * A corner nook holds one ground plus, at most, the anti-aliased rim of the pad: seven pixels in ten leave
 * room for that rim. Two grounds sharing the nook — a rule crossing the probe, the edge of a tint — split it
 * nearer half each, which is below this share, and a probe that holds no single ground refuses its line.
 */
const FLAT_SHARE = 0.7

/**
 * Corners of four that must report the same ground before the line is covered.
 *
 * A glyph's ink may reach one nook: a capital at the head of a line, a descender under it. One such nook
 * must not keep the whole paragraph untranslated. A rule or a fill the page paints across the line reaches
 * at least the two corners of one edge, which leaves two against two — and no majority, so the line keeps
 * its words.
 */
const AGREEING_CORNERS = 3

/** A rare source color is meaningful when glyph ownership cannot attribute it to the main glyph. */
const SOURCE_COLOR_MIN_PIXELS = 2

/** Share of a line box's width a horizontal stroke must cross to count as a rule. */
const HORIZONTAL_RULE_SHARE = 0.6

/** Share of a line box's height a vertical stroke must cross to count as a rule. */
const VERTICAL_RULE_SHARE = 0.85

/** Minimum raster pixels allowed around a word range for rounding and anti-aliased glyph rims. */
const WORD_RIM_MIN_PX = 3

/** Additional word-range rim per em of the line's type, for italic ink and high-DPI rounding. */
const WORD_RIM_EM = 0.05

/** One corner probe's verdict: the opaque ground it holds, or nothing when it holds no single ground. */
type Probe = { readonly r: number; readonly g: number; readonly b: number }

/**
 * One source color of the text mask: how often it appears, and the glyph boxes of the original words that
 * carry it.
 */
interface SourceColor {
  count: number
  readonly pixel: RasterPixel
  readonly boxes: Set<number>
  /** Mask pixels of this color that no original word box covers. */
  outside: number
  /** Mask pixels of this color that more than one word box covers, so no single glyph owns them. */
  shared: number
}

/** A rectangle of the raster, in raster pixels. */
interface ProbeRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/**
 * Classify the ground under one line box.
 * @param line - the original line's box and type size, in page-space units.
 * @param quality - raster pixels per page-space unit, the factor the page image was rendered at.
 * @param sample - the reader of the page raster's pixels.
 * @param textMask - optional reader of PDF.js's text-only raster in the same coordinates.
 * @returns the ground the patch paints — the page's paper, one sampled color, or a refusal when the raster
 * cannot prove one flat ground, a rule or foreign graphic crosses the box, or visible single-color text
 * cannot be proven from the raster and optional text mask.
 */
export function classifyLineBackground(line: UnitLine, quality: number, sample: PixelSampler, textMask?: PixelSampler): LineBackground {
  const probes = cornerProbes(line, quality)
  if (probes === undefined) return { kind: 'refuse' }
  const held: Probe[] = []
  for (const probe of probes) {
    const ground = probeGround(sample(probe.x, probe.y, probe.width, probe.height))
      ?? probeGround(sample(probe.x, probe.y, 1, 1))
    if (ground !== undefined) held.push(ground)
  }
  if (held.length < AGREEING_CORNERS) return { kind: 'refuse' }
  const ground = dominantProbe(held)
  if (ground === undefined) return { kind: 'refuse' }
  const ink = scanLine(line, quality, sample, ground, textMask)
  if (ink === undefined) return { kind: 'refuse' }
  const background = groundOf(held, ground)
  return ink === null ? background : {
    ...background,
    ink: ink.a === 255
      ? `rgb(${String(ink.r)}, ${String(ink.g)}, ${String(ink.b)})`
      : `rgba(${String(ink.r)}, ${String(ink.g)}, ${String(ink.b)}, ${String(ink.a / 255)})`,
  }
}

/**
 * The four squares probed at one line box's corners, in raster pixels.
 *
 * The probes sit inside the box's own edges, in the anti-alias pad a line of type leaves empty, so each one
 * reads the ground where the page paints it rather than the glyphs the layer is replacing; a box too small to
 * hold a probe in each corner has no nook to measure.
 * @param line - the original line's box and type size, in page-space units.
 * @param quality - raster pixels per page-space unit.
 * @returns the four probe rectangles, or undefined when the box holds no probe in each corner.
 */
function cornerProbes(line: UnitLine, quality: number): readonly ProbeRect[] | undefined {
  if (!(quality > 0)) return undefined
  const side = Math.max(1, Math.round(PROBE_EM * line.fontSize * quality))
  const inset = PROBE_INSET_EM * line.fontSize
  const left = Math.round((line.rect.x + inset) * quality)
  const top = Math.round((line.rect.y + inset) * quality)
  const right = Math.round((line.rect.x + line.rect.width - inset) * quality) - side
  const bottom = Math.round((line.rect.y + line.rect.height - inset) * quality) - side
  if (right < left || bottom < top) return undefined
  return [
    { x: left, y: top, width: side, height: side },
    { x: right, y: top, width: side, height: side },
    { x: left, y: bottom, width: side, height: side },
    { x: right, y: bottom, width: side, height: side },
  ]
}

/**
 * The ground one probe holds.
 *
 * The probe's median pixel is the ground it mostly shows — the median rather than the mean, so a rim of
 * contrasting pixels cannot drag the answer off the ground. The probe is that ground only when enough of its
 * pixels sit within {@link SAME_GROUND} of the median; a probe split between two grounds has no median most
 * of it shares, and reports nothing.
 * @param pixels - the probe's pixels, or undefined when the raster has none there.
 * @returns the ground the probe holds, or undefined when it holds no single ground.
 */
function probeGround(pixels: PixelRect | undefined): Probe | undefined {
  if (pixels === undefined) return undefined
  const count = pixelCount(pixels)
  if (count === 0) return undefined
  const values = Array.from({ length: count }, (_, index) => pixelAt(pixels, index))
  const middle: RasterPixel = {
    r: median(values.map(pixel => pixel.r)),
    g: median(values.map(pixel => pixel.g)),
    b: median(values.map(pixel => pixel.b)),
    a: median(values.map(pixel => pixel.a)),
  }
  const same = values.filter(pixel => within(pixel, middle))
  if (same.length / values.length < FLAT_SHARE) return undefined
  const alpha = mean(same.map(pixel => pixel.a))
  // An RGB patch cannot reproduce a translucent ground. Production PDF.js fills an opaque white canvas,
  // so a partial-alpha sample is either another raster source or unreadable ground and keeps the original.
  if (alpha !== 255) return undefined
  return { r: mean(same.map(pixel => pixel.r)), g: mean(same.map(pixel => pixel.g)), b: mean(same.map(pixel => pixel.b)) }
}

/** The ground at least three corners agree on. */
function dominantProbe(probes: readonly Probe[]): Probe | undefined {
  let winning: Probe | undefined
  let agreeing = 0
  for (const candidate of probes) {
    const count = probes.filter(other => sameProbe(candidate, other)).length
    if (winning === undefined || count > agreeing) {
      winning = candidate
      agreeing = count
    }
  }
  return agreeing < AGREEING_CORNERS ? undefined : winning
}

/** The color the patch paints for the corners' agreed ground. */
function groundOf(probes: readonly Probe[], winning: Probe): Extract<LineBackground, { kind: 'color' }> {
  const shared = probes.filter(probe => sameProbe(probe, winning))
  const red = Math.round(mean(shared.map(probe => probe.r)))
  const green = Math.round(mean(shared.map(probe => probe.g)))
  const blue = Math.round(mean(shared.map(probe => probe.b)))
  return { kind: 'color', css: `rgb(${String(red)}, ${String(green)}, ${String(blue)})` }
}

/** Scan one line for foreign graphics and return its dominant source ink, or undefined when it must keep original. */
function scanLine(line: UnitLine, quality: number, sample: PixelSampler, ground: Probe, textMask?: PixelSampler): RasterPixel | null | undefined {
  const left = Math.floor(line.rect.x * quality)
  const top = Math.floor(line.rect.y * quality)
  const right = Math.ceil((line.rect.x + line.rect.width) * quality)
  const bottom = Math.ceil((line.rect.y + line.rect.height) * quality)
  const width = right - left
  const height = bottom - top
  if (width <= 0 || height <= 0) return undefined
  const pixels = sample(left, top, width, height)
  const count = pixels === undefined ? 0 : pixelCount(pixels)
  if (pixels === undefined || count !== width * height) return undefined
  const mask = textMask?.(left, top, width, height)
  if (textMask !== undefined && (mask === undefined || pixelCount(mask) !== count)) return undefined
  const rim = Math.max(WORD_RIM_MIN_PX, Math.ceil(line.fontSize * quality * WORD_RIM_EM))
  const glyphs = (line.glyphBoxes ?? []).map(box => ({
    left: Math.floor(box.x * quality),
    top: Math.floor(box.y * quality),
    right: Math.ceil((box.x + box.width) * quality),
    bottom: Math.ceil((box.y + box.height) * quality),
  }))
  const words = glyphs.map(box => ({
    left: box.left - rim,
    top: box.top - rim,
    right: box.right + rim,
    bottom: box.bottom + rim,
  }))
  /**
   * The original word boxes one raster pixel falls in.
   *
   * Two boxes can both claim one pixel: each box is rounded out to whole pixels, and a small glyph beside
   * large type — a 3-pt dot at the end of 40-pt capitals — can sit under the larger word's padded box. The
   * first index alone cannot name the pixel's glyph: it would attribute the pixel to that word's color and
   * leave the other word's glyph out of the classification.
   * @param index - the pixel's offset in the scanned window.
   * @returns the indexes of every word box carrying the pixel, in box order; empty when none does.
   */
  const glyphBoxesAt = (index: number): number[] => {
    const x = left + index % width
    const y = top + Math.floor(index / width)
    const carrying: number[] = []
    for (let box = 0; box < glyphs.length; box += 1) {
      const rect = glyphs[box]
      if (rect !== undefined && x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom) carrying.push(box)
    }
    return carrying
  }
  let maskColor: RasterPixel | undefined
  let maskAmbiguous = false
  if (mask !== undefined) {
    const levels = new Map<number, Map<number, { count: number; pixel: RasterPixel }>>()
    const sourceColors = new Map<number, SourceColor>()
    for (let index = 0; index < count; index += 1) {
      const alpha = channelAt(mask, index, 3)
      if (alpha <= 0) continue
      const pixel = { r: channelAt(mask, index, 0), g: channelAt(mask, index, 1), b: channelAt(mask, index, 2), a: alpha }
      const color = (pixel.r << 16) | (pixel.g << 8) | pixel.b
      const carrying = glyphBoxesAt(index)
      const box = carrying[0] ?? -1
      const shared = carrying.length > 1
      const sourceHeld = sourceColors.get(color)
      if (sourceHeld === undefined) {
        sourceColors.set(color, {
          count: 1,
          pixel,
          boxes: new Set(box < 0 || shared ? [] : [box]),
          outside: box < 0 ? 1 : 0,
          shared: shared ? 1 : 0,
        })
      } else {
        sourceHeld.count += 1
        if (box < 0) sourceHeld.outside += 1
        else if (shared) sourceHeld.shared += 1
        else sourceHeld.boxes.add(box)
      }
      const colors = levels.get(alpha) ?? new Map<number, { count: number; pixel: RasterPixel }>()
      const held = colors.get(color)
      colors.set(color, { count: (held?.count ?? 0) + 1, pixel })
      levels.set(alpha, colors)
    }
    // Ambiguity belongs to the whole mask: a minority source can sit below an opaque core or above a
    // translucent one. Near RGB values are one source after canvas rounding.
    const orderedColors = [...sourceColors.values()].sort((left, right) => (
      right.count - left.count
      || left.pixel.r - right.pixel.r
      || left.pixel.g - right.pixel.g
      || left.pixel.b - right.pixel.b
    ))
    const sourceGroups: SourceColor[] = []
    for (const held of orderedColors) {
      const group = sourceGroups.find(candidate => sameSourceColor(candidate.pixel, held.pixel))
      if (group === undefined) {
        sourceGroups.push({
          count: held.count, pixel: held.pixel, boxes: new Set(held.boxes), outside: held.outside, shared: held.shared,
        })
      } else {
        group.count += held.count
        group.outside += held.outside
        group.shared += held.shared
        for (const box of held.boxes) group.boxes.add(box)
      }
    }
    const main = sourceGroups.reduce<SourceColor | undefined>(
      (largest, group) => largest === undefined || group.count > largest.count ? group : largest,
      undefined,
    )
    // A rare color confined to boxes the main color never reaches is a separately painted glyph.
    const hasOwnGlyphBox = (group: SourceColor): boolean => main !== undefined
      && group.outside === 0
      && group.shared === 0
      && group.boxes.size > 0
      && [...group.boxes].every(box => !main.boxes.has(box))
    // Unowned pixels cannot be attributed to the main glyph, so a rare color there is visible page ink.
    const hasUnprovenGlyph = (group: SourceColor): boolean => group.count < SOURCE_COLOR_MIN_PIXELS
      && (group.outside > 0 || group.shared > 0)
    let meaningfulGroups = 0
    for (const group of sourceGroups) {
      if (group.count >= SOURCE_COLOR_MIN_PIXELS || hasOwnGlyphBox(group) || hasUnprovenGlyph(group)) meaningfulGroups += 1
      if (meaningfulGroups > 1) {
        maskAmbiguous = true
        break
      }
    }
    const source = sourceGroups.find(group => group.count >= SOURCE_COLOR_MIN_PIXELS)
    if (source === undefined) {
      maskAmbiguous = true
    } else if (!maskAmbiguous) {
      for (const alpha of [...levels.keys()].sort((left, right) => right - left)) {
        const colors = levels.get(alpha)
        if (colors === undefined) continue
        const total = [...colors.values()].reduce((sum, held) => sum + held.count, 0)
        // A lone pixel of the proven source color is its alpha layer's whole candidate.
        const minimum = Math.min(Math.max(SOURCE_COLOR_MIN_PIXELS, total * 0.05), total)
        const candidates = [...colors.values()].filter(held => (
          held.count >= minimum
          && sameSourceColor(held.pixel, source.pixel)
        ))
        const held = candidates.sort((left, right) => right.count - left.count)[0]
        if (held !== undefined) {
          maskColor = held.pixel
          break
        }
      }
    }
    if (maskColor === undefined) maskAmbiguous = true
  }
  const maskMatchesAt = (index: number): boolean => {
    if (mask === undefined) return true
    const alpha = channelAt(mask, index, 3)
    if (alpha === 0) return false
    const red = channelAt(mask, index, 0)
    const green = channelAt(mask, index, 1)
    const blue = channelAt(mask, index, 2)
    const coverage = alpha / 255
    const source = [red, green, blue]
    const groundChannels = [ground.r, ground.g, ground.b]
    const actual = [channelAt(pixels, index, 0), channelAt(pixels, index, 1), channelAt(pixels, index, 2)]
    return actual.every((channel, index) => {
      const expected = groundChannels[index]! + (source[index]! - groundChannels[index]!) * coverage
      return Math.abs(channel - expected) <= 24
    })
  }
  if (mask !== undefined) {
    if (maskAmbiguous) return undefined
    const strictGroundAt = (index: number): boolean => channelAt(pixels, index, 3) === 255
      && Math.abs(channelAt(pixels, index, 0) - ground.r) <= 1
      && Math.abs(channelAt(pixels, index, 1) - ground.g) <= 1
      && Math.abs(channelAt(pixels, index, 2) - ground.b) <= 1
    let hasInk = false
    for (let index = 0; index < count; index += 1) {
      if (strictGroundAt(index)) continue
      hasInk = true
      const x = left + index % width
      const y = top + Math.floor(index / width)
      const insideWord = words.some(word => x >= word.left && x < word.right && y >= word.top && y < word.bottom)
      if (!insideWord && !isolatedRimPixelAt(pixels, index, width, height, ground, x, y, words)) return undefined
      if (!maskMatchesAt(index)) return undefined
    }
    for (let index = 0; index < count; index += 1) {
      if (channelAt(mask, index, 3) >= 16 && !maskMatchesAt(index)) return undefined
    }
    if (!hasInk && line.text?.trim() !== '') return undefined
    return hasInk ? maskColor ?? null : null
  }
  const components = labelComponents(pixels, width, height, ground)
  if (components.primary === 0) return null
  const em = Math.max(1, line.fontSize * quality)
  const glyphText = line.text?.trim()
  const detectSparsePatterns = glyphText === undefined || /[\p{L}\p{N}]/u.test(glyphText)
  const singleHan = glyphText !== undefined && /^\p{Script=Han}$/u.test(glyphText)
  const singleGlyph = glyphText !== undefined && /^[\p{L}\p{N}@]$/u.test(glyphText)
  const strokeOrientation = glyphText === '一' ? 'horizontal'
    : glyphText === '丨' || glyphText === '亅' ? 'vertical'
      : undefined
  const glyphWidth = Math.max(0, ...glyphs.map(box => box.right - box.left))
  const glyphHeight = Math.max(0, ...glyphs.map(box => box.bottom - box.top))
  const narrowGlyph = glyphWidth <= glyphHeight * 0.8
  const strokeSpan = strokeOrientation === undefined
    ? 0
    : Math.max(0, ...words.map(word => strokeOrientation === 'horizontal' ? word.right - word.left : word.bottom - word.top))
  const strokeMinimum = Math.max(2, Math.ceil(em * 0.15))
  const horizontalMinimum = Math.max(2, Math.ceil(Math.min(width * HORIZONTAL_RULE_SHARE, em * 1.5)))
  const verticalMinimum = Math.max(2, Math.ceil(Math.min(height * VERTICAL_RULE_SHARE, em * 1.25)))
  const slenderVerticalMinimum = Math.max(2, Math.floor(verticalMinimum * 0.75))
  // A solid graphic can sit inside a word box without spanning the line like a rule. Requiring both a
  // horizontal and a vertical run catches filled rectangles while ordinary glyph strokes stay thin.
  const solidHorizontalMinimum = Math.max(2, Math.ceil(em * 0.1))
  const solidVerticalMinimum = Math.max(2, Math.ceil(em * 0.12))
  const shortHorizontalMinimum = Math.max(3, Math.ceil(em * 0.75))
  const chromaticBarMinimum = Math.max(3, Math.ceil(em * 0.25))
  const barHeightMaximum = Math.max(2, Math.ceil(em * 0.4))
  // Two-dimensional textures alternate on both axes; one-dimensional stripes also change hue.
  const verticalRuns = new Uint16Array(width)
  const verticalSpans = new Uint16Array(width)
  const verticalPrevious = new Uint32Array(width)
  const verticalBeforePrevious = new Uint32Array(width)
  const verticalAlternations = new Uint16Array(width)
  const verticalChromaticAlternations = new Uint16Array(width)
  const inkCounts = new Map<number, number>()
  const inkPositions = new Set<number>()
  const solidGraphics = new Map<number, boolean>()
  let horizontalRun = 0
  let horizontalSpan = 0
  let horizontalPrevious = -1
  let horizontalBeforePrevious = -1
  let horizontalAlternations = 0
  let horizontalChromaticAlternations = 0
  for (let index = 0; index < count; index += 1) {
    const column = index % width
    if (column === 0) {
      horizontalRun = 0
      horizontalSpan = 0
      horizontalPrevious = -1
      horizontalBeforePrevious = -1
      horizontalAlternations = 0
      horizontalChromaticAlternations = 0
    }
    if (isGroundAt(pixels, index, ground)) {
      horizontalRun = 0
      horizontalSpan = 0
      horizontalPrevious = -1
      horizontalBeforePrevious = -1
      horizontalAlternations = 0
      horizontalChromaticAlternations = 0
      verticalRuns[column] = 0
      verticalSpans[column] = 0
      verticalPrevious[column] = 0
      verticalBeforePrevious[column] = 0
      verticalAlternations[column] = 0
      verticalChromaticAlternations[column] = 0
      continue
    }
    const x = left + column
    const y = top + Math.floor(index / width)
    let insideWord = false
    for (const word of words) {
      if (x >= word.left && x < word.right && y >= word.top && y < word.bottom) {
        insideWord = true
        break
      }
    }
    if (!insideWord && !isolatedRimPixelAt(pixels, index, width, height, ground, x, y, words)) return undefined
    if (!maskMatchesAt(index)) return undefined
    const primary = components.labels[index] === components.primary
    const componentSize = components.sizes[(components.labels[index] ?? 1) - 1] ?? 0
    const primarySize = components.sizes[components.primary - 1] ?? 0
    const componentBounds = components.bounds[(components.labels[index] ?? 1) - 1]
    const primaryBounds = components.bounds[components.primary - 1]
    const componentWidth = componentBounds === undefined ? 0 : componentBounds.right - componentBounds.left + 1
    const componentHeight = componentBounds === undefined ? 0 : componentBounds.bottom - componentBounds.top + 1
    const primaryWidth = primaryBounds === undefined ? 0 : primaryBounds.right - primaryBounds.left + 1
    const primaryHeight = primaryBounds === undefined ? 0 : primaryBounds.bottom - primaryBounds.top + 1
    const orientedStroke = singleHan && strokeOrientation === 'horizontal'
      && componentWidth >= strokeSpan * 0.2 && componentHeight <= strokeMinimum
      || singleHan && strokeOrientation === 'vertical'
        && componentHeight >= strokeSpan * 0.2 && componentWidth <= strokeMinimum
    const repeatedStroke = !primary && singleHan && componentSize >= primarySize * 0.3
      && (componentWidth >= primaryWidth * 0.3 || componentHeight >= primaryHeight * 0.3)
    const explainableBar = orientedStroke || repeatedStroke || (!primary && singleGlyph && componentSize <= 4)
    const squareSize = components.squares[index] ?? 0
    const squareLeft = column - squareSize + 1
    const squareTop = Math.floor(index / width) - squareSize + 1
    const touchesComponentEdge = componentBounds !== undefined
      && (squareLeft === componentBounds.left || squareLeft + squareSize - 1 === componentBounds.right
        || squareTop === componentBounds.top || squareTop + squareSize - 1 === componentBounds.bottom)
    const thinStem = squareSize <= em * 0.3
    if (squareSize >= Math.max(3, Math.ceil(em * 0.25)) && touchesComponentEdge && !thinStem) return undefined
    const oversizedStroke = singleHan && strokeOrientation === 'horizontal' && componentWidth > em * 1.1
      || singleHan && strokeOrientation === 'vertical' && componentHeight > em * 1.2
    if (oversizedStroke) return undefined
    inkPositions.add(index)
    if (detectSparsePatterns) {
      if (sparseGridAt(pixels, index, width, height, ground)) return undefined
      for (const direction of [1, width, width + 1, width - 1]) {
        for (const step of [1, 2, 4, 8, 16]) {
          if (step === 1) continue
          const delta = direction * step
          const first = index - delta
          const second = index - delta * 2
          const third = index - delta * 3
          const fourth = index - delta * 4
          if (first < 0 || second < 0 || third < 0 || fourth < 0) continue
          if (!inkPositions.has(first) || !inkPositions.has(second) || !inkPositions.has(third) || !inkPositions.has(fourth)) continue
          let sparse = true
          for (const start of [fourth, third, second, first]) {
            for (let offset = 1; offset < step; offset += 1) {
              if (!isGroundAt(pixels, start + direction * offset, ground)) {
                sparse = false
                break
              }
            }
            if (!sparse) break
          }
          if (sparse && samePixelAt(pixels, index, first) && samePixelAt(pixels, index, second)
            && samePixelAt(pixels, index, third) && samePixelAt(pixels, index, fourth)) return undefined
        }
      }
    }
    const red = channelAt(pixels, index, 0)
    const green = channelAt(pixels, index, 1)
    const blue = channelAt(pixels, index, 2)
    const color = (red << 16) | (green << 8) | blue
    inkCounts.set(color, (inkCounts.get(color) ?? 0) + 1)
    horizontalSpan += 1
    verticalSpans[column] = (verticalSpans[column] ?? 0) + 1
    if (horizontalBeforePrevious !== -1
      && samePixelAt(pixels, index, horizontalBeforePrevious)
      && !samePixelAt(pixels, index, horizontalPrevious)) {
      horizontalAlternations += 1
      if (multicolorPixelsDiffer(pixels, index, horizontalPrevious)) horizontalChromaticAlternations += 1
    }
    horizontalRun = horizontalPrevious === index - 1 && samePixelAt(pixels, index, horizontalPrevious)
      ? horizontalRun + 1
      : 1
    horizontalBeforePrevious = horizontalPrevious
    horizontalPrevious = index
    if (horizontalRun >= horizontalMinimum) return undefined
    if (horizontalRun >= 3 && hollowRectangleAt(pixels, index, width, height, ground, horizontalRun)) return undefined
    const previous = verticalPrevious[column] ?? 0
    const beforePrevious = verticalBeforePrevious[column] ?? 0
    if (beforePrevious !== 0
      && samePixelAt(pixels, index, beforePrevious - 1)
      && !samePixelAt(pixels, index, previous - 1)) {
      verticalAlternations[column] = (verticalAlternations[column] ?? 0) + 1
      if (multicolorPixelsDiffer(pixels, index, previous - 1)) {
        verticalChromaticAlternations[column] = (verticalChromaticAlternations[column] ?? 0) + 1
      }
    }
    const verticalRun = previous !== 0 && samePixelAt(pixels, index, previous - 1)
      ? (verticalRuns[column] ?? 0) + 1
      : 1
    verticalRuns[column] = verticalRun
    verticalBeforePrevious[column] = previous
    verticalPrevious[column] = index + 1
    if (verticalRun >= verticalMinimum) {
      const touchesEdge = y === top || y === bottom - 1 || y - top - verticalRun + 1 === 0
      if (!insideWord || touchesEdge) return undefined
    }
    if (!explainableBar && (!singleHan || !primary) && horizontalRun >= shortHorizontalMinimum
      && plainHorizontalBarAt(pixels, index, width, height, ground, horizontalRun, barHeightMaximum)) return undefined
    if (!explainableBar && (!singleHan || !primary) && horizontalRun >= chromaticBarMinimum && chromaticAt(pixels, index)
      && plainHorizontalBarAt(pixels, index, width, height, ground, horizontalRun, 1)) return undefined
    if (!explainableBar
      && ((horizontalRun >= solidHorizontalMinimum && verticalRun >= solidVerticalMinimum)
        || (horizontalRun === 1 && verticalRun >= (primary ? Math.max(2, Math.ceil(em * 0.6)) : 2)))) {
      const graphic = solidGraphics.get(index)
        ?? solidGraphicAt(pixels, index, width, height, ground, solidGraphics, primary, primary && singleGlyph,
          primary && singleGlyph && (strokeOrientation === 'vertical' || narrowGlyph), strokeOrientation, strokeSpan, strokeMinimum)
      if (graphic) return undefined
    }
    const verticalPattern = (verticalAlternations[column] ?? 0) >= 3
      && (verticalAlternations[column] ?? 0) * 4 >= (verticalSpans[column] ?? 0)
    const horizontalPattern = horizontalAlternations >= 3
      || (horizontalAlternations >= 2 && horizontalSpan <= 6)
    if ((!singleGlyph || !primary) && horizontalSpan >= 6 && (verticalSpans[column] ?? 0) >= 6
      && horizontalPattern && horizontalAlternations * 4 >= horizontalSpan && verticalPattern
      && horizontalSpan <= (verticalSpans[column] ?? 0) * 2
      && (verticalSpans[column] ?? 0) <= horizontalSpan * 2) return undefined
    const stripeAlternationMinimum = 3
    if ((!singleGlyph || !primary) && horizontalChromaticAlternations >= stripeAlternationMinimum
      && (horizontalChromaticAlternations * 2 + 1) * 5 >= horizontalSpan * 4) return undefined
    if ((!singleGlyph || !primary) && (verticalChromaticAlternations[column] ?? 0) >= stripeAlternationMinimum
      && ((verticalChromaticAlternations[column] ?? 0) * 2 + 1) * 5 >= (verticalSpans[column] ?? 0) * 4) return undefined
  }
  if (singleHan && inkPositions.size > 0) {
    let left = width
    let right = -1
    let top = height
    let bottom = -1
    for (const index of inkPositions) {
      const column = index % width
      const row = Math.floor(index / width)
      left = Math.min(left, column)
      right = Math.max(right, column)
      top = Math.min(top, row)
      bottom = Math.max(bottom, row)
    }
    const tooNarrow = strokeOrientation === 'vertical'
      ? bottom - top + 1 < em * 0.2
      : strokeOrientation === 'horizontal'
        ? right - left + 1 < em * 0.2
        : right - left + 1 < em * 0.2 || bottom - top + 1 < em * 0.2
    if (tooNarrow) return undefined
  }
  let dominant = -1
  let dominantScore = 0
  for (const [color, frequency] of inkCounts) {
    const distance = Math.max(
      Math.abs(((color >> 16) & 255) - ground.r),
      Math.abs(((color >> 8) & 255) - ground.g),
      Math.abs((color & 255) - ground.b),
    )
    const score = frequency * distance * distance
    if (score > dominantScore) {
      dominant = color
      dominantScore = score
    }
  }
  if (dominant < 0) return null
  const inkColor = maskColor ?? { r: (dominant >> 16) & 255, g: (dominant >> 8) & 255, b: dominant & 255, a: 255 }
  return inkColor
}

/** Labels connected ink and same-color square sizes for graphic detection. */
function labelComponents(pixels: PixelRect, width: number, height: number, ground: Probe): {
  readonly labels: Int32Array
  readonly sizes: readonly number[]
  readonly bounds: readonly { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }[]
  readonly squares: Uint16Array
  readonly primary: number
} {
  const labels = new Int32Array(width * height)
  const squares = new Uint16Array(width * height)
  const sizes: number[] = []
  const bounds: { left: number; top: number; right: number; bottom: number }[] = []
  let primary = 0
  for (let start = 0; start < labels.length; start += 1) {
    if (isGroundAt(pixels, start, ground)) continue
    const column = start % width
    const row = Math.floor(start / width)
    if (column > 0 && row > 0
      && samePixelAt(pixels, start, start - 1)
      && samePixelAt(pixels, start, start - width)
      && samePixelAt(pixels, start, start - width - 1)) {
      squares[start] = 1 + Math.min(squares[start - 1] ?? 0, squares[start - width] ?? 0, squares[start - width - 1] ?? 0)
    } else {
      squares[start] = 1
    }
    if (labels[start] !== 0) continue
    const label = sizes.length + 1
    const queue = [start]
    let left = width
    let top = height
    let right = -1
    let bottom = -1
    labels[start] = label
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor]
      if (current === undefined) continue
      const currentColumn = current % width
      const currentRow = Math.floor(current / width)
      left = Math.min(left, currentColumn)
      top = Math.min(top, currentRow)
      right = Math.max(right, currentColumn)
      bottom = Math.max(bottom, currentRow)
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue
          const x = currentColumn + dx
          const y = currentRow + dy
          if (x < 0 || x >= width || y < 0 || y >= height) continue
          const next = y * width + x
          if (labels[next] !== 0 || isGroundAt(pixels, next, ground)) continue
          labels[next] = label
          queue.push(next)
        }
      }
    }
    sizes.push(queue.length)
    bounds.push({ left, top, right, bottom })
    if (queue.length > (sizes[primary - 1] ?? 0)) primary = label
  }
  return { labels, sizes, bounds, squares, primary }
}

/** Whether isolated same-color pixels form at least a two-by-three grid with empty gaps. */
function sparseGridAt(pixels: PixelRect, index: number, width: number, height: number, ground: Probe): boolean {
  const column = index % width
  const row = Math.floor(index / width)
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue
      const x = column + dx
      const y = row + dy
      if (x < 0 || x >= width || y < 0 || y >= height) continue
      if (!isGroundAt(pixels, y * width + x, ground)) return false
    }
  }
  for (const horizontalStep of [2, 3, 4, 5, 6, 8, 12, 16]) {
    if (column + horizontalStep * 2 >= width) continue
    for (const verticalStep of [2, 3, 4, 5, 6, 8, 12, 16]) {
      if (row + verticalStep >= height) continue
      let grid = true
      for (const y of [row, row + verticalStep]) {
        for (const x of [column, column + horizontalStep, column + horizontalStep * 2]) {
          if (!samePixelAt(pixels, index, y * width + x)) {
            grid = false
            break
          }
        }
        if (!grid) break
      }
      if (!grid) continue
      let empty = true
      for (const y of [row, row + verticalStep]) {
        for (const x of [column, column + horizontalStep]) {
          for (let offset = 1; offset < horizontalStep && empty; offset += 1) {
            if (!isGroundAt(pixels, y * width + x + offset, ground)) empty = false
          }
        }
      }
      for (const x of [column, column + horizontalStep, column + horizontalStep * 2]) {
        for (let offset = 1; offset < verticalStep && empty; offset += 1) {
          if (!isGroundAt(pixels, (row + offset) * width + x, ground)) empty = false
        }
      }
      if (empty) return true
    }
  }
  return false
}

/** Number of pixels in either sampler representation. */
function pixelCount(pixels: PixelRect): number {
  return pixels instanceof Uint8ClampedArray ? pixels.length / 4 : pixels.length
}

/** One channel of one pixel, without allocating a pixel object. */
function channelAt(pixels: PixelRect, index: number, channel: number): number {
  if (pixels instanceof Uint8ClampedArray) return pixels[index * 4 + channel] ?? 0
  const pixel = pixels[index]
  if (pixel === undefined) return 0
  return channel === 0 ? pixel.r : channel === 1 ? pixel.g : channel === 2 ? pixel.b : pixel.a
}

/** One pixel as a value, used only for the four small corner probes. */
function pixelAt(pixels: PixelRect, index: number): RasterPixel {
  return {
    r: channelAt(pixels, index, 0),
    g: channelAt(pixels, index, 1),
    b: channelAt(pixels, index, 2),
    a: channelAt(pixels, index, 3),
  }
}

/** Whether a pixel is the flat ground the corners reported. */
function isGroundAt(pixels: PixelRect, index: number, ground: Probe): boolean {
  return channelAt(pixels, index, 3) === 255
    && Math.abs(channelAt(pixels, index, 0) - ground.r) <= SCAN_GROUND_TOLERANCE
    && Math.abs(channelAt(pixels, index, 1) - ground.g) <= SCAN_GROUND_TOLERANCE
    && Math.abs(channelAt(pixels, index, 2) - ground.b) <= SCAN_GROUND_TOLERANCE
}

/** Whether one isolated antialiased pixel sits just outside a word range. */
function isolatedRimPixelAt(
  pixels: PixelRect,
  index: number,
  width: number,
  height: number,
  ground: Probe,
  x: number,
  y: number,
  words: readonly { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }[],
): boolean {
  if (!words.some(word => x >= word.left - 1 && x < word.right + 1 && y >= word.top - 1 && y < word.bottom + 1)) {
    return false
  }
  const column = index % width
  const row = Math.floor(index / width)
  let inkNeighbors = 0
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    const neighborX = x + dx
    const neighborY = y + dy
    if (neighborX < 0 || neighborY < 0 || column + dx < 0 || column + dx >= width || row + dy < 0 || row + dy >= height) continue
    if (isGroundAt(pixels, index + dy * width + dx, ground)) continue
    if (!words.some(word => neighborX >= word.left && neighborX < word.right && neighborY >= word.top && neighborY < word.bottom)) {
      return false
    }
    inkNeighbors += 1
  }
  return inkNeighbors <= 1
}

/** Whether this horizontal run is a detached solid bar rather than a stroke joined to the rest of a glyph. */
function plainHorizontalBarAt(
  pixels: PixelRect,
  index: number,
  width: number,
  height: number,
  ground: Probe,
  run: number,
  heightMaximum: number,
): boolean {
  const column = index % width
  const row = Math.floor(index / width)
  let top = row
  let bottom = row
  for (let x = column - run + 1; x <= column; x += 1) {
    let columnTop = row
    let columnBottom = row
    while (columnTop > 0 && !isGroundAt(pixels, (columnTop - 1) * width + x, ground)) columnTop -= 1
    while (columnBottom + 1 < height && !isGroundAt(pixels, (columnBottom + 1) * width + x, ground)) columnBottom += 1
    top = Math.min(top, columnTop)
    bottom = Math.max(bottom, columnBottom)
    if (bottom - top + 1 > heightMaximum) return false
  }
  return isolatedBoundsAt(pixels, column - run + 1, top, column, bottom, width, height, ground)
}

/** Whether a candidate graphic's bounding box is isolated from surrounding ink. */
function isolatedBoundsAt(
  pixels: PixelRect,
  left: number,
  top: number,
  right: number,
  bottom: number,
  width: number,
  height: number,
  ground: Probe,
): boolean {
  for (let y = Math.max(0, top - 1); y <= Math.min(height - 1, bottom + 1); y += 1) {
    for (let x = Math.max(0, left - 1); x <= Math.min(width - 1, right + 1); x += 1) {
      if (x >= left && x <= right && y >= top && y <= bottom) continue
      if (!isGroundAt(pixels, y * width + x, ground)) return false
    }
  }
  return true
}

/** Whether a horizontal run is one edge of a small hollow rectangle. */
function hollowRectangleAt(pixels: PixelRect, index: number, width: number, height: number, ground: Probe, run: number): boolean {
  if (run < 3) return false
  const column = index % width
  const row = Math.floor(index / width)
  const left = column - run + 1
  for (let span = 3; span <= 16; span += 1) {
    for (const top of [row, row - span + 1]) {
      if (left < 0 || top < 0 || left + run > width || top + span > height) continue
      let border = true
      for (let y = top; y < top + span && border; y += 1) {
        for (let x = left; x < left + run; x += 1) {
          const edge = x === left || x === left + run - 1 || y === top || y === top + span - 1
          const neighbor = y * width + x
          if (edge ? !samePixelAt(pixels, index, neighbor) : !isGroundAt(pixels, neighbor, ground)) {
            border = false
            break
          }
        }
      }
      if (border && isolatedBoundsAt(pixels, left, top, left + run - 1, top + span - 1, width, height, ground)) return true
    }
  }
  return false
}

/** Whether the runs around this pixel form a filled, roughly square graphic rather than a glyph stroke. */
function solidGraphicAt(
  pixels: PixelRect,
  index: number,
  width: number,
  height: number,
  ground: Probe,
  cache: Map<number, boolean>,
  primaryComponent: boolean,
  glyphComponent: boolean,
  allowSlenderGlyph: boolean,
  strokeOrientation: 'horizontal' | 'vertical' | undefined,
  strokeSpan: number,
  strokeMinimum: number,
): boolean {
  const column = index % width
  const row = Math.floor(index / width)
  if (!chromaticAt(pixels, index)
    && Math.abs(channelAt(pixels, index, 0) - ground.r) <= SAME_GROUND
    && Math.abs(channelAt(pixels, index, 1) - ground.g) <= SAME_GROUND
    && Math.abs(channelAt(pixels, index, 2) - ground.b) <= SAME_GROUND) return false
  let rectLeft = column
  let rectRight = column
  let rectTop = row
  let rectBottom = row
  while (rectLeft > 0 && samePixelAt(pixels, index, index - (column - rectLeft + 1))) rectLeft -= 1
  while (rectRight + 1 < width && samePixelAt(pixels, index, index + (rectRight - column + 1))) rectRight += 1
  while (rectTop > 0 && samePixelAt(pixels, index, index - (row - rectTop + 1) * width)) rectTop -= 1
  while (rectBottom + 1 < height && samePixelAt(pixels, index, index + (rectBottom - row + 1) * width)) rectBottom += 1
  const rectWidth = rectRight - rectLeft + 1
  const rectHeight = rectBottom - rectTop + 1
  if (primaryComponent && strokeOrientation === 'horizontal' && rectWidth >= strokeSpan * 0.2 && rectHeight <= strokeMinimum) return false
  if (primaryComponent && strokeOrientation === 'vertical' && rectHeight >= strokeSpan * 0.2 && rectWidth <= strokeMinimum) return false
  if (rectWidth >= 3 && rectHeight >= 3) {
    if (isolatedBoundsAt(pixels, rectLeft, rectTop, rectRight, rectBottom, width, height, ground)) {
      let rectangle = true
      for (let y = rectTop; y <= rectBottom && rectangle; y += 1) {
        for (let x = rectLeft; x <= rectRight; x += 1) {
          if (!samePixelAt(pixels, index, y * width + x)) {
            rectangle = false
            break
          }
        }
      }
      if (rectangle && (chromaticAt(pixels, index)
        || (rectWidth <= rectHeight * 3 && rectHeight <= rectWidth * 3))) {
        for (let y = rectTop; y <= rectBottom; y += 1) {
          for (let x = rectLeft; x <= rectRight; x += 1) cache.set(y * width + x, true)
        }
        return true
      }
    }
  }
  const queue = [index]
  const seen = new Set(queue)
  let left = column
  let right = column
  let top = row
  let bottom = row
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor]
    if (current === undefined) continue
    const x = current % width
    const y = Math.floor(current / width)
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue
        const nextX = x + dx
        const nextY = y + dy
        if (nextX < 0 || nextX >= width || nextY < 0 || nextY >= height) continue
        const next = nextY * width + nextX
        if (seen.has(next) || !samePixelAt(pixels, index, next)) continue
        seen.add(next)
        queue.push(next)
        left = Math.min(left, nextX)
        right = Math.max(right, nextX)
        top = Math.min(top, nextY)
        bottom = Math.max(bottom, nextY)
      }
    }
  }
  const remember = (graphic: boolean): boolean => {
    for (const component of seen) cache.set(component, graphic)
    return graphic
  }
  const spanWidth = right - left + 1
  const spanHeight = bottom - top + 1
  if (!isolatedBoundsAt(pixels, left, top, right, bottom, width, height, ground)) return remember(false)
  let filled = 0
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const neighbor = y * width + x
      if (!isGroundAt(pixels, neighbor, ground) && samePixelAt(pixels, index, neighbor)) filled += 1
    }
  }
  const area = spanWidth * spanHeight
  if (spanWidth > spanHeight * 3 || spanHeight > spanWidth * 3) {
    if (primaryComponent && strokeOrientation === 'horizontal' && spanWidth >= strokeSpan * 0.2) return remember(false)
    if (primaryComponent && strokeOrientation === 'vertical' && spanHeight >= strokeSpan * 0.2) return remember(false)
    if (allowSlenderGlyph) return remember(false)
    if (chromaticAt(pixels, index)) return remember(filled * 5 >= area * 2)
    return remember(Math.min(spanWidth, spanHeight) < strokeMinimum)
  }
  if (filled === area && (spanWidth <= 2 || spanHeight <= 2) && !chromaticAt(pixels, index)) return remember(false)
  if (area <= 4 && !chromaticAt(pixels, index)) return remember(false)
  if (filled === area) return remember(true)
  if (spanWidth <= 5 && spanHeight <= 5) {
    for (const orientation of [0, 1, 2, 3]) {
      let triangle = true
      for (let y = top; y <= bottom && triangle; y += 1) {
        for (let x = left; x <= right; x += 1) {
          const dx = orientation % 2 === 0 ? x - left : right - x
          const dy = orientation < 2 ? y - top : bottom - y
          const expected = dx + dy < spanWidth
          const neighbor = y * width + x
          const painted = !isGroundAt(pixels, neighbor, ground) && samePixelAt(pixels, index, neighbor)
          if (painted !== expected) {
            triangle = false
            break
          }
        }
      }
      if (triangle) return remember(true)
    }
  }
  if (glyphComponent) return remember(false)
  if (!chromaticAt(pixels, index)) return remember(false)
  return remember(filled * 5 >= area * 2 && filled * 10 < area * 9)
}

/** Whether one pixel carries chromatic color rather than only luminance. */
function chromaticAt(pixels: PixelRect, index: number): boolean {
  const red = channelAt(pixels, index, 0)
  const green = channelAt(pixels, index, 1)
  const blue = channelAt(pixels, index, 2)
  return Math.max(red, green, blue) - Math.min(red, green, blue) > 24
}

/** Whether two pixels differ in hue rather than only in luminance. */
function multicolorPixelsDiffer(pixels: PixelRect, left: number, right: number): boolean {
  if (samePixelAt(pixels, left, right)) return false
  const redGreenLeft = channelAt(pixels, left, 0) - channelAt(pixels, left, 1)
  const redGreenRight = channelAt(pixels, right, 0) - channelAt(pixels, right, 1)
  const greenBlueLeft = channelAt(pixels, left, 1) - channelAt(pixels, left, 2)
  const greenBlueRight = channelAt(pixels, right, 1) - channelAt(pixels, right, 2)
  return Math.abs(redGreenLeft - redGreenRight) > 24 || Math.abs(greenBlueLeft - greenBlueRight) > 24
}

/** Whether two pixels carry one color, alpha included. */
function samePixelAt(pixels: PixelRect, left: number, right: number): boolean {
  return Math.abs(channelAt(pixels, left, 0) - channelAt(pixels, right, 0)) <= SAME_GROUND
    && Math.abs(channelAt(pixels, left, 1) - channelAt(pixels, right, 1)) <= SAME_GROUND
    && Math.abs(channelAt(pixels, left, 2) - channelAt(pixels, right, 2)) <= SAME_GROUND
    && Math.abs(channelAt(pixels, left, 3) - channelAt(pixels, right, 3)) <= SAME_GROUND
}

/** Whether two text-mask pixels carry one source RGB within raster rounding tolerance. */
function sameSourceColor(left: RasterPixel, right: RasterPixel): boolean {
  return Math.abs(left.r - right.r) <= SAME_GROUND
    && Math.abs(left.g - right.g) <= SAME_GROUND
    && Math.abs(left.b - right.b) <= SAME_GROUND
}

/**
 * Whether two probes report the same ground.
 * @param left - one corner's ground.
 * @param right - another corner's ground.
 * @returns whether the two corners show one ground.
 */
function sameProbe(left: Probe, right: Probe): boolean {
  return Math.abs(left.r - right.r) <= SAME_GROUND
    && Math.abs(left.g - right.g) <= SAME_GROUND
    && Math.abs(left.b - right.b) <= SAME_GROUND
}

/**
 * Whether a pixel sits within {@link SAME_GROUND} of a ground.
 * @param pixel - the pixel to place.
 * @param ground - the ground it is compared to.
 * @returns whether the pixel is that ground, its alpha included.
 */
function within(pixel: RasterPixel, ground: RasterPixel): boolean {
  return Math.abs(pixel.r - ground.r) <= SAME_GROUND
    && Math.abs(pixel.g - ground.g) <= SAME_GROUND
    && Math.abs(pixel.b - ground.b) <= SAME_GROUND
    && Math.abs(pixel.a - ground.a) <= SAME_GROUND
}

/**
 * The middle value of a list of channel values.
 * @param values - the channel values, in any order.
 * @returns their median, the middle one or the mean of the middle two.
 */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const value = sorted[middle] ?? 0
  if (sorted.length % 2 === 1) return value
  return (value + (sorted[middle - 1] ?? value)) / 2
}

/**
 * The mean of a list of channel values.
 * @param values - the channel values.
 * @returns their mean, or 0 for an empty list.
 */
function mean(values: readonly number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}
