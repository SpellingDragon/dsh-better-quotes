/**
 * The translation layer as text drawn over the pages: one patch over each original paragraph's line box and
 * the translated words set inside those boxes.
 *
 * The layer adds only what changes: the page card, its image, its lines, and its printed page number stay the
 * page's own. A translation line lands in the original line's own box, at that line's type size and in that
 * line's face, so the page's layout — a heading's size, a line inside a coloured banner — keeps its shape. A
 * patch repaints the ground the page painted in its box: the color the page's raster measured there, or the
 * card's paper. Two boxes of one block that meet within {@link SEAM_TOLERANCE} share one seam: it covers the
 * sliver between them and the ground both boxes prove, and nothing outside their shared span. A paragraph
 * whose translation is waiting, failed, blocked, or without geometry keeps the
 * original text visible and carries a mark as a generated attribute, never a text node. Source slices and
 * translations share one source-ordered projection, so a quotation measures the page in reading order. A
 * paragraph is blocked, not partly drawn, when its
 * translation cannot fill every line box of its block: a patch over a box with no words under it hides the
 * original line and shows paper.
 * A paragraph is blocked too when no shrink step down to the readable floor makes its line boxes hold what
 * their own faces paint there: a line hides what overflows it, so a word wider than its box would be drawn
 * and cut, and a line box too short for the face's font box starts the glyphs above the line's top or ends
 * them below its bottom. The faces are measured at the size each step sets, so the words land at the size
 * the faces hold them rather than keeping the original at the first size the ems fit.
 * A page whose layout cannot take a translation at all keeps its original too, and says so once, at the page.
 * @module src/client/reading/InPlaceLayer
 */
import type { CSSProperties, ReactNode } from 'react'
import type { Translate } from '@deepseek-ai/dsh-client-ui-slots'
import type { PageUnitRange, UnitBlock, UnitLine } from '../pdf/page-blocks.ts'
import { defaultAdvance, layoutInSlots, type AdvanceModel, type SlotLayout, type SlotText } from './inplace-fit.ts'
import { inplaceProjection, type ProjectionUnit } from './inplace-projection.ts'

/** Copy this layer draws: one word per standing a paragraph can keep. */
export type InPlaceLabelKey = 'translation.pendingMark' | 'translation.failedMark' | 'translation.blockedMark' | 'translation.complexMark'

/** One unit as the layer draws it: its standing and its translation when one landed. */
export interface InPlaceUnit {
  readonly id: string
  readonly status: 'missing' | 'failed' | 'ready'
  readonly text?: string | undefined
}

/** Vertical distance between the marks of paragraphs that have no place of their own on the page. */
const WAITING_MARK_STEP = 12

/**
 * Color a patch paints when the page's own ground is its paper, as the page card names it.
 *
 * A patch repaints whatever stood under the line box, so it must repaint the card's paper exactly: the token
 * is the card's own background, and a page image that has not landed yet leaves nothing but that paper.
 */
const PAPER_BACKGROUND = 'var(--bq-pdf-paper)'

/**
 * Largest page-space distance between the edges of two classified line boxes that one seam still closes.
 *
 * The extraction rounds each line box on its own, so two rows of one paragraph can end and begin a few
 * thousandths of a unit apart, or overlap by as much, and the page's original glyphs show through the
 * fractional row either edge leaves. A wider distance is a real gap between rows and keeps its original.
 */
const SEAM_TOLERANCE = 0.05

/**
 * Layer-pixel depth of proven ground a seam paints on each side of two meeting rectangles.
 *
 * Two rectangles that meet at a fractional edge paint a device row only partially, and the page's original
 * glyphs survive the remainder; one paint must cover that row whole. The seam therefore reaches into each
 * neighbouring rectangle, deep enough that a card scaling the layer down still leaves a whole device row of
 * proven ground on each side, and never deeper than either rectangle.
 */
const SEAM_DEPTH = 2

/** One unit as the layer draws it: the block it fills and the lines its words land on. */
export interface PlacedUnit {
  readonly id: string
  readonly block: UnitBlock
  readonly layout: SlotLayout
}

/** Type size, in px, a block's faces are measured at: an advance scales with the size, so one size serves all. */
const MEASURE_SIZE = 100

/** The context the faces are measured in, kept once the page answered with one. */
let measureContext: CanvasRenderingContext2D | undefined

/**
 * The 2D canvas context words are measured in.
 * @returns the page's context, created once, or undefined on a page that offers none.
 */
function measuringContext(): CanvasRenderingContext2D | undefined {
  if (measureContext !== undefined) return measureContext
  if (typeof document === 'undefined' || typeof CanvasRenderingContext2D === 'undefined') return undefined
  try {
    measureContext = document.createElement('canvas').getContext('2d') ?? undefined
  } catch {
    measureContext = undefined
  }
  return measureContext
}

/**
 * Set the face and type size the shared context measures at.
 *
 * The family is set as the value the line is painted with: quoting it would ask for a font named
 * `monospace`, which the page does not have, and the glyph would be measured in the face of the line
 * measured before it.
 * @param context - the page's measuring context.
 * @param size - type size, in page-space units, the words are measured at.
 * @param family - the face the line is set in, as the extraction named it.
 */
function measureIn(context: CanvasRenderingContext2D, size: number, family: string): boolean {
  try {
    context.font = `${String(size)}px ${family}`
    return true
  } catch {
    return false
  }
}

/**
 * Character advances in em as the block's own faces paint them.
 *
 * The em is a reserve, not a measurement: a display face may paint a character at nearly two em, and a layout
 * that trusts the reserve places a glyph the box then cuts. The page's own faces answer the width they paint
 * a character with, so every character takes the widest advance its block's faces give it, and never less than
 * the em the fitter reserves for it.
 * @param text - the translation whose characters are measured.
 * @param families - the faces the block's lines are set in; a line whose face the extraction does not name
 * inherits a family nothing here is asked about, and keeps the reserved em.
 * @returns the advances the layout measures with, or `defaultAdvance` on a page that cannot measure.
 */
function advancesOf(text: string, families: readonly string[]): AdvanceModel {
  const context = measuringContext()
  const named = new Set(families.filter(family => family !== ''))
  if (context === undefined || named.size === 0) return defaultAdvance
  const advances = new Map([...new Set(text)].map(character => [character, defaultAdvance(character)]))
  for (const family of named) {
    if (!measureIn(context, MEASURE_SIZE, family)) return defaultAdvance
    for (const [character, reserved] of advances) {
      let width: number
      try {
        width = context.measureText(character).width
      } catch {
        return defaultAdvance
      }
      const painted = width / MEASURE_SIZE
      if (painted > reserved) advances.set(character, painted)
    }
  }
  return character => advances.get(character) ?? defaultAdvance(character)
}

/** The box one line of words is painted in, in page-space units: the width it takes and the ink it draws. */
interface PaintedBox {
  /** Width the face advances the words by. */
  readonly width: number
  /** Distance the ink extends left of the line box; above zero, that ink is cut. */
  readonly left: number
  /** Ink the line paints right of its line box; past the box's width, that ink is cut. */
  readonly right: number
  /** Ink the line paints above the top of its line box; below zero, that ink is cut. */
  readonly top: number
  /** Ink the line paints below the bottom of its line box; past the box's height, that ink is cut. */
  readonly bottom: number
}

/**
 * The box one translated line is painted in, as the face the original line is set in paints it.
 *
 * A reserved em is what the fitter lays words out with, not what a face paints: Zapfino's W takes 1.885 em
 * and draws ink 1.875 em above the baseline and 0.5 em below it, so a line the page's own metrics sized at
 * 17.96 by 10.08 holds the W's width and cuts the glyph top and bottom.
 *
 * The height of the line box is not the ink either. The browser centres the face's font box in the line box
 * and stands the baseline on that box's ascent, so ink shorter than the line box still hangs past it: Times
 * New Roman's @ is 0.91 em of ink in a line set at one em, and the 1.107 em font box that line centres puts
 * the mark's foot below the line's bottom.
 * @param text - the translated line, verbatim.
 * @param size - type size the line is set at, in page-space units.
 * @param family - the face the line is set in; the extraction names none for some lines.
 * @param lineHeight - height of the line box the words are set in, in the same units as `size`.
 * @returns where the line paints its ink inside the line box, or undefined for a line with no named face and
 * for a page that offers no context to measure in — neither is measured here, and neither is refused for a
 * measurement never taken.
 */
function paintedBox(text: string, size: number, family: string, lineHeight: number): PaintedBox | undefined {
  const context = measuringContext()
  if (context === undefined || family === '' || !measureIn(context, size, family)) return undefined
  let metrics: TextMetrics
  try {
    metrics = context.measureText(text)
  } catch {
    return undefined
  }
  // The line box centres the face's font box, which puts the top of the font box its half-leading below the
  // line's top, and the baseline that box's ascent under that: the ink then runs from the baseline by the
  // ascent and the descent the glyphs themselves paint.
  const baseline = (lineHeight - metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2
    + metrics.fontBoundingBoxAscent
  return {
    width: metrics.width,
    left: metrics.actualBoundingBoxLeft ?? 0,
    right: metrics.actualBoundingBoxRight ?? metrics.width,
    top: baseline - metrics.actualBoundingBoxAscent,
    bottom: baseline + metrics.actualBoundingBoxDescent,
  }
}

/**
 * Whether every placed line stays inside the box it lands in as its own face paints it.
 *
 * The drawn line hides its overflow, so ink past the box's edge is lost rather than spilled: a box too narrow
 * cuts the end of a line, a box too short cuts the tops and tails of its glyphs — including where the ink
 * itself is shorter than the box, because the line is set at the leading that centres the face's font box above
 * it. A candidate the measure refuses is set one step smaller by the fitter, and the paragraph keeps its
 * original only when the floor's own line still paints past its box: a paragraph drawn in part is the
 * patch-with-no-words failure by another route.
 * @param lines - the original's line boxes, in reading order.
 * @param slots - the translated lines one candidate layout placed in those boxes, one per box.
 * @returns whether every line names a measurable face and stays inside its box.
 */
function paintedInside(lines: readonly UnitLine[], slots: readonly (SlotText | undefined)[]): boolean {
  for (const [index, slot] of slots.entries()) {
    const line = lines[index]
    if (slot === undefined || line === undefined) continue
    if (line.fontFamily === '') return false
    const painted = paintedBox(slot.text, slot.size, line.fontFamily, line.rect.height)
    if (painted === undefined) {
      if (typeof CanvasRenderingContext2D !== 'undefined') return false
      continue
    }
    if (painted.width > line.rect.width) return false
    if (painted.left > 0 || painted.right > line.rect.width) return false
    if (painted.top < 0 || painted.bottom > line.rect.height) return false
  }
  return true
}

/**
 * Decide whether one unit is drawn, and where its lines land.
 *
 * The same predicate decides what covers the page and what leaves the projection: a unit is drawn only
 * when its translation landed, its paragraph has a block, and the words fill every line box of that block.
 * A layout that leaves a box bare is refused here rather than drawn: the layer would paint that box over
 * the original line and show paper, and the projection would drop a line the reader can no longer read.
 * The words are measured in the faces their own block's lines are set in at every size the fitter tries, so a
 * box too narrow, or too short, for the glyph a face paints takes the next shrink step down to the readable
 * floor, and the paragraph keeps its original only when the floor's line overflows as well.
 * @param unit - the unit and its standing.
 * @param block - the page-space block of the paragraph, when its geometry could be derived.
 * @returns the placement, or undefined when the unit keeps its original text.
 */
export function placedUnit(unit: InPlaceUnit, block: UnitBlock | undefined): PlacedUnit | undefined {
  if (block === undefined || unit.status !== 'ready' || unit.text === undefined) return undefined
  const layout = layoutInSlots(
    block.lines.map(line => ({ width: line.rect.width, fontSize: line.fontSize })),
    unit.text,
    advancesOf(unit.text, block.lines.map(line => line.fontFamily)),
    // A fit in reserved ems is not yet a fit on the page: each candidate is measured in the face of its own
    // line at the size that step would draw it, and a paragraph whose words a face paints past their box
    // keeps the original only once no step above the floor holds them.
    slots => paintedInside(block.lines, slots),
  )
  // `fits` is a layout every line box of the block took words in, and one the faces hold at the size it
  // landed at; a blocked layout places nothing at all.
  if (!layout.fits || layout.slots.some(slot => slot === undefined)) return undefined
  return { id: unit.id, block, layout }
}

/** Props of the in-place translation layer of one page. */
export type InPlaceLayerProps = {
  /** Copy of the layer's marks. */
  readonly t: Translate<InPlaceLabelKey>
  /** Units of this page, in document order. */
  readonly units: readonly InPlaceUnit[]
  /** Page-space block of each placeable unit. */
  readonly blocks: ReadonlyMap<string, UnitBlock>
  /** Units whose geometry is known but unsafe to paint. */
  readonly unplaceable?: ReadonlySet<string> | undefined
  /** Whether the page keeps its original because its layout is not one column of prose. */
  readonly complex?: boolean | undefined
  /** Display width of the page card, divided by its page-space width. */
  readonly scale: number
  /** Page text and unit ranges, when the layer also carries the ordered reading projection. */
  readonly sourceText?: string | undefined
  readonly ranges?: readonly PageUnitRange[] | undefined
  /** Every body line, including source text that belongs to no translation unit. */
  readonly sourceLines?: readonly UnitLine[] | undefined
}

interface PreparedUnit {
  readonly unit: InPlaceUnit
  readonly block: UnitBlock | undefined
  readonly placed: PlacedUnit | undefined
  readonly unplaceable: boolean
}

/** Render one unit's patch and translation, or the mark that keeps its original. */
function unitOverlay(prepared: PreparedUnit, index: number, scale: number, t: Translate<InPlaceLabelKey>): ReactNode {
  const { unit, block, placed, unplaceable } = prepared
  if (placed === undefined) {
    // A paragraph without geometry is treated as untranslated; one whose block could not take its text is
    // blocked, and says so instead of reading as still waiting.
    const blocked = unplaceable || (unit.status === 'ready' && unit.text !== undefined && block !== undefined)
    const mark = unit.status === 'failed'
      ? t('translation.failedMark')
      : blocked ? t('translation.blockedMark')
      : t('translation.pendingMark')
    return (
      <div
        key={unit.id}
        className="bq-inplace-waiting"
        data-bq-inplace-waiting={unit.id}
        data-bq-mark={mark}
        style={block === undefined
          ? { top: index * WAITING_MARK_STEP }
          : { left: block.rect.x * scale, top: block.rect.y * scale }}
      />
    )
  }
  const drawn = placed.block
  // A seam closes a shared edge only where both rectangles prove the same ground; outer edges and real gaps stay untouched.
  const seams: ReactNode[] = []
  for (let index = 1; index < drawn.lines.length; index += 1) {
    const previous = drawn.lines[index - 1]
    const line = drawn.lines[index]
    if (previous === undefined || line === undefined) continue
    const ground = line.background ?? PAPER_BACKGROUND
    if ((previous.background ?? PAPER_BACKGROUND) !== ground) continue
    const gap = line.rect.y - (previous.rect.y + previous.rect.height)
    if (gap < -SEAM_TOLERANCE || gap > SEAM_TOLERANCE) continue
    const left = Math.max(previous.rect.x, line.rect.x)
    const right = Math.min(previous.rect.x + previous.rect.width, line.rect.x + line.rect.width)
    if (right <= left) continue
    const above = Math.min(SEAM_DEPTH, previous.rect.height * scale)
    const below = Math.min(SEAM_DEPTH, line.rect.height * scale)
    seams.push((
      <span
        key={`${String(previous.rect.x)},${String(previous.rect.y)}:${String(line.rect.x)},${String(line.rect.y)}`}
        className="bq-inplace-seam"
        data-bq-inplace-seam=""
        aria-hidden="true"
        style={{
          left: (left - drawn.rect.x) * scale,
          top: (previous.rect.y + previous.rect.height - drawn.rect.y) * scale - above,
          width: (right - left) * scale,
          height: above + gap * scale + below,
          background: ground,
        }}
      />
    ))
  }
  return (
    <div
      key={unit.id}
      className="bq-inplace-block"
      data-bq-inplace-block={unit.id}
      data-bq-unit={unit.id}
      data-bq-rect={`${String(drawn.rect.x)},${String(drawn.rect.y)},${String(drawn.rect.width)},${String(drawn.rect.height)}`}
      style={{
        left: drawn.rect.x * scale,
        top: drawn.rect.y * scale,
        width: drawn.rect.width * scale,
        height: drawn.rect.height * scale,
      }}
    >
      <p className="bq-inplace-text">
        {placed.layout.slots.map((slot, slotIndex) => {
          const line = drawn.lines[slotIndex]
          if (slot === undefined || line === undefined) return null
          return (
            <span
              key={slotIndex}
              className="bq-inplace-line"
              style={{
                left: (line.rect.x - drawn.rect.x) * scale,
                top: (line.rect.y - drawn.rect.y) * scale,
                width: line.rect.width * scale,
                height: line.rect.height * scale,
                fontSize: slot.size * scale,
                lineHeight: `${String(line.rect.height * scale)}px`,
                ...(line.fontFamily === '' ? {} : { fontFamily: line.fontFamily }),
                ...(line.color === undefined ? {} : { color: line.color }),
              }}
            >
              {slot.text}
            </span>
          )
        })}
      </p>
      {drawn.lines.map(line => {
        const ground = line.background ?? PAPER_BACKGROUND
        return (
          <span
            key={`${String(line.rect.x)},${String(line.rect.y)}`}
            className="bq-inplace-patch"
            data-bq-inplace-patch=""
            aria-hidden="true"
            style={{
              left: (line.rect.x - drawn.rect.x) * scale,
              top: (line.rect.y - drawn.rect.y) * scale,
              width: line.rect.width * scale,
              height: line.rect.height * scale,
              background: ground,
            }}
          />
        )
      })}
      {seams}
    </div>
  )
}

/**
 * Render the page's translation overlays and, when source ranges are supplied, its ordered projection.
 * @param props - the page's units, their blocks, source ranges, the page card's scale, and copy.
 * @returns source slices and unit overlays in document order, or one page-level mark for a complex page.
 */
export function InPlaceLayer({ units, blocks, unplaceable, complex = false, scale, t, sourceText, ranges, sourceLines = [] }: InPlaceLayerProps): ReactNode {
  const prepared: PreparedUnit[] = units.map(unit => ({
    unit,
    block: blocks.get(unit.id),
    placed: placedUnit(unit, blocks.get(unit.id)),
    unplaceable: unplaceable?.has(unit.id) === true,
  }))
  const byId = new Map(prepared.map(entry => [entry.unit.id, entry]))
  const source = sourceText === undefined
    ? null
    : <pre key="source" className="bq-pdf-text-plain">{sourceText}</pre>
  const projection = sourceText === undefined || ranges === undefined
    ? []
    : inplaceProjection(sourceText, prepared.map(entry => {
      const range = ranges.find(candidate => candidate.id === entry.unit.id)
      const projected: ProjectionUnit = {
        id: entry.unit.id,
        start: range?.start ?? 0,
        end: range?.end ?? 0,
        placed: entry.placed !== undefined,
      }
      return projected
    }))
  const sourceSlices = new Map<number, readonly {
    readonly text: string
    readonly geometry: CSSProperties
    readonly interactive: boolean
    readonly clipPath?: string
    readonly hidden?: boolean
    readonly holes?: readonly { readonly left: number; readonly top: number; readonly width: number; readonly height: number }[]
  }[]>()
  if (sourceText !== undefined && ranges !== undefined) {
    const regions: {
      readonly index: number
      readonly text: string
      readonly start: number
      readonly end: number
      readonly block: UnitBlock | undefined
      readonly lines: readonly UnitLine[]
      readonly interactive: boolean
      readonly previousBottom: number
      readonly nextTop: number | undefined
      readonly key: string
    }[] = []
    for (const [index, part] of projection.entries()) {
      if (part.kind !== 'source') continue
      const start = part.start
      const end = start + part.text.length
      const range = ranges.find(candidate => start >= candidate.start && start < candidate.end)
      const entry = range === undefined ? undefined : byId.get(range.id)
      const block = entry?.placed === undefined ? entry?.block : undefined
      const previous = ranges.flatMap(candidate => {
        const prior = byId.get(candidate.id)
        return candidate.end <= start && prior?.block !== undefined
          ? [(prior.block.rect.y + prior.block.rect.height) * scale]
          : []
      })
      const next = ranges.flatMap(candidate => {
        const following = byId.get(candidate.id)
        return candidate.start >= end && following?.block !== undefined
          ? [following.block.rect.y * scale]
          : []
      })
      const previousBottom = previous.length === 0 ? 0 : Math.max(...previous)
      const nextTop = next.length === 0 ? undefined : Math.min(...next)
      regions.push({
        index,
        text: part.text,
        start,
        end,
        block,
        lines: block === undefined
          ? sourceLines.filter(line => line.end > start && line.start < end)
          : block.lines.length > 0
            ? block.lines
            : [{ rect: block.rect, fontSize: 0, fontFamily: '', start, end }],
        interactive: part.text.trim() !== '',
        previousBottom,
        nextTop,
        key: `${String(previousBottom)}:${String(nextTop ?? '')}`,
      })
    }
    const counts = new Map<string, number>()
    const ordinals = new Map<string, number>()
    for (const region of regions) {
      if (!region.interactive || region.lines.length > 0) continue
      counts.set(region.key, (counts.get(region.key) ?? 0) + 1)
      ordinals.set(region.key, ordinals.get(region.key) ?? 0)
    }
    for (const region of regions) {
      if (!region.interactive) {
        sourceSlices.set(region.index, [{ text: region.text, geometry: { top: 0, height: 0 }, interactive: false }])
        continue
      }
      if (region.lines.length > 0) {
        const lines = region.lines
          .filter(line => line.end > region.start && line.start < region.end)
          .sort((left, right) => left.start - right.start || left.end - right.end)
        const slices: { text: string; geometry: CSSProperties; interactive: boolean }[] = []
        let cursor = region.start
        for (const line of lines) {
          const lineStart = Math.max(region.start, line.start, cursor)
          const lineEnd = Math.min(region.end, line.end)
          if (lineEnd <= lineStart) continue
          const gap = sourceText.slice(cursor, lineStart)
          if (slices.length > 0 && gap !== '') {
            const previous = slices.at(-1)
            if (previous !== undefined) previous.text += gap
          }
          const text = (slices.length === 0 ? gap : '') + sourceText.slice(lineStart, lineEnd)
          slices.push({
            text,
            geometry: {
              left: line.rect.x * scale,
              top: line.rect.y * scale,
              width: line.rect.width * scale,
              height: line.rect.height * scale,
            },
            interactive: text.trim() !== '',
          })
          cursor = lineEnd
        }
        if (cursor < region.end && slices.length > 0) {
          const last = slices.at(-1)
          if (last !== undefined) {
            last.text += sourceText.slice(cursor, region.end)
            last.interactive = last.text.trim() !== ''
          }
        }
        if (slices.length > 0) {
          sourceSlices.set(region.index, slices)
          continue
        }
      }
      const ordinal = ordinals.get(region.key) ?? 0
      ordinals.set(region.key, ordinal + 1)
      const count = Math.max(1, counts.get(region.key) ?? 1)
      let geometry: CSSProperties
      if (region.nextTop !== undefined) {
        const base = Math.max(0, region.previousBottom)
        const height = Math.max(0, region.nextTop - base) / count
        geometry = { top: base + ordinal * height, height }
      } else {
        const fraction = ordinal / count
        geometry = region.previousBottom > 0
          ? {
              top: `calc(${String(region.previousBottom)}px + ${String(fraction * 100)}% - ${String(region.previousBottom * fraction)}px)`,
              height: `calc(${String(100 / count)}% - ${String(region.previousBottom / count)}px)`,
            }
          : {
              top: `${String(fraction * 100)}%`,
              height: `${String(100 / count)}%`,
            }
      }
      sourceSlices.set(region.index, [{ text: region.text, geometry, interactive: region.nextTop === undefined || region.nextTop > region.previousBottom }])
    }
  }
  const occupied: {
    readonly index: number
    readonly sliceIndex: number
    readonly left: number
    readonly top: number
    readonly right: number
    readonly bottom: number
  }[] = []
  const pixels = (value: string | number | undefined): number | undefined => {
    if (typeof value === 'number') return value
    return typeof value === 'string' && /^\d+(?:\.\d+)?px$/.test(value) ? Number.parseFloat(value) : undefined
  }
  for (const [index, slices] of sourceSlices) {
    for (const [sliceIndex, slice] of slices.entries()) {
      if (!slice.interactive) continue
      const left = pixels(slice.geometry.left) ?? 0
      const top = pixels(slice.geometry.top) ?? 0
      const width = pixels(slice.geometry.width) ?? 0
      const height = pixels(slice.geometry.height) ?? 0
      const rect = { index, sliceIndex, left, top, right: left + width, bottom: top + height }
      for (const other of [...occupied]) {
        if (!(rect.left < other.right && other.left < rect.right
          && rect.top < other.bottom && other.top < rect.bottom)) continue
        const intersection = {
          left: Math.max(rect.left, other.left),
          top: Math.max(rect.top, other.top),
          right: Math.min(rect.right, other.right),
          bottom: Math.min(rect.bottom, other.bottom),
        }
        const covered = intersection.left <= other.left && intersection.top <= other.top
          && intersection.right >= other.right && intersection.bottom >= other.bottom
        const previous = sourceSlices.get(other.index)
        if (previous !== undefined) {
          sourceSlices.set(other.index, previous.map((item, position) => {
            if (position !== other.sliceIndex) return item
            if (covered) return { ...item, interactive: false, hidden: true }
            return {
              ...item,
              holes: [...(item.holes ?? []), {
                left: intersection.left - other.left,
                top: intersection.top - other.top,
                width: intersection.right - intersection.left,
                height: intersection.bottom - intersection.top,
              }],
            }
          }))
        }
        if (covered) occupied.splice(occupied.indexOf(other), 1)
      }
      occupied.push(rect)
    }
  }
  const content = complex
    ? [source, <div key="complex" className="bq-inplace-waiting" data-bq-inplace-waiting="" data-bq-mark={t('translation.complexMark')} />]
    : sourceText === undefined || ranges === undefined
      ? prepared.map((entry, index) => unitOverlay(entry, index, scale, t))
      : projection.map((part, index) => {
        if (part.kind === 'source') {
          return (sourceSlices.get(index) ?? []).map((slice, sliceIndex) => {
            const holes = slice.holes ?? []
            const clipPath = holes.length === 0 ? undefined : `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, ${holes.map(hole => (
              `${String(hole.left)}px ${String(hole.top)}px, ${String(hole.left + hole.width)}px ${String(hole.top)}px, ${String(hole.left + hole.width)}px ${String(hole.top + hole.height)}px, ${String(hole.left)}px ${String(hole.top + hole.height)}px`
            )).join(', ')})`
            // Covered text stays in the DOM so source offsets remain stable; only its paint and hit area leave.
            return (
              <div
                key={`source-${String(index)}-${String(sliceIndex)}`}
                className="bq-inplace-source-slice"
                style={{
                  ...slice.geometry,
                  clipPath,
                  display: slice.hidden ? 'none' : undefined,
                  pointerEvents: slice.interactive ? 'auto' : 'none',
                }}
              >
                <pre className="bq-pdf-text-plain" style={{ pointerEvents: slice.interactive ? 'auto' : 'none' }}>{slice.text}</pre>
              </div>
            )
          })
        }
        const entry = byId.get(part.id)
        return entry === undefined ? null : unitOverlay(entry, units.findIndex(unit => unit.id === part.id), scale, t)
      })
  return <div className="bq-inplace-layer" data-bq-inplace="">{content}</div>
}
