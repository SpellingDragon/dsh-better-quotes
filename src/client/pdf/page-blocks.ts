/**
 * Paragraph geometry over one page's PDF text content.
 *
 * The in-place translation layer draws a paragraph's translation where that paragraph sits on the page, so
 * it needs the page-space rectangles a unit occupies. PDF.js reports text runs as items with a transform and
 * a box; a unit is a character range of the page's extracted text, so the runs are walked once to reproduce
 * that text, and a unit's runs are the ones covering its range. A page whose runs cannot reproduce the
 * extracted text exactly yields no blocks: a translation drawn at a guessed rectangle would move the text
 * away from the paragraph it replaces, which is worse than keeping the original.
 * @module src/client/pdf/page-blocks
 */

/** One text run as PDF.js reports it: its string, placement, and box in PDF user space. */
export interface PdfTextItem {
  readonly str?: string | undefined
  /** `[a, b, c, d, e, f]`; the translation is `(e, f)` at the run's baseline. */
  readonly transform?: readonly number[] | undefined
  readonly width?: number | undefined
  readonly height?: number | undefined
  /** Font size of the run in page-space units; defaults to {@link PdfTextItem.height}. */
  readonly em?: number | undefined
  /** Font family the producer reports for the run, unaltered; absent when it names none. */
  readonly fontFamily?: string | undefined
  /** Whether the run is set in a monospace face — a code listing, not prose. */
  readonly monospace?: boolean | undefined
  /** Height of the font above its baseline, as a fraction of the font size. */
  readonly ascent?: number | undefined
  /** Depth of the font below its baseline, as a negative fraction of the font size. */
  readonly descent?: number | undefined
  readonly hasEOL?: boolean | undefined
}

/** A rectangle in page space with its origin at the page's top-left corner. */
export interface PageRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** One line of the original paragraph: the box a translation line is set in, and that line's type size. */
export interface UnitLine {
  /** The line's box on the page, in page space, widened past the glyphs so a patch swallows their edges. */
  readonly rect: PageRect
  /** Type size the original line is set at, in page-space units. */
  readonly fontSize: number
  /** Font family the original line is set in; empty when the extraction names none. */
  readonly fontFamily: string
  /** Inclusive start of the line's characters in the page's extracted text. */
  readonly start: number
  /** Exclusive end of the line's characters. */
  readonly end: number
  /** The line's extracted text, when geometry carries its source page. */
  readonly text?: string | undefined
  /**
   * Original glyph ranges before the patch pad, in page space.
   *
   * Background classification ignores the page's own words inside these ranges and refuses ink anywhere
   * else in the patch. Absent only for geometry that carries no runs.
   */
  readonly glyphBoxes?: readonly PageRect[] | undefined
  /**
   * Opaque ground color sampled under this line's box.
   *
   * The geometry derives no ground of its own: the layer fills this in after reading the page raster.
   */
  readonly background?: string | undefined
  /** Source text color sampled from the page raster, when the classifier can prove it. */
  readonly color?: string | undefined
}

/** Where one unit sits on its page. */
export interface UnitBlock {
  /** Union of the unit's line boxes. */
  readonly rect: PageRect
  /** One box per line of the unit, in reading order; each is a slot the translation fills. */
  readonly lines: readonly UnitLine[]
}

/**
 * Page ratios beyond which a page is not one column of prose.
 *
 * An in-place translation pours words through the page's line boxes in reading order, which is only the
 * page's own order on a single-column page. A multi-column page, a table, and a code listing each have a
 * structure the pour would scramble, so such a page keeps its original pixels and says so.
 */

/**
 * Narrowest gap, in page-space units, that separates the two cells of one row.
 *
 * A word space inside one line of body type is about a quarter of an em and narrower than this; the
 * narrowest gutter the gate must catch is 5 units between two 60-unit cells, so the boundary sits below it.
 * A gap at or above this one is the page's own structure — a table's two cells, or twin columns — and
 * pouring one paragraph through both sides would run their text together and cover the rules the page
 * paints between them. A table that sets its cells closer than this is still two cells; {@link twoLongCells}
 * decides that row on the length of its sides rather than on the gap, down to {@link COLUMN_CELL_GAP}.
 */
const COLUMN_GUTTER = 4

/** Share of the larger type size at which a gap becomes a column or table gutter. */
const COLUMN_GUTTER_EM = 0.4
/**
 * Narrowest gap, in page-space units, that stands between the two cells of a row set tighter than
 * {@link COLUMN_GUTTER}.
 *
 * One line of prose reports its face changes touching: a bold lead-in and the roman text after it are set
 * with no measurable gap, and a producer re-encoding a page may round the space between them down to a
 * fraction of a unit. Two runs that close on each other are one piece of text continuing across a face
 * change, so the narrow-gap test starts at this gap rather than at zero: a seam below it is never a cell
 * boundary however long its two sides are, and a row whose cells stand this far apart is still two cells.
 */
const COLUMN_CELL_GAP = 1
/**
 * Shortest side, in ems of its own type, of two runs that are one row's cells across a tighter gap.
 *
 * A table sets its cells as close as the rule between them allows, and that gap can be narrower than a
 * word space: two 60-unit cells of 10-unit type stand 2 units apart, which {@link COLUMN_GUTTER} alone
 * reads as one line of prose and pours one patch across, covering the rule and both cells. Both sides must
 * therefore carry text long enough to be a cell rather than the couple of words a word space separates,
 * measured as {@link twoLongCells} measures it, and a page misread this way keeps its own pixels, which is
 * the side the gate errs on.
 */
const COLUMN_CELL_EM = 6
/**
 * Shape of a table's short cell: a capitalized label of at most three letters, as a row of a table sets
 * `No` and `Yes`.
 *
 * A table's cells need not be long: two short answers on one baseline across a rule are a row of cells, and
 * {@link COLUMN_CELL_EM} alone would read them as prose and pour one patch across the rule and both cells.
 * Both sides of the row must have this shape, so the words a line of prose is split into at their word
 * spaces are not cells: a lowercase run is the continuation of a line, never a cell of a table.
 */
const SHORT_CELL_PATTERN = /^[A-Z][a-z]{0,2}$/
/**
 * Rows a page must split into two cells across a gutter to be columns.
 *
 * One row is enough. Two cells on one baseline across a gutter are one table row: the page may set that
 * row's rules and cell backgrounds, which a patch poured over the row covers, and the row's two cells are
 * two pieces of text that a single poured paragraph would run together. A page holding such a row therefore
 * keeps its pixels.
 */
const COLUMN_MIN_LINES = 1
const CODE_SHARE = 0.35

/** One layout segment of a page: the lines a translation unit is planned over. */
export interface PageSegment {
  /** Inclusive start of the segment's text in the page's extracted text. */
  readonly start: number
  /** Exclusive end of the segment's text. */
  readonly end: number
  /** The segment's lines, as the unit's placement uses them. */
  readonly lines: readonly UnitLine[]
  /** Union of the segment's line boxes. */
  readonly rect: PageRect
}

/** One page's segments and the page's layout verdict. */
export interface PageSegmentsResult {
  /** The segments, in reading order; none on a complex or unaligned page. */
  readonly segments: readonly PageSegment[]
  readonly layout: PageLayout
}

/** One page's text and runs, for segmentation before any unit is planned. */
export interface PageSegmentsInput {
  readonly text: string
  readonly items: readonly PdfTextItem[]
  readonly pageHeight: number
}

/** How much a segment tolerates before the next line starts a new one. */
const SEGMENT_GAP_RATIO = 3
const SEGMENT_SIZE_RATIO = 0.15
const SEGMENT_INDENT_RATIO = 1.5
const SEGMENT_INDENT_MIN = 4
/** One unit's character range within the page's extracted text. */
export interface PageUnitRange {
  readonly id: string
  /** Inclusive start offset into the page's extracted text. */
  readonly start: number
  /** Exclusive end offset into the page's extracted text. */
  readonly end: number
}

/** Input of one page's block derivation. */
export interface PageBlocksInput {
  /** The page's extracted text, the string both the plan and the reader address. */
  readonly text: string
  /** PDF.js text runs for the same page, in content order. */
  readonly items: readonly PdfTextItem[]
  /** Page height in the same page-space units as the items' boxes, needed to turn PDF's bottom-up y into a top-down offset. */
  readonly pageHeight: number
  /** Units that belong to this page, with their ranges into `text`. */
  readonly units: readonly PageUnitRange[]
}

/** How close in page-space units two baselines must be to count as one line. */
const LINE_TOLERANCE = 1.5

/**
 * Page margins, as fractions of the page's height, whose text is the page's own printed matter.
 *
 * A page's own printed folio and running head live in these bands; they are the page's pixels, not a
 * paragraph the translation replaces, and a patch over them would erase the number the page prints.
 * {@link bodyText} decides which runs of a band are printed matter and which reach in as body text.
 */
const MARGIN_TOP_RATIO = 0.05
const MARGIN_BOTTOM_RATIO = 0.07

/**
 * How much larger than the page's body type a run in a margin band must be to count as body text.
 *
 * A running head is set at or below the body's own size, while a chapter title that starts inside the top
 * band is set well above it; this ratio is what tells the title apart from the head.
 */
const MARGIN_HEADING_RATIO = 1.25

/**
 * Type size of a page's display matter, as a fraction of the page's own height.
 *
 * A page with no run outside its bands — a title page, a chapter opening — has no body type for
 * {@link MARGIN_HEADING_RATIO} to measure against, and the page's height is the scale left. Body type sits
 * near a sixtieth of a page's height (a 10pt face is 1.3% of a Letter page laid out at the runtime's 96/72
 * scale), and a display title is more than twice that; a page number and a running head are set at body
 * size, so they stay under this line and only their digits settle them.
 */
const MARGIN_TITLE_RATIO = 0.015

/**
 * A printed folio: the page number the page sets in its margin, in digits or in Roman numerals.
 *
 * Front matter numbers its pages in Roman numerals, which a book sets in either case — `xii` and `XII` are
 * the same folio — and such a run holds those letters and nothing else. A numeral alone does not make a
 * folio: {@link bodyText} asks first whether a banded run is set at the page's title size, on either scale,
 * and a title's numeral stays the page's own text.
 */
const FOLIO_PATTERN = /^(?:\d+|[ivxlcdm]+)$/i

/** A gap wider than this many ems separates two bands of a unit: a page break in the paragraph's flow. */
const BAND_GAP_RATIO = 3

/**
 * Narrowest line, in ems, that can hold a translated character at the readable floor.
 *
 * A line narrower than this is not flowing text — a lone figure label, a footnote mark, a drop cap — and no
 * Chinese character fits it. Such a line cannot be a slot, and a unit holding one cannot be poured without
 * leaving part of itself untranslated, so the unit keeps its original text and its pixels.
 */
const MIN_SLOT_EM = 0.85

/** Where one item landed in the reconstructed text and in page space. */
interface PlacedItem {
  readonly index: number
  readonly firstChar: number
  readonly lastChar: number
  /** The run's own string, as the extraction reports it. */
  readonly text: string
  /** Distance of the run's baseline from the page's top edge. */
  readonly baseline: number
  /** Height of the font above the baseline. */
  readonly ascent: number
  /** Depth of the font below the baseline. */
  readonly descent: number
  /** Font size of the run. */
  readonly em: number
  /** Height of the run's own box, as the extraction reports it. */
  readonly height: number
  readonly left: number
  readonly right: number
  /** Whether the run is set in a monospace face. */
  readonly monospace: boolean
  /** Face the run is set in; empty when the extraction names none. */
  readonly fontFamily: string
  /** Line number in content order, counting every reported line end including empty items. */
  readonly sourceLine: number
}

/** The reconstructed text of a page and the items that own its characters, or undefined when they disagree. */
function placeItems(input: PageBlocksInput): PlacedItem[] | undefined {
  let text = ''
  let sourceLine = 0
  const owner: number[] = []
  const placed: PlacedItem[] = []
  input.items.forEach((item, index) => {
    const str = item.str ?? ''
    const transform = item.transform
    const height = item.height ?? 0
    if (transform !== undefined && transform.length >= 6 && str !== '') {
      const baseline = input.pageHeight - (transform[5] ?? 0)
      const left = transform[4] ?? 0
      // An ascent/descent pair is the font's own box around the baseline; without one the run's
      // height stands above the baseline, which is the tighter box a bare extraction reports.
      const em = item.em ?? height
      const ascent = item.ascent !== undefined ? item.ascent * em : em
      const descent = item.descent !== undefined ? item.descent * em : 0
      placed.push({
        index,
        firstChar: text.length,
        lastChar: text.length + str.length,
        text: str,
        baseline,
        ascent,
        descent,
        em,
        height,
        left,
        right: left + (item.width ?? 0),
        monospace: item.monospace === true,
        fontFamily: item.fontFamily ?? '',
        sourceLine,
      })
    }
    text += str
    for (let offset = 0; offset < str.length; offset += 1) owner.push(index)
    if (item.hasEOL === true) {
      text += '\n'
      owner.push(-1)
      sourceLine += 1
    }
  })
  // The last run's line end is layout, not text: the extraction may or may not keep it.
  const withoutTrailingEol = text.endsWith('\n') ? text.slice(0, -1) : text
  return withoutTrailingEol === input.text || text === input.text ? placed : undefined
}

/** One line of one unit: the font box of the items sharing a baseline. */
interface LineGroup {
  top: number
  bottom: number
  readonly baseline: number
  readonly em: number
  readonly left: number
  readonly right: number
  /** Inclusive start of the line's characters in the page's extracted text. */
  readonly start: number
  /** Exclusive end of the line's characters. */
  readonly end: number
  /** Face the line starts in; empty when the extraction names none. */
  readonly fontFamily: string
}

/**
 * Group one unit's items into lines, in reading order.
 *
 * A line is the font box around its baseline — ascent above, descent below — not the runs' own boxes:
 * a run's box ends at its baseline on some producers and misses the descenders the page still paints,
 * and covering that box would leave the original descenders showing between two patches.
 */
interface LineMembers {
  readonly line: LineGroup
  readonly items: readonly PlacedItem[]
}

/** The word ranges a run paints, widened by the same anti-alias pad as the line patch. */
function glyphBoxesOf(item: PlacedItem, line: LineGroup): readonly PageRect[] {
  const characters = Array.from(item.text)
  if (characters.length === 0) return []
  const advance = (item.right - item.left) / characters.length
  const pad = Math.max(0, line.em) * GLYPH_BOX_PAD_RATIO
  const boxes: PageRect[] = []
  let index = 0
  while (index < characters.length) {
    if (/\s/u.test(characters[index] ?? '')) {
      index += 1
      continue
    }
    const start = index
    while (index < characters.length && !/\s/u.test(characters[index] ?? '')) index += 1
    boxes.push({
      x: item.left + start * advance - pad,
      y: line.top - pad,
      width: (index - start) * advance + pad * 2,
      height: line.bottom - line.top + pad * 2,
    })
  }
  return boxes
}

function linesOf(items: readonly PlacedItem[]): LineGroup[] {
  return linesWithItems(items).map(group => group.line)
}

/** Build one source-addressed slot per original line, including the line's own type and glyph ranges. */
function lineSlots(members: readonly LineMembers[], text: string): UnitLine[] {
  const slots: UnitLine[] = []
  for (const band of bandsOf(members.map(member => member.line))) {
    const boxes = tiledBoxes(band)
    band.forEach((line, index) => {
      const box = boxes[index]
      if (box === undefined) return
      const glyphBoxes = members.find(member => member.line === line)?.items.flatMap(item => glyphBoxesOf(item, line)) ?? []
      slots.push({
        rect: box,
        fontSize: line.em,
        fontFamily: line.fontFamily,
        start: line.start,
        end: line.end,
        text: text.slice(line.start, line.end),
        glyphBoxes,
      })
    })
  }
  const typicalSize = median(slots.map(slot => slot.fontSize).filter(size => size > 0))
  return slots.map(slot => ({ ...slot, fontSize: slot.fontSize > 0 ? slot.fontSize : typicalSize }))
}

/** Group page runs into lines, keeping each line's own runs so a segment owns exactly its characters. */
function linesWithItems(items: readonly PlacedItem[], contiguousSource = false): LineMembers[] {
  const sorted = [...items].sort((left, right) => (left.baseline - right.baseline) || (left.left - right.left))
  const groups: LineMembers[] = []
  for (const item of sorted) {
    const group = groups[groups.length - 1]
    const top = item.baseline - item.ascent
    const bottom = item.baseline - item.descent
    if (group !== undefined && group.items[0]?.sourceLine === item.sourceLine
      && (!contiguousSource || group.items.at(-1)?.lastChar === item.firstChar)
      && Math.abs(item.baseline - group.line.baseline) <= LINE_TOLERANCE) {
      const line = group.line
      groups[groups.length - 1] = {
        line: {
          top: Math.min(line.top, top),
          bottom: Math.max(line.bottom, bottom),
          baseline: line.baseline,
          em: Math.max(line.em, item.em),
          left: Math.min(line.left, item.left),
          right: Math.max(line.right, item.right),
          start: Math.min(line.start, item.firstChar),
          end: Math.max(line.end, item.lastChar),
          fontFamily: line.fontFamily,
        },
        items: [...group.items, item],
      }
    } else {
      groups.push({
        line: {
          top,
          bottom,
          baseline: item.baseline,
          em: item.em,
          left: item.left,
          right: item.right,
          start: item.firstChar,
          end: item.lastChar,
          fontFamily: item.fontFamily,
        },
        items: [item],
      })
    }
  }
  return groups
}

/**
 * Whether a run past a row's first cell stands in that row's second cell.
 *
 * The gap bounds the row: a seam narrower than {@link COLUMN_CELL_GAP}, overlapping runs included, is one
 * piece of text — prose sets a bold lead-in touching the roman text after it — and a gap at or above the
 * row's type-scaled gutter is wide enough that {@link hasColumns} reads two cells without asking. Inside that
 * band the two sides decide: two cells of a column each, as {@link twoLongCells} measures them, or two short
 * labels, as {@link twoShortCells} reads them.
 * @param cell - the runs of the row's first cell, left to right.
 * @param cellRight - the right edge that cell reaches.
 * @param run - the run standing past it.
 * @param gutter - the row's type-scaled column gutter.
 * @returns true when the run is the row's second cell.
 */
function secondCell(cell: readonly PlacedItem[], cellRight: number, run: PlacedItem, gutter: number): boolean {
  const gap = run.left - cellRight
  if (gap < COLUMN_CELL_GAP || gap >= gutter) return false
  return twoLongCells(cell[0], cellRight, run) || twoShortCells(cell, run)
}

/**
 * Whether both sides of a row are cells holding a column's worth of text each.
 *
 * What tells such a row from a line of prose is the length of both sides, not the width of the gap: a
 * table may set its rule inside less space than one word space, and the two cells then still hold the words
 * of a column each. Length is measured against the larger of the two type sizes a run reports, its matrix
 * scale and the box the extraction gives it: a producer whose matrix scale disagrees with that box would
 * otherwise report one word as a column. Whether the gap leaves that question open is {@link secondCell}'s,
 * which calls this test.
 * @param first - the row's leftmost run, whose left edge is the first cell's left edge.
 * @param cellRight - the right edge of the row's first cell, as its runs so far reach it.
 * @param run - the run standing past that cell.
 * @returns true when both sides span at least {@link COLUMN_CELL_EM} of their own type.
 */
function twoLongCells(first: PlacedItem | undefined, cellRight: number, run: PlacedItem): boolean {
  if (first === undefined) return false
  const firstSize = Math.max(first.em, first.height)
  const runSize = Math.max(run.em, run.height)
  if (firstSize <= 0 || runSize <= 0) return false
  return cellRight - first.left >= firstSize * COLUMN_CELL_EM && run.right - run.left >= runSize * COLUMN_CELL_EM
}

/**
 * Whether a row's first cell and the run past it are two short cells, as a table sets `No` and `Yes`.
 *
 * Both sides must have the shape {@link SHORT_CELL_PATTERN} names: a table's short cell is a label, while
 * the words either side of a word space are the two halves of one line of prose. The first cell's text is
 * its runs joined, without the padding a producer sets around them.
 * @param cell - the runs of the row's first cell, left to right.
 * @param run - the run standing past it.
 * @returns true when both sides are short cell labels.
 */
function twoShortCells(cell: readonly PlacedItem[], run: PlacedItem): boolean {
  const first = cell.map(item => item.text).join('').trim()
  return SHORT_CELL_PATTERN.test(first) && SHORT_CELL_PATTERN.test(run.text.trim())
}

/**
 * Whether a page's runs form columns: at least {@link COLUMN_MIN_LINES} rows whose runs stand in two groups
 * across a gutter, which is what a second column or a table's cells look like and a list does not. A gutter
 * narrower than {@link COLUMN_GUTTER} and wider than {@link COLUMN_CELL_GAP} still separates two cells when
 * {@link secondCell} finds them to be cells.
 *
 * A row answers for itself rather than for a page-wide left edge: a table's right column need not share one
 * left edge from row to row, and clustering the page's left edges would then split that column in two and
 * find no pair of columns at all.
 * @param items - the page's body runs, as {@link bodyText} classifies them. A running head set beside the
 * page's printed folio shares one baseline across a wide gutter, and that printed line is not a row of
 * cells: a page whose margins hold one is still one column of prose.
 * @returns true when enough rows hold a cell on each side of a gutter.
 */
function hasColumns(items: readonly PlacedItem[]): boolean {
  let split = 0
  for (const row of linesWithItems(items)) {
    const runs = [...row.items].filter(run => run.right > run.left).sort((left, right) => left.left - right.left)
    const first = runs[0]
    if (first === undefined) continue
    const rowEm = Math.max(...runs.map(run => run.em))
    let reach = first.right
    for (let index = 1; index < runs.length; index += 1) {
      const run = runs[index]
      if (run === undefined) continue
      const gutter = Math.max(COLUMN_GUTTER, rowEm * COLUMN_GUTTER_EM)
      // A run that starts past the gutter is the row's second cell; one that starts before it continues the
      // first cell and widens what the next cell has to clear.
      if (run.left - reach >= gutter || secondCell(runs.slice(0, index), reach, run, gutter)) {
        split += 1
        break
      }
      reach = Math.max(reach, run.right)
    }
    if (split >= COLUMN_MIN_LINES) return true
  }
  return false
}

/**
 * Group a unit's lines into bands: runs whose leading gaps are close enough to be one paragraph's flow.
 *
 * A unit planned over a page's text can swallow a line far below its paragraph — a printed folio, a
 * running head — and treating that line as the next line of the paragraph would stretch the block and
 * its leading past every sensible box.
 * @param lines - one unit's lines, ordered.
 * @returns the bands, in reading order.
 */
function bandsOf(lines: readonly LineGroup[]): readonly (readonly LineGroup[])[] {
  const bands: LineGroup[][] = []
  for (const line of lines) {
    const band = bands[bands.length - 1]
    const previous = band?.[band.length - 1]
    if (band !== undefined && previous !== undefined && line.baseline - previous.baseline <= line.em * BAND_GAP_RATIO) {
      band.push(line)
    } else {
      bands.push([line])
    }
  }
  return bands
}

/** How far a line's patch reaches into a neighbouring line's whitespace, as a fraction of its font size. */
const LINE_TILE_RATIO = 0.6

/**
 * How far a line's patch extends past its own glyph box on each side, as a fraction of its font size.
 *
 * A paper patch that stops at the glyph box leaves the anti-aliased rim of the original line showing along
 * its edge — the coverage reported by the rasterizer spills a fraction of a unit past the box the extraction
 * reports. The pad is small on purpose: it is the seam, not the leading, that it closes, and the leading
 * stays owned by {@link LINE_TILE_RATIO}'s meeting rule.
 */
const LINE_PAD_RATIO = 0.18

/**
 * How far a line's patch extends past its own glyph box on the bottom, as a fraction of its font size.
 *
 * The bottom carries {@link LINE_PAD_RATIO} plus the row the rim ends in, because a device row is painted
 * whole only when the edge lands past it: the page draws a row in 0.07 em at reading scale, and a descent's
 * rim ends inside the row its box ends in, so an edge at the pad alone paints that row in part and the
 * original ink survives beside the ground. A face that reports no ascent or descent paints its whole
 * descender past the box the fallback gives it — 0.21 em below the baseline, as a monospace run of the page
 * this was measured against does — and that descender is the rest of what the extra reaches across. The
 * leading bounds it: past 0.23 em on that page the drawn box reaches the rim of the line below, which the
 * classification scans and refuses, and a refused line keeps its whole paragraph's original pixels.
 */
const LINE_BOTTOM_PAD_RATIO = 0.22

/** Extra word-range pad for rasterized glyphs whose painted edges exceed their extracted advance boxes. */
const GLYPH_BOX_PAD_RATIO = 0.3

/**
 * Widen every line box into the whitespace around it so the patches of one band meet.
 *
 * Two lines of a band sit closer than their fonts' full boxes, and a paper patch that stops at the
 * glyph box leaves the anti-aliased edges of the original line in the seam. Lines whose gap is wider
 * than the band's leading keep their own boxes, widened by {@link LINE_PAD_RATIO} so the rim of the
 * original glyphs is covered too.
 *
 * The bottom edge keeps {@link LINE_BOTTOM_PAD_RATIO} below its own box even where the two boxes nearly
 * touch: the meeting point halfway between two such boxes sits less than a device row under the upper
 * line's descent, and the row holding that descent's rim is then painted in part. The patch therefore
 * reaches under its own line by the whole bottom pad, and the two patches of such a pair overlap by what the
 * pad exceeds half the gap; each line's own rim is painted by its own patch, at the ground that patch
 * classified.
 * @param band - one band's lines, ordered.
 * @returns the boxes to cover, one per line, in the same order.
 */
function tiledBoxes(band: readonly LineGroup[]): readonly PageRect[] {
  return band.map((line, index) => {
    const previous = band[index - 1]
    const next = band[index + 1]
    const pad = line.em * LINE_PAD_RATIO
    const bottomPad = line.em * LINE_BOTTOM_PAD_RATIO
    // A neighbouring line inside the band's leading already owns the space between the two boxes, so the
    // patch starts at their midline. That edge needs no row of its own: the rim it meets is the
    // neighbour's, and the neighbour's patch paints it.
    let top = line.top - pad
    if (previous !== undefined && line.top - previous.bottom <= line.em * LINE_TILE_RATIO) {
      top = (line.top + previous.bottom) / 2
    }
    // The bottom is the edge a descent's rim follows: it keeps its whole pad, and the midline deepens it
    // only where the gap leaves room for that much.
    let bottom = line.bottom + bottomPad
    if (next !== undefined && next.top - line.bottom <= line.em * LINE_TILE_RATIO) {
      bottom = Math.max(bottom, (line.bottom + next.top) / 2)
    }
    return { x: line.left - pad, y: top, width: line.right - line.left + pad * 2, height: bottom - top }
  })
}

/** Middle value of a non-empty list. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

/**
 * Classify a page's runs: body text, or the printed matter the layer keeps in the page's margins.
 *
 * A page's running head and its printed folio are the page's own pixels, so neither joins a block, a
 * segment, or a unit. Type size decides first, on the scale the page offers: a run in a band set well above
 * the page's body type is the page's own text reaching into the band — a chapter title opening inside the
 * top margin, a year or a part number set with it — and excluding it would leave that title untranslated;
 * the digits of such a title are text, not a page number. A page with no run outside its bands has no body
 * type to compare against, so its own height decides instead ({@link MARGIN_TITLE_RATIO}). What is left in
 * the band below the title size is printed matter: the folio, whose digits and nothing else are the page
 * number, and the running head.
 * @param items - every run of the page.
 * @param pageHeight - page height in the same page-space units as the runs.
 * @returns a test for one of those runs: true when the run is body text.
 */
function bodyText(items: readonly PlacedItem[], pageHeight: number): (item: PlacedItem) => boolean {
  const top = pageHeight * MARGIN_TOP_RATIO
  const bottom = pageHeight * (1 - MARGIN_BOTTOM_RATIO)
  const inBand = (item: PlacedItem): boolean => item.baseline < top || item.baseline > bottom
  const sizes = items.filter(item => !inBand(item)).map(item => item.em).filter(em => em > 0)
  // Zero when the page has no body run to measure.
  const bodyEm = sizes.length === 0 ? 0 : median(sizes)
  const titleEm = pageHeight * MARGIN_TITLE_RATIO
  return (item) => {
    if (!inBand(item)) return true
    // Size first: a title's digits are the page's text where a folio's digits are the page's printed number.
    if (bodyEm > 0 && item.em > bodyEm * MARGIN_HEADING_RATIO) return true
    // Without a body run the page's height is the scale: display type is the page's text and body-size type
    // is printed matter, so a title spelled in digits survives the folio test below.
    if (bodyEm === 0 && titleEm > 0 && item.em >= titleEm) return true
    if (FOLIO_PATTERN.test(item.text.trim())) return false
    return bodyEm === 0
  }
}

/**
 * How a page's translation is planned: by layout segment, by whole-page blocks when its content order does
 * not follow its lines, or not at all when the page is not prose.
 */
export type PageLayout = 'prose' | 'fragmented' | 'complex' | 'unaligned'

/** The blocks of one page and the page's layout verdict. */
export interface PageBlocksResult {
  /** One block per placeable unit, keyed by unit id. */
  readonly blocks: ReadonlyMap<string, UnitBlock>
  /** Units whose geometry is known but unsafe to paint, such as cross-unit overlap. */
  readonly unplaceable?: ReadonlySet<string>
  /** `complex` for columns, tables and code; `unaligned` when the runs do not reproduce the extraction. */
  readonly layout: PageLayout
  /** Every body line's source range and page box, including lines that belong to no translation unit. */
  readonly sourceLines?: readonly UnitLine[]
}

/**
 * Derive the page-space block of every unit that has one.
 *
 * A unit without runs, a unit the layer cannot pour whole, or a page whose runs do not reproduce the
 * extracted text is absent from the result; callers keep the original paragraph visible for it rather than
 * drawing a rectangle over part of it.
 * @param input - the page text, its runs, the page height, and the units on the page.
 * @returns one block per placeable unit, keyed by unit id.
 */
export function pageBlocks(input: PageBlocksInput): ReadonlyMap<string, UnitBlock> {
  return pageBlocksResult(input).blocks
}

/**
 * Derive every unit's block, and say what sort of page refused one.
 *
 * A unit is drawn in its own line boxes or not at all: one that reaches into the page's margins, that holds
 * a line too narrow for a slot, that covers a run only in part, or whose widened boxes overlap another unit
 * gets no block, so nothing is poured over part of it. Overlapping units are refused together.
 * @param input - the page text, its runs, the page height, and the units on the page.
 * @returns the blocks, and `complex` when the page is not one column of prose.
 */
export function pageBlocksResult(input: PageBlocksInput): PageBlocksResult {
  const placed = placeItems(input)
  const blocks = new Map<string, UnitBlock>()
  const unplaceable = new Set<string>()
  const knownRects = new Map<string, readonly PageRect[]>()
  if (placed === undefined) return { blocks, layout: 'unaligned' }
  // The gate is the page's, not one paragraph's: a page with a table, a second column, or a code listing
  // keeps its original pixels as a whole, so no paragraph of it is poured while its neighbour stays behind.
  const isBody = bodyText(placed, input.pageHeight)
  const bodyRuns = placed.filter(isBody)
  const sourceLines = lineSlots(linesWithItems(bodyRuns, true), input.text)
  const totalChars = placed.reduce((sum, item) => sum + item.lastChar - item.firstChar, 0)
  const monospaceChars = placed.filter(item => item.monospace).reduce((sum, item) => sum + item.lastChar - item.firstChar, 0)
  if (hasColumns(bodyRuns) || (totalChars > 0 && monospaceChars / totalChars >= CODE_SHARE)) {
    return { blocks, layout: 'complex' }
  }
  for (const unit of input.units) {
    const covered = placed.filter(item => item.lastChar > unit.start && item.firstChar < unit.end)
    if (covered.length === 0) continue
    const knownLines = linesWithItems(covered).map(member => member.line)
    const coveredRects = bandsOf(knownLines).flatMap(band => tiledBoxes(band))
    if (coveredRects.length > 0) knownRects.set(unit.id, coveredRects)
    // A block's line carries its runs' whole character ranges, so a run the unit holds only in part is
    // refused: a plan that capped a paragraph below its line's length would paint that line in full and drop
    // the characters the unit never carried from the projection, untranslated. Such a unit keeps its
    // original text, and its whole line stays readable and quotable.
    if (covered.some(item => item.firstChar < unit.start || item.lastChar > unit.end)) {
      unplaceable.add(unit.id)
      continue
    }
    // A unit is drawn in its own line boxes or not at all. A run in the page's margins is the page's own
    // printed matter, and a line too narrow for a slot holds no translated character: a unit reaching
    // either would be poured only in part, leaving the rest of its text beside a translation that replaced
    // the other part. Such a unit keeps its original text, so it gets no block.
    const body = covered.filter(isBody)
    if (body.length !== covered.length || body.length === 0) {
      unplaceable.add(unit.id)
      continue
    }
    const members = linesWithItems(body, true)
    const lines = members.map(member => member.line)
    // The gate measures the original line rather than its widened patch: the anti-alias pad must not make a
    // lone figure label look wide enough to pour text into.
    if (lines.some(line => line.right - line.left < line.em * MIN_SLOT_EM)) {
      unplaceable.add(unit.id)
      continue
    }
    const bands = bandsOf(lines)
    const rects = bands.flatMap(band => tiledBoxes(band))
    const first = rects[0]
    if (first === undefined) {
      unplaceable.add(unit.id)
      continue
    }
    const rect = rects.reduce((union, next) => ({
      x: Math.min(union.x, next.x),
      y: Math.min(union.y, next.y),
      width: Math.max(union.x + union.width, next.x + next.width) - Math.min(union.x, next.x),
      height: Math.max(union.y + union.height, next.y + next.height) - Math.min(union.y, next.y),
    }), first)
    // Every line carries its own type size: a heading slot keeps the heading's size while the body slots
    // keep theirs, which is what makes the translation land where the original lines are.
    const slots = lineSlots(members, input.text)
    const typicalSize = median(slots.map(slot => slot.fontSize).filter(size => size > 0))
    blocks.set(unit.id, {
      rect,
      lines: slots.map(slot => ({ ...slot, fontSize: slot.fontSize > 0 ? slot.fontSize : typicalSize })),
    })
  }
  // A patch may not cover a neighboring unit's original glyphs. If widened line boxes intersect,
  // neither unit can be painted without changing the other's pixels.
  const candidates = [...knownRects]
  for (let left = 0; left < candidates.length; left += 1) {
    for (let right = left + 1; right < candidates.length; right += 1) {
      const first = candidates[left]
      const second = candidates[right]
      if (first === undefined || second === undefined) continue
      const overlaps = first[1].some(rect => second[1].some(other => (
        rect.x < other.x + other.width
        && other.x < rect.x + rect.width
        && rect.y < other.y + other.height
        && other.y < rect.y + rect.height
      )))
      if (overlaps) {
        unplaceable.add(first[0])
        unplaceable.add(second[0])
      }
    }
  }
  for (const id of unplaceable) blocks.delete(id)
  return { blocks, unplaceable, layout: 'prose', sourceLines }
}

/**
 * Where each page's text begins in the joined projection the plan and the reader address.
 *
 * Pages join with one newline, exactly as the reading view builds the document's text, so a unit's document
 * offset can be turned into a page-local range before its rectangle is derived.
 * @param pages - pages in document order, each with the text it contributes.
 * @returns one start offset per page, in the same order.
 */
export function pageOffsets(pages: readonly { readonly text: string }[]): number[] {
  const offsets: number[] = []
  let offset = 0
  for (const page of pages) {
    offsets.push(offset)
    offset += page.text.length + 1
  }
  return offsets
}

/**
 * Split one page's body into layout segments: the units a translation is planned over.
 *
 * A translation unit must be a piece of the page that reads as one block — a paragraph, a heading, a box's
 * text — so the unit's translation can be put back inside that piece's own line boxes. Lines join a segment
 * while they share their type size, their left edge, and a reading gap; a heading, a new paragraph, a box, or
 * a jump in type size starts the next one. Margins are the page's own printed matter (see {@link bodyText})
 * and belong to no segment, so they are never sent for translation and keep their pixels. A page of many
 * short blocks is segmented as it reads; only a page whose segments would claim each other's characters,
 * because its content order does not follow its lines, falls back to whole-page blocks.
 * @param input - the page text, its runs, and the page height.
 * @returns the segments with their source ranges and line boxes, and the page's layout verdict.
 */
export function pageSegments(input: PageSegmentsInput): PageSegmentsResult {
  const placed = placeItems({ ...input, units: [] })
  if (placed === undefined) return { segments: [], layout: 'unaligned' }
  // The page-level gate, as the layer applies it: a page that is not one column of prose is not segmented.
  const isBody = bodyText(placed, input.pageHeight)
  const bodyRuns = placed.filter(isBody)
  const totalChars = placed.reduce((sum, item) => sum + item.lastChar - item.firstChar, 0)
  const monospaceChars = placed.filter(item => item.monospace).reduce((sum, item) => sum + item.lastChar - item.firstChar, 0)
  if (hasColumns(bodyRuns) || (totalChars > 0 && monospaceChars / totalChars >= CODE_SHARE)) {
    return { segments: [], layout: 'complex' }
  }
  const lines = linesWithItems(bodyRuns)
  const groups: LineMembers[][] = []
  for (const members of lines) {
    const line = members.line
    const group = groups[groups.length - 1]
    const previous = group?.[group.length - 1]?.line
    const newSegment = previous === undefined
      || line.baseline - previous.baseline > Math.max(previous.em, line.em) * SEGMENT_GAP_RATIO
      || Math.abs(line.em - previous.em) > Math.max(previous.em, line.em) * SEGMENT_SIZE_RATIO
      || Math.abs(line.left - previous.left) > line.em * SEGMENT_INDENT_RATIO
    if (newSegment) groups.push([members])
    else group?.push(members)
  }
  const layoutGroups: LineMembers[][] = []
  for (const group of groups) {
    const baseLeft = Math.min(...group.map(entry => entry.line.left))
    let start = 0
    let indentStart = -1
    for (let index = 1; index <= group.length; index += 1) {
      const line = group[index]?.line
      const indented = line !== undefined && baseLeft !== undefined
        && Math.abs(line.left - baseLeft) >= SEGMENT_INDENT_MIN
      if (indented && indentStart < 0) indentStart = index
      if (!indented && indentStart >= 0) {
        if (index - indentStart >= 2) {
          layoutGroups.push(group.slice(start, indentStart))
          layoutGroups.push(group.slice(indentStart, index))
          start = index
        }
        indentStart = -1
      }
    }
    layoutGroups.push(group.slice(start))
  }
  const segments: PageSegment[] = []
  for (const group of layoutGroups) {
    const members = group.flatMap(entry => entry.items)
    const start = Math.min(...members.map(item => item.firstChar))
    const end = Math.max(...members.map(item => item.lastChar))
    const text = input.text.slice(start, end)
    if (text.trim() === '') continue
    const boxes = tiledBoxes(group.map(entry => entry.line))
    const first = boxes[0]
    if (first === undefined) continue
    const rect = boxes.reduce((union, next) => ({
      x: Math.min(union.x, next.x),
      y: Math.min(union.y, next.y),
      width: Math.max(union.x + union.width, next.x + next.width) - Math.min(union.x, next.x),
      height: Math.max(union.y + union.height, next.y + next.height) - Math.min(union.y, next.y),
    }), first)
    segments.push({
      start,
      end,
      rect,
      lines: boxes.map((box, index) => {
        const line = group[index]?.line
        return {
          rect: box,
          fontSize: line?.em ?? 0,
          fontFamily: line?.fontFamily ?? '',
          start: line?.start ?? start,
          end: line?.end ?? end,
        }
      }),
    })
  }
  // The segments must tile the body's lines in order, each owning its own characters: an overlap means
  // the page's content order does not follow its lines, so the page falls back to whole-page blocks.
  for (let index = 1; index < segments.length; index += 1) {
    const previous = segments[index - 1]
    const current = segments[index]
    if (previous === undefined || current === undefined || current.start < previous.end) {
      return { segments: [], layout: 'fragmented' }
    }
  }
  return { segments, layout: 'prose' }
}

/**
 * The page's margin text, as character ranges: the running head and the printed folio.
 *
 * A margin is the page's own printed matter, as {@link bodyText} classifies it. A translation unit planned
 * over the page's text must subtract these ranges, so a page that falls back to whole-page blocks never sends
 * its folio or running head to the engine and never replaces them; a title large enough to count as body is
 * no margin and stays in the unit.
 * @param input - the page text, its runs, and the page height.
 * @returns the margin ranges, ordered; a page without margins yields none.
 */
export function pageMarginRanges(input: PageSegmentsInput): readonly { readonly start: number; readonly end: number }[] {
  const placed = placeItems({ ...input, units: [] })
  if (placed === undefined) return []
  const isBody = bodyText(placed, input.pageHeight)
  const ranges = placed
    .filter(item => !isBody(item))
    .map(item => ({ start: item.firstChar, end: item.lastChar }))
    .sort((left, right) => left.start - right.start)
  const merged: { start: number; end: number }[] = []
  for (const range of ranges) {
    const last = merged[merged.length - 1]
    if (last !== undefined && range.start <= last.end) last.end = Math.max(last.end, range.end)
    else merged.push({ ...range })
  }
  return merged
}
