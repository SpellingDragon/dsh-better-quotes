/** Paragraph geometry over one page's text runs: the rectangle a unit occupies, and only when its runs align. */
import { describe, expect, it } from 'vitest'
import { pageBlocks, pageBlocksResult, pageMarginRanges, pageOffsets, pageSegments, type PageRect, type PdfTextItem } from '../src/client/pdf/page-blocks.ts'

const PAGE_TEXT = 'Alpha beta\n\nGamma delta'
const PAGE_HEIGHT = 300
/**
 * Height of a Letter page in page-space units, which the runtime lays out at 96/72 of the page's points.
 *
 * A page with no body run measures its type against its own height, so a fixture holding a title and a folio
 * and nothing else has to stand on a page's page: at 300 units a 10-unit folio is a tenth of the page.
 */
const LETTER_PAGE_HEIGHT = 1056

/** Runs that reproduce PAGE_TEXT exactly: one line, an empty line break, then a second line. */
function items(): PdfTextItem[] {
  return [
    { str: 'Alpha beta', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 8, hasEOL: true },
    { str: '', hasEOL: true },
    { str: 'Gamma delta', transform: [1, 0, 0, 1, 10, 180], width: 65, height: 8, hasEOL: true },
  ]
}

/**
 * Compare one covered box to its exact numbers.
 *
 * The box is widened by a fraction of the type size, so its edges carry the rounding of that product while
 * the expectations below stay the readable numbers a page would be measured in.
 * @param actual - the box the geometry derived.
 * @param expected - the box the page's glyphs and the pad make.
 */
function expectRect(actual: PageRect | undefined, expected: PageRect): void {
  expect(actual?.x).toBeCloseTo(expected.x, 6)
  expect(actual?.y).toBeCloseTo(expected.y, 6)
  expect(actual?.width).toBeCloseTo(expected.width, 6)
  expect(actual?.height).toBeCloseTo(expected.height, 6)
}

/**
 * The smallest table: two rows, each a left cell and a right cell on one baseline across a gutter.
 *
 * The text is the runs' own join, exactly as the reader builds a page's extraction, so the geometry's
 * alignment check compares the runs against the page they came from.
 * @param rightLefts - left edge of the right cell in the first and in the second row.
 * @returns the page's runs and the extraction text they reproduce.
 */
function twoByTwoTable(rightLefts: readonly [number, number] = [100, 100]): { readonly text: string; readonly items: PdfTextItem[] } {
  const table: PdfTextItem[] = [
    { str: 'Left one', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
    { str: 'Right one', transform: [1, 0, 0, 1, rightLefts[0], 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    { str: 'Left two', transform: [1, 0, 0, 1, 10, 180], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
    { str: 'Right two', transform: [1, 0, 0, 1, rightLefts[1], 180], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
  ]
  return {
    text: table.map(item => `${item.str ?? ''}${item.hasEOL === true ? '\n' : ''}`).join('').replace(/\n$/, ''),
    items: table,
  }
}

/**
 * A page whose every line is a bold lead-in and the text set after it, a gap apart.
 *
 * A book's body sets a face change on one line with no gap between the two runs, and a producer re-encoding
 * the page may round the space between them down to a fraction of a unit. Both sides of every seam are longer
 * than a cell's worth of type, so the gap alone decides whether these runs are one line of prose or a row of
 * two cells.
 * @param gap - page-space units between the lead-in's right edge and the text set after it.
 * @returns the page's runs and the extraction text they reproduce.
 */
function leadInPage(gap: number): { readonly text: string; readonly items: PdfTextItem[] } {
  const page: PdfTextItem[] = [
    { str: 'Action space', transform: [1, 0, 0, 1, 10, 200], width: 70, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
    { str: ': the actions', transform: [1, 0, 0, 1, 80 + gap, 200], width: 70, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    { str: 'Reward signal', transform: [1, 0, 0, 1, 10, 180], width: 80, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
    { str: ': the reward', transform: [1, 0, 0, 1, 90 + gap, 180], width: 70, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
  ]
  return {
    text: page.map(item => `${item.str ?? ''}${item.hasEOL === true ? '\n' : ''}`).join('').replace(/\n$/, ''),
    items: page,
  }
}

/**
 * The extraction text the runs reproduce: their strings joined by the line ends they report.
 * @param page - the page's runs, in reading order.
 * @returns the page's extracted text, without the last line's line end.
 */
function textOf(page: readonly PdfTextItem[]): string {
  return page.map(item => `${item.str ?? ''}${item.hasEOL === true ? '\n' : ''}`).join('').replace(/\n$/, '')
}

/**
 * The widths a table sets two short cells at, in page-space units, with the type 10 units high.
 *
 * Both pairs are far short of the six ems a column's cell spans — one and a half ems on the wider side, and
 * three — so the length of the two sides can never be what tells these rows from a line of prose.
 */
const SHORT_CELL_WIDTHS = [[12, 15], [20, 30]] as const

/**
 * One row of two short cells — the labels a table sets as `No` and `Yes` — a gap apart on one baseline.
 *
 * Only the shape of the two sides can tell such a row from a line of prose split at one of its word spaces:
 * each label is a capitalized word of at most three letters.
 * @param left - the left cell's text.
 * @param right - the right cell's text.
 * @param widths - page-space width of the left and of the right cell.
 * @param gap - page-space units between the left cell's right edge and the right cell.
 * @param baseline - distance of the row's baseline from the page's top edge.
 * @param eol - whether the row's last run ends its line.
 * @returns the row's runs, in reading order.
 */
function shortCellRow(
  left: string,
  right: string,
  widths: readonly [number, number],
  gap: number,
  baseline: number,
  eol: boolean,
): PdfTextItem[] {
  return [
    { str: left, transform: [1, 0, 0, 1, 10, PAGE_HEIGHT - baseline], width: widths[0], height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
    { str: right, transform: [1, 0, 0, 1, 10 + widths[0] + gap, PAGE_HEIGHT - baseline], width: widths[1], height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: eol },
  ]
}

describe('paragraph geometry', () => {
  it('blocks: places one unit of one line at the run it covers', () => {
    const blocks = pageBlocks({
      text: PAGE_TEXT,
      items: items(),
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 10 }],
    })
    const block = blocks.get('page-1-block-1')
    // The baseline at y=200 with an 8-unit box sits 92 units below the page's top; the patch reaches an
    // eighth of the type size past it on each side so the rim of the original glyphs is painted over, and
    // a little further below, where the row holding a descent's rim is painted whole.
    expectRect(block?.rect, { x: 8.56, y: 90.56, width: 62.88, height: 11.2 })
    expect(block?.lines).toHaveLength(1)
    expectRect(block?.lines[0]?.rect, { x: 8.56, y: 90.56, width: 62.88, height: 11.2 })
    expect(block?.lines[0]?.fontSize).toBe(8)
    expect(block?.lines[0]?.fontFamily).toBe('')
    expect([block?.lines[0]?.start, block?.lines[0]?.end]).toEqual([0, 10])
    expect(block?.lines[0]?.text).toBe('Alpha beta')
    expect(block?.lines[0]?.glyphBoxes).toHaveLength(2)
    expectRect(block?.lines[0]?.glyphBoxes?.[0], { x: 7.6, y: 89.6, width: 34.8, height: 12.8 })
    expectRect(block?.lines[0]?.glyphBoxes?.[1], { x: 43.6, y: 89.6, width: 28.8, height: 12.8 })
  })

  it('unit: a two-line unit keeps one rectangle per line and unions them', () => {
    const blocks = pageBlocks({
      text: PAGE_TEXT,
      items: items(),
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: PAGE_TEXT.length }],
    })
    const block = blocks.get('page-1-block-1')
    expectRect(block?.lines[0]?.rect, { x: 8.56, y: 90.56, width: 62.88, height: 11.2 })
    expectRect(block?.lines[1]?.rect, { x: 8.56, y: 110.56, width: 67.88, height: 11.2 })
    expectRect(block?.rect, { x: 8.56, y: 90.56, width: 67.88, height: 31.2 })
    // Each line keeps its own type size, which is what sizes its translation.
    expect(block?.lines.map(line => line.fontSize)).toEqual([8, 8])
    // Each line owns its own characters: the blank line between the two belongs to neither.
    expect(block?.lines.map(line => [line.start, line.end])).toEqual([[0, 10], [12, 23]])
    expect(block?.lines.map(line => line.text)).toEqual(['Alpha beta', 'Gamma delta'])
  })

  it('unit: interleaved source runs on one baseline keep separate line ranges', () => {
    const items: PdfTextItem[] = [
      { str: 'A', transform: [1, 0, 0, 1, 10, 200], width: 10, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
      { str: 'B', transform: [1, 0, 0, 1, 10, 180], width: 10, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
      { str: 'C', transform: [1, 0, 0, 1, 20, 200], width: 10, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
    ]
    const result = pageBlocksResult({ text: 'ABC', items, pageHeight: PAGE_HEIGHT, units: [{ id: 'u', start: 0, end: 3 }] })
    expect(result.layout).toBe('prose')
    expect(result.blocks.get('u')?.lines.map(line => [line.start, line.end])).toEqual([[0, 1], [2, 3], [1, 2]])
    expect(result.sourceLines?.map(line => [line.start, line.end])).toEqual([[0, 1], [2, 3], [1, 2]])
  })

  it('unit: a font box covers the descenders, and neighbouring lines of one paragraph meet', () => {
    // Two lines of body type: 10-unit font, ascent 0.7, descent -0.2, baselines 12.5 units apart.
    const fonted: PdfTextItem[] = [
      { str: 'Alpha beta', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Gamma delta', transform: [1, 0, 0, 1, 10, 187.5], width: 65, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const blocks = pageBlocks({
      text: 'Alpha beta\nGamma delta',
      items: fonted,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 22 }],
    })
    const block = blocks.get('page-1-block-1')
    // The baselines sit 100 and 112.5 below the page top; each font box is 0.7 above and 0.2 below its
    // baseline, so the boxes are 93..102 and 105.5..114.5. The 3.5-unit gap is leading, not a paragraph
    // break: the lower patch starts at their midpoint, 103.75, and its outer edges take the anti-alias pad.
    // The upper patch's bottom keeps its whole pad at 104.2 instead of the midpoint — the midpoint sits
    // 0.35 under the descenders, less than the device row their rim is painted in, so the two patches
    // overlap by the 0.45 the pad outlasts the midpoint and the upper line's last row is painted whole.
    expectRect(block?.lines[0]?.rect, { x: 8.2, y: 91.2, width: 63.6, height: 13 })
    expectRect(block?.lines[1]?.rect, { x: 8.2, y: 103.75, width: 68.6, height: 12.95 })
    expect(((block?.lines[0]?.rect.y ?? 0) + (block?.lines[0]?.rect.height ?? 0)) - (block?.lines[1]?.rect.y ?? 0))
      .toBeCloseTo(0.45, 6)
    // The covered box reaches below the baseline, where the original descenders are painted.
    expect((block?.lines[0]?.rect.y ?? 0) + (block?.lines[0]?.rect.height ?? 0)).toBeGreaterThan(100)
    expect(block?.lines.map(line => line.fontSize)).toEqual([10, 10])
  })

  it('unit: line boxes that nearly touch keep both patches whole', () => {
    // A face that reports no metrics stands on its run's height above the baseline, so its box begins 0.2
    // units under the line above — the tight pair a page sets where a monospace run follows body type. The
    // midpoint of the two boxes sits 0.1 under the upper descent, inside the device row that descent's rim
    // is painted in; the upper patch keeps its whole bottom pad instead and reaches 2.1 past the midpoint.
    const touching: PdfTextItem[] = [
      { str: 'Alpha beta', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Gamma delta', transform: [1, 0, 0, 1, 10, 187.8], width: 65, height: 10, em: 10, hasEOL: true },
    ]
    const result = pageBlocksResult({
      text: 'Alpha beta\nGamma delta',
      items: touching,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 22 }],
    })
    expect(result.layout).toBe('prose')
    expect(result.blocks.size).toBe(1)
    const block = result.blocks.get('page-1-block-1')
    // The upper box is 93..102 and the lower one 102.2..112.2, so the patches meet at 102.1.
    expectRect(block?.lines[0]?.rect, { x: 8.2, y: 91.2, width: 63.6, height: 13 })
    expectRect(block?.lines[1]?.rect, { x: 8.2, y: 102.1, width: 68.6, height: 12.3 })
    expect(((block?.lines[0]?.rect.y ?? 0) + (block?.lines[0]?.rect.height ?? 0)) - (block?.lines[1]?.rect.y ?? 0))
      .toBeCloseTo(2.1, 6)
  })

  it('unit: a bottom pad that reaches a neighbouring unit keeps both originals', () => {
    // Two one-line units, a gap of 3.8 units between their font boxes. The upper patch's bottom pad reaches
    // 104.2 and the lower's top pad begins at 104.0, so the two patches would cover each other's edge: no
    // unit can be painted without changing the other's pixels, and both keep their original words.
    const pair = (gap: number): PdfTextItem[] => [
      { str: 'Alpha', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Beta', transform: [1, 0, 0, 1, 10, PAGE_HEIGHT - (109 + gap)], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const units = [{ id: 'u1', start: 0, end: 5 }, { id: 'u2', start: 6, end: 10 }]
    const overlapping = pageBlocksResult({ text: 'Alpha\nBeta', items: pair(3.8), pageHeight: PAGE_HEIGHT, units })
    expect([...(overlapping.unplaceable ?? [])].sort()).toEqual(['u1', 'u2'])
    expect(overlapping.blocks.size).toBe(0)
    // A gap of one pad more keeps the two patches apart, so both units are painted.
    const clear = pageBlocksResult({ text: 'Alpha\nBeta', items: pair(4.05), pageHeight: PAGE_HEIGHT, units })
    expect([...(clear.unplaceable ?? [])]).toEqual([])
    expect(clear.blocks.size).toBe(2)
  })

  it("unit: a unit that reached the page's printed matter keeps its original", () => {
    // The page prints a running head in its top margin and a folio in its bottom one, with two title lines
    // between them. A unit spanning the page's text reaches both margins.
    const paged: PdfTextItem[] = [
      { str: 'H. Roitman', transform: [1, 0, 0, 1, 10, 295], width: 40, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Part III', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Reasoning', transform: [1, 0, 0, 1, 10, 175], width: 65, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: '286', transform: [1, 0, 0, 1, 10, 20], width: 20, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = 'H. Roitman\nPart III\nReasoning\n286'
    // Pouring that unit into its two title lines would translate part of it and leave the head and the
    // folio standing beside the translation, so the unit has no block at all.
    expect(pageBlocks({ text, items: paged, pageHeight: PAGE_HEIGHT, units: [{ id: 'page-1-block-1', start: 0, end: 33 }] }).size).toBe(0)
    // A unit confined to the two title lines is placed, and its boxes reach neither margin.
    const block = pageBlocks({
      text,
      items: paged,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 11, end: 29 }],
    }).get('page-1-block-1')
    // The running head's baseline is 5 below the page top — inside the top margin's 5% of 300 — and the
    // folio's is at 280, inside the bottom margin's last 7%. The block covers the two title lines only.
    expectRect(block?.lines[0]?.rect, { x: 8.2, y: 91.2, width: 63.6, height: 13 })
    expectRect(block?.lines[1]?.rect, { x: 8.2, y: 116.2, width: 68.6, height: 13 })
    // The folio's line is far below the title's leading, so no patch reaches it.
    expect((block?.rect.y ?? 0) + (block?.rect.height ?? 0)).toBeLessThan(280 - 2 - 1)
  })

  it('unit: a unit holding a line too narrow for a slot keeps its original', () => {
    // Two body lines and a figure label half a unit wide. The label's line cannot hold a translated
    // character, so a unit spanning it cannot be poured: two patches would cover the body lines while the
    // label stood beside a translation that replaced only the rest of the unit.
    const label: PdfTextItem[] = [
      { str: 'Body one', transform: [1, 0, 0, 1, 10, 200], width: 80, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Body two', transform: [1, 0, 0, 1, 10, 186], width: 90, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: '·', transform: [1, 0, 0, 1, 10, 172], width: 0.5, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = 'Body one\nBody two\n·'
    const whole = pageBlocksResult({
      text,
      items: label,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
    })
    // The page is one column of prose; it is the unit that cannot be drawn, so the page keeps its pixels.
    expect(whole.layout).toBe('prose')
    expect(whole.blocks.size).toBe(0)
    expect([...(whole.unplaceable ?? [])]).toEqual(['page-1-block-1'])
    // The same page places the unit that stops before the label, with both of its lines as slots.
    const bodyOnly = pageBlocksResult({
      text,
      items: label,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 17 }],
    })
    expect(bodyOnly.blocks.get('page-1-block-1')?.lines.map(line => [line.start, line.end])).toEqual([[0, 8], [9, 17]])
  })

  it('unit: a truncated unit keeps its original', () => {
    // A plan caps one paragraph at the unit limit, while the page sets it as a single line of 8050
    // characters: the unit ends 50 characters inside that line. A block's line carries the whole run, so a
    // poured translation would paint the line in full and delete the 50 characters the unit never carried
    // from the projection, untranslated.
    const text = 'word '.repeat(1610)
    const line: PdfTextItem[] = [
      { str: text, transform: [1, 0, 0, 1, 10, 200], width: 8050, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    expect(text).toHaveLength(8050)
    const truncated = pageBlocksResult({
      text,
      items: line,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 8000 }],
    })
    // The page is one column of prose; it is the unit that cannot be drawn, so the page keeps its pixels.
    expect(truncated.layout).toBe('prose')
    expect(truncated.blocks.size).toBe(0)
    expect([...(truncated.unplaceable ?? [])]).toEqual(['page-1-block-1'])
    // The unit that holds the whole line is placed, and its line owns every character of it.
    const whole = pageBlocks({
      text,
      items: line,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 8050 }],
    }).get('page-1-block-1')
    expect(whole?.lines.map(slot => [slot.start, slot.end])).toEqual([[0, 8050]])
  })

  it('unit: far-apart lines of one unit take normal leading instead of the page-wide gap', () => {
    // Two lines of one planned unit, 150 units apart — a page break the plan swallowed. Treating that
    // gap as leading would set every translation line 150 units apart; the block keeps normal leading.
    const apart: PdfTextItem[] = [
      { str: 'Alpha beta', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Gamma delta', transform: [1, 0, 0, 1, 10, 50], width: 65, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const blocks = pageBlocks({
      text: 'Alpha beta\nGamma delta',
      items: apart,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 22 }],
    })
    const block = blocks.get('page-1-block-1')
    // Baselines at 100 and 250 are two bands: each line is its own slot, and no patch spans the gap.
    expectRect(block?.lines[0]?.rect, { x: 8.2, y: 91.2, width: 63.6, height: 13 })
    expectRect(block?.lines[1]?.rect, { x: 8.2, y: 241.2, width: 68.6, height: 13 })
  })

  it('geometry: line boxes carry source ranges', () => {
    // A heading set as two runs on one baseline, then two body lines in another face. A line reports the
    // characters it owns and the face it is set in, so a translation is put back into exactly that line,
    // in that line's own face.
    const mixed: PdfTextItem[] = [
      { str: 'Chapter', transform: [1, 0, 0, 1, 10, 250], width: 70, height: 14, em: 14, ascent: 0.7, descent: -0.2, fontFamily: 'Cormorant', hasEOL: false },
      { str: ' One', transform: [1, 0, 0, 1, 80, 250], width: 30, height: 14, em: 14, ascent: 0.7, descent: -0.2, fontFamily: 'Cormorant', hasEOL: true },
      { str: 'Body text', transform: [1, 0, 0, 1, 10, 220], width: 90, height: 10, em: 10, ascent: 0.7, descent: -0.2, fontFamily: 'Source Serif', hasEOL: true },
      { str: 'second line', transform: [1, 0, 0, 1, 10, 206], width: 100, height: 10, em: 10, ascent: 0.7, descent: -0.2, fontFamily: 'Source Serif', hasEOL: true },
    ]
    const text = 'Chapter One\nBody text\nsecond line'
    const block = pageBlocks({
      text,
      items: mixed,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
    }).get('page-1-block-1')
    // The heading's two runs share one line, so its box owns everything from its first run's first
    // character to its last run's last one.
    expect(block?.lines.map(line => [line.start, line.end])).toEqual([[0, 11], [12, 21], [22, 33]])
    expect(block?.lines.map(line => text.slice(line.start, line.end)))
      .toEqual(['Chapter One', 'Body text', 'second line'])
    expect(block?.lines.map(line => line.fontFamily)).toEqual(['Cormorant', 'Source Serif', 'Source Serif'])
    expect(block?.lines.map(line => line.fontSize)).toEqual([14, 10, 10])
  })

  it('unit: explicit line ends stay separate at small type sizes', () => {
    const small: PdfTextItem[] = [
      { str: 'A', transform: [1, 0, 0, 1, 10, 200], width: 10, height: 1, em: 1, ascent: 0.8, descent: -0.2, hasEOL: true },
      { str: 'B', transform: [1, 0, 0, 1, 10, 199], width: 10, height: 1, em: 1, ascent: 0.8, descent: -0.2, hasEOL: true },
    ]
    const input = { text: 'A\nB', items: small, pageHeight: PAGE_HEIGHT }
    const block = pageBlocks({ ...input, units: [{ id: 'page-1-block-1', start: 0, end: 3 }] }).get('page-1-block-1')
    expect(block?.lines).toHaveLength(2)
    expect(block?.lines.map(line => [line.start, line.end])).toEqual([[0, 1], [2, 3]])
    expect(block?.lines.map(line => line.fontSize)).toEqual([1, 1])
    const marked = pageBlocks({
      text: 'A\nB',
      items: [
        { str: 'A', transform: [1, 0, 0, 1, 10, 200], width: 10, height: 1, em: 1, hasEOL: false },
        { str: '', hasEOL: true },
        { str: 'B', transform: [1, 0, 0, 1, 10, 199], width: 10, height: 1, em: 1, hasEOL: true },
      ],
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 3 }],
    }).get('page-1-block-1')
    expect(marked?.lines.map(line => [line.start, line.end])).toEqual([[0, 1], [2, 3]])
    const segmented = pageSegments(input)
    expect(segmented.layout).toBe('prose')
    expect(segmented.segments).toHaveLength(1)
    expect(segmented.segments[0]?.lines).toHaveLength(2)
  })

  it('unit: cross-unit patch overlap keeps both originals', () => {
    const items: PdfTextItem[] = [
      { str: 'BIG', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 20, em: 20, ascent: 0.8, descent: -0.2, fontFamily: 'serif', hasEOL: true },
      { str: 'small', transform: [1, 0, 0, 1, 10, 189], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, fontFamily: 'serif', hasEOL: true },
    ]
    const input = { text: 'BIG\nsmall', items, pageHeight: PAGE_HEIGHT }
    const plan = pageSegments(input)
    expect(plan.segments).toHaveLength(2)
    const ranges = plan.segments.map((segment, index) => ({ id: `u${String(index + 1)}`, start: segment.start, end: segment.end }))
    const result = pageBlocksResult({ ...input, units: ranges })
    expect(result.layout).toBe('prose')
    expect(result.blocks.size).toBe(0)
    expect([...(result.unplaceable ?? [])]).toEqual(['u1', 'u2'])
  })

  it('unit: a rejected narrow unit also makes its overlapping neighbour unsafe', () => {
    const result = pageBlocksResult({
      text: 'A\nB',
      pageHeight: PAGE_HEIGHT,
      items: [
        { str: 'A', transform: [1, 0, 0, 1, 10, 200], width: 1, height: 8, em: 10, ascent: 0.8, descent: -0.2, fontFamily: 'serif', hasEOL: true },
        { str: 'B', transform: [1, 0, 0, 1, 10, 195], width: 60, height: 8, em: 10, ascent: 0.8, descent: -0.2, fontFamily: 'serif', hasEOL: true },
      ],
      units: [{ id: 'u1', start: 0, end: 1 }, { id: 'u2', start: 2, end: 3 }],
    })
    expect([...(result.unplaceable ?? [])].sort()).toEqual(['u1', 'u2'])
    expect(result.blocks.size).toBe(0)
  })

  it('geometry: line boxes carry source ranges and reach past the glyph edges', () => {
    // The pad is what keeps the original glyphs' anti-aliased rim from showing along a patch: the patch
    // has to reach past the ink on every side, and stop well short of the next line's own box.
    const one: PdfTextItem[] = [
      { str: 'Alpha beta', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const block = pageBlocks({
      text: 'Alpha beta',
      items: one,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 10 }],
    }).get('page-1-block-1')
    const line = block?.lines[0]
    // The ink the page paints: from the left edge to the right one, 0.7 above the baseline at 100 and 0.2
    // below it.
    const ink = { left: 10, right: 70, top: 93, bottom: 102 }
    expect(line?.rect.x).toBeLessThan(ink.left)
    expect((line?.rect.x ?? 0) + (line?.rect.width ?? 0)).toBeGreaterThan(ink.right)
    expect(line?.rect.y).toBeLessThan(ink.top)
    expect((line?.rect.y ?? 0) + (line?.rect.height ?? 0)).toBeGreaterThan(ink.bottom)
    // A pad, not a bleed: an eighth of the type size on the sides and above, and a fifth of one below,
    // where the row a descent's rim lands in is painted whole rather than in part.
    expect(line?.rect.x).toBeCloseTo(ink.left - 1.8, 6)
    expect(line?.rect.width).toBeCloseTo(ink.right - ink.left + 3.6, 6)
    expect(line?.rect.y).toBeCloseTo(ink.top - 1.8, 6)
    expect(line?.rect.height).toBeCloseTo(ink.bottom - ink.top + 1.8 + 2.2, 6)
  })

  it('layout: a code listing keeps its original pixels', () => {
    // Most of the page's runs are monospace: pouring words through code lines scrambles both.
    const code: PdfTextItem[] = [
      { str: 'from vllm import LLM', transform: [1, 0, 0, 1, 10, 200], width: 120, height: 10, em: 10, ascent: 0.7, descent: -0.2, monospace: true, hasEOL: true },
      { str: 'model = LLM(model=', transform: [1, 0, 0, 1, 10, 185], width: 120, height: 10, em: 10, ascent: 0.7, descent: -0.2, monospace: true, hasEOL: true },
      { str: 'prose line here', transform: [1, 0, 0, 1, 10, 170], width: 120, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const result = pageBlocksResult({
      text: 'from vllm import LLM\nmodel = LLM(model=\nprose line here',
      items: code,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 48 }],
    })
    expect(result.layout).toBe('complex')
    expect(result.blocks.size).toBe(0)
  })

  it('layout: two columns of text keep their original pixels', () => {
    // Two left edges whose baselines interleave: a second column, not a list.
    const columns: PdfTextItem[] = []
    for (let index = 0; index < 4; index += 1) {
      columns.push({ str: 'left column line', transform: [1, 0, 0, 1, 10, 260 - index * 20], width: 100, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false })
      columns.push({ str: 'right column line', transform: [1, 0, 0, 1, 300, 260 - index * 20], width: 100, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true })
    }
    // The extraction text is the runs joined by their own line ends, as the reader builds it.
    const text = columns.map(item => `${item.str ?? ''}${item.hasEOL === true ? '\n' : ''}`).join('').replace(/\n$/, '')
    const result = pageBlocksResult({
      text,
      items: columns,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 100 }],
    })
    expect(result.layout).toBe('complex')
  })

  it('layout: running heads sharing a baseline do not make the page a table', () => {
    // A page of prose whose running head and printed folio share the top margin's baseline: two runs across
    // a wide gutter, which is exactly what a table's row looks like. They are the page's own printed line,
    // not cells, so the page is still one column and its paragraph is planned.
    const paged: PdfTextItem[] = [
      { str: 'Better Quotes', transform: [1, 0, 0, 1, 10, 295], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
      { str: '286', transform: [1, 0, 0, 1, 250, 295], width: 20, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Alpha beta', transform: [1, 0, 0, 1, 10, 200], width: 90, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Gamma delta', transform: [1, 0, 0, 1, 10, 186], width: 90, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = 'Better Quotes286\nAlpha beta\nGamma delta'
    const result = pageBlocksResult({
      text,
      items: paged,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 17, end: text.length }],
    })
    // One column of prose, so the body unit is placed over both of its lines.
    expect(result.layout).toBe('prose')
    expect(result.blocks.get('page-1-block-1')?.lines.map(line => [line.start, line.end]))
      .toEqual([[17, 27], [28, 39]])
    // The planner reads the same page as prose: one segment over the body lines, which owns neither margin.
    const planned = pageSegments({ text, items: paged, pageHeight: PAGE_HEIGHT })
    expect(planned.layout).toBe('prose')
    expect(planned.segments.map(segment => text.slice(segment.start, segment.end)))
      .toEqual(['Alpha beta\nGamma delta'])
    expect(pageMarginRanges({ text, items: paged, pageHeight: PAGE_HEIGHT }))
      .toEqual([{ start: 0, end: 16 }])
  })

  it('layout: a single-row table keeps its original pixels', () => {
    // One row with a cell on each side of a gutter is a table's row, not a paragraph: the page paints that
    // row's own rules between and below its cells, and a patch poured over the row covers them with paper.
    // One row is therefore enough to keep the page's pixels, and this pins that lower bound.
    const row: PdfTextItem[] = [
      { str: 'Left', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
      { str: 'Right', transform: [1, 0, 0, 1, 100, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const result = pageBlocksResult({
      text: 'LeftRight',
      items: row,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 9 }],
    })
    expect(result.layout).toBe('complex')
    expect(result.blocks.size).toBe(0)
  })

  it('layout: a two-by-two table keeps its original pixels', () => {
    // The smallest table: two rows, each a left cell and a right cell sharing a baseline and stopping
    // short of the other side of the gutter. Pouring down the left cells alone would scramble both
    // columns, so two rows are enough to keep the page's own pixels.
    const { text, items: table } = twoByTwoTable()
    const result = pageBlocksResult({
      text,
      items: table,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
    })
    expect(result.layout).toBe('complex')
    expect(result.blocks.size).toBe(0)
  })

  it('layout: a two-by-two table keeps its original pixels when its right column drifts', () => {
    // The same table with its right cell set at 100 on the first row and at 110 on the second. Clustering
    // the page's left edges would split that column into two single-run clusters, and no pair of columns
    // would then be found; the gate reads one row at a time, and both rows hold a cell on each side of the
    // gutter however far the right column drifts.
    const { text, items: table } = twoByTwoTable([100, 110])
    const result = pageBlocksResult({
      text,
      items: table,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
    })
    expect(result.layout).toBe('complex')
    expect(result.blocks.size).toBe(0)
  })

  it('layout: a single-row table with a narrow gutter keeps its original pixels', () => {
    // The same one-row table set tight: its cells stand 5 units apart. That is wider than the word space of
    // one line of body type and narrow enough that the rules the page paints between the cells sit inside
    // it, so the row is still two cells and pouring it as one paragraph would run them together.
    const row: PdfTextItem[] = [
      { str: 'Left', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
      { str: 'Right', transform: [1, 0, 0, 1, 75, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const result = pageBlocksResult({
      text: 'LeftRight',
      items: row,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 9 }],
    })
    expect(result.layout).toBe('complex')
    expect(result.blocks.size).toBe(0)
  })

  it('layout: a two-by-two table with a narrow gutter keeps its original pixels', () => {
    // Two rows whose right cell stands 5 units past the left cell's right edge: a table set tight, which the
    // gutter boundary must catch on each of its rows.
    const { text, items: table } = twoByTwoTable([75, 75])
    const result = pageBlocksResult({
      text,
      items: table,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
    })
    expect(result.layout).toBe('complex')
    expect(result.blocks.size).toBe(0)
  })

  it('layout: a single-row table tighter than a gutter keeps its original pixels', () => {
    // The same row set as tight as a page paints its rule: the cells stand 2 units apart, narrower than a
    // word space and so below the gutter boundary. Each side still holds 6 ems of type, which is a cell's
    // worth of text rather than the couple of words a word space separates, so the row is two cells.
    const row: PdfTextItem[] = [
      { str: 'Left', transform: [1, 0, 0, 1, 10, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
      { str: 'Right', transform: [1, 0, 0, 1, 72, 200], width: 60, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const result = pageBlocksResult({
      text: 'LeftRight',
      items: row,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 9 }],
    })
    expect(result.layout).toBe('complex')
    expect(result.blocks.size).toBe(0)
  })

  it('layout: a two-by-two table tighter than a gutter keeps its original pixels', () => {
    // Two rows of 60-unit cells set 2 units apart: the gap is below the gutter boundary, so the boundary
    // alone reads the page as prose and pours one patch across both cells and the rule between them. Both
    // sides of every row are 6 ems of type, which is what tells these rows from a line split at word spaces.
    const { text, items: table } = twoByTwoTable([72, 72])
    const result = pageBlocksResult({
      text,
      items: table,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
    })
    expect(result.layout).toBe('complex')
    expect(result.blocks.size).toBe(0)
    // The planner applies the same page-level gate, so a tight table is never sent for translation either.
    expect(pageSegments({ text, items: table, pageHeight: PAGE_HEIGHT }).segments).toHaveLength(0)
  })

  it('layout: a single-row table of short cells keeps its original pixels', () => {
    // A table's row need not hold a column's worth of text on each side: `No` and `Yes` set one or two units
    // apart are two cells, and the length of the sides alone reads the row as prose and pours one patch
    // across both cells and the rule the page paints between them.
    for (const gap of [1, 2]) {
      for (const widths of SHORT_CELL_WIDTHS) {
        const row = shortCellRow('No', 'Yes', widths, gap, 200, true)
        const text = textOf(row)
        const result = pageBlocksResult({
          text,
          items: row,
          pageHeight: PAGE_HEIGHT,
          units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
        })
        expect(result.layout, `gap ${String(gap)} widths ${widths.join('/')}`).toBe('complex')
        expect(result.blocks.size, `gap ${String(gap)} widths ${widths.join('/')}`).toBe(0)
      }
    }
  })

  it('layout: a two-by-two table of short cells keeps its original pixels', () => {
    // Two such rows: a table of short labels is still a table, and the gate reads one row at a time.
    for (const gap of [1, 2]) {
      for (const widths of SHORT_CELL_WIDTHS) {
        const page = [
          ...shortCellRow('No', 'Yes', widths, gap, 200, true),
          ...shortCellRow('On', 'Off', widths, gap, 180, true),
        ]
        const text = textOf(page)
        const result = pageBlocksResult({
          text,
          items: page,
          pageHeight: PAGE_HEIGHT,
          units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
        })
        expect(result.layout, `gap ${String(gap)} widths ${widths.join('/')}`).toBe('complex')
        expect(result.blocks.size, `gap ${String(gap)} widths ${widths.join('/')}`).toBe(0)
      }
    }
  })

  it('layout: short cells that touch are prose', () => {
    // A bold lead-in meets the roman text after it, and a producer re-encoding the page may round that seam
    // down to a fraction of a unit. A seam narrower than a whole unit is one piece of text whatever the two
    // sides spell, so these two short labels are one line of prose and its unit is poured through them.
    for (const gap of [0, 0.8]) {
      const row = shortCellRow('No', 'Yes', [12, 15], gap, 200, true)
      const text = textOf(row)
      const result = pageBlocksResult({
        text,
        items: row,
        pageHeight: PAGE_HEIGHT,
        units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
      })
      expect(result.layout, `gap ${String(gap)}`).toBe('prose')
      expect(result.blocks.size, `gap ${String(gap)}`).toBe(1)
    }
  })

  it('layout: short runs set in lowercase are prose', () => {
    // An extraction may report every word as its own run, and a two-letter run set a unit or two from the
    // word before it is a word. A lowercase run is never a table's cell, so these rows stay one line of prose
    // and their units are poured through them.
    for (const gap of [1, 2]) {
      const page = [
        ...shortCellRow('aa', 'cc', [12, 15], gap, 200, true),
        ...shortCellRow('dd', 'ee', [12, 15], gap, 180, true),
      ]
      const text = textOf(page)
      const result = pageBlocksResult({
        text,
        items: page,
        pageHeight: PAGE_HEIGHT,
        units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
      })
      expect(result.layout, `gap ${String(gap)}`).toBe('prose')
      expect(result.blocks.size, `gap ${String(gap)}`).toBe(1)
    }
  })

  it('layout: a lead-in that touches the text after it is not a table', () => {
    // A book's body sets a bold lead-in touching the roman text after it, and both sides of that seam are
    // longer than a cell's worth of type. Read by length alone the line is a row's two cells and the whole
    // page keeps its pixels; a seam of no width is one piece of text across a face change, so the page is
    // prose and its unit is poured through both of its lines.
    const { text, items: page } = leadInPage(0)
    const result = pageBlocksResult({
      text,
      items: page,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
    })
    expect(result.layout).toBe('prose')
    expect(result.blocks.get('page-1-block-1')?.lines.map(line => [line.start, line.end]))
      .toEqual([[0, 25], [26, text.length]])
  })

  it('layout: a lead-in a fraction of a unit from its text is not a table', () => {
    // A producer re-encoding the page rounds that seam down to 0.8 of a unit. The gate reads a seam narrower
    // than a whole unit as one piece of text whatever its two sides measure, so the page is prose.
    const { text, items: page } = leadInPage(0.8)
    const result = pageBlocksResult({
      text,
      items: page,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
    })
    expect(result.layout).toBe('prose')
    expect(result.blocks.size).toBe(1)
  })

  it('layout: a lead-in one unit from its text is a table row', () => {
    // The narrow-gap test starts a whole unit apart: a row whose two runs stand that far apart is read as two
    // cells, so the page keeps its pixels.
    const { text, items: page } = leadInPage(1)
    const result = pageBlocksResult({
      text,
      items: page,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
    })
    expect(result.layout).toBe('complex')
    expect(result.blocks.size).toBe(0)
  })

  it('layout: a lead-in two units from its text is a table row', () => {
    // The same page with its two runs two units apart: inside the narrow band, so the seam that keeps a
    // touching lead-in prose does not reach it and the page keeps its pixels.
    const { text, items: page } = leadInPage(2)
    const result = pageBlocksResult({
      text,
      items: page,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
    })
    expect(result.layout).toBe('complex')
    expect(result.blocks.size).toBe(0)
  })

  it('layout: a two-by-two table plans no units', () => {
    // The planner applies the same page-level gate, so a table is never sent for translation only to be
    // refused when the layer draws it.
    const { text, items: table } = twoByTwoTable()
    const result = pageSegments({ text, items: table, pageHeight: PAGE_HEIGHT })
    expect(result.layout).toBe('complex')
    expect(result.segments).toHaveLength(0)
  })

  it('layout: one code paragraph keeps the whole page original', () => {
    // A mixed page: a prose unit above, a code unit below. The gate is the page's, so neither unit is
    // poured — a half-translated page is the scramble the gate exists to prevent.
    const mixed: PdfTextItem[] = [
      { str: 'Prose that runs', transform: [1, 0, 0, 1, 10, 250], width: 120, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'from vllm import LLM', transform: [1, 0, 0, 1, 10, 200], width: 120, height: 10, em: 10, ascent: 0.7, descent: -0.2, monospace: true, hasEOL: true },
      { str: 'model = LLM(model=', transform: [1, 0, 0, 1, 10, 185], width: 120, height: 10, em: 10, ascent: 0.7, descent: -0.2, monospace: true, hasEOL: true },
    ]
    const result = pageBlocksResult({
      text: 'Prose that runs\nfrom vllm import LLM\nmodel = LLM(model=',
      items: mixed,
      pageHeight: PAGE_HEIGHT,
      units: [
        { id: 'page-1-block-1', start: 0, end: 15 },
        { id: 'page-1-block-2', start: 16, end: 52 },
      ],
    })
    expect(result.layout).toBe('complex')
    expect(result.blocks.size).toBe(0)
  })

  it('layout: a single column of prose is placed', () => {
    const result = pageBlocksResult({
      text: PAGE_TEXT,
      items: items(),
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 10 }],
    })
    expect(result.layout).toBe('prose')
    expect(result.blocks.size).toBe(1)
  })

  it('layout: a prose line split at word spaces is not a table with cells', () => {
    // An extraction may report each word as its own run, the space between two words being the only gap. A
    // word space is narrower than a page's gutter, so the two runs are still one line of one column of prose,
    // and its unit is poured through both lines.
    const split: PdfTextItem[] = [
      { str: 'Alpha', transform: [1, 0, 0, 1, 10, 200], width: 50, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
      { str: 'beta', transform: [1, 0, 0, 1, 63, 200], width: 40, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Gamma', transform: [1, 0, 0, 1, 10, 186], width: 55, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: false },
      { str: 'delta', transform: [1, 0, 0, 1, 68, 186], width: 42, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = 'Alphabeta\nGammadelta'
    const result = pageBlocksResult({
      text,
      items: split,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
    })
    expect(result.layout).toBe('prose')
    // Each line owns both of its words: the gap between them is the line's own space, not a cell boundary.
    expect(result.blocks.get('page-1-block-1')?.lines.map(line => [line.start, line.end])).toEqual([[0, 9], [10, 20]])
  })

  it('segments: a page splits into its layout paragraphs, each with its own range', () => {
    // A heading, a paragraph, then a second paragraph after a wider gap — and a header and folio in the
    // margins that belong to no segment.
    const seg: PdfTextItem[] = [
      { str: 'Running head', transform: [1, 0, 0, 1, 10, 295], width: 50, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Chapter title', transform: [1, 0, 0, 1, 10, 250], width: 80, height: 14, em: 14, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'First paragraph line', transform: [1, 0, 0, 1, 10, 220], width: 120, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'and its second line', transform: [1, 0, 0, 1, 10, 206], width: 110, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Second paragraph', transform: [1, 0, 0, 1, 10, 150], width: 90, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'folio', transform: [1, 0, 0, 1, 10, 20], width: 20, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = seg.map(item => `${item.str ?? ''}${item.hasEOL === true ? '\n' : ''}`).join('').replace(/\n$/, '')
    const result = pageSegments({ text, items: seg, pageHeight: PAGE_HEIGHT })
    expect(result.layout).toBe('prose')
    const slices = result.segments.map(segment => text.slice(segment.start, segment.end))
    // The margins keep their own text; the three body paragraphs are three segments.
    expect(slices).toEqual(['Chapter title', 'First paragraph line\nand its second line', 'Second paragraph'])
    // Every segment carries the line boxes its translation fills.
    expect(result.segments.map(segment => segment.lines.length)).toEqual([1, 2, 1])
    expect(result.segments[2]?.rect.y).toBeGreaterThan(result.segments[1]?.rect.y ?? 0)
  })

  it('segments: a sustained indented block splits from the body around it', () => {
    const items: PdfTextItem[] = [
      { str: 'Body one', transform: [1, 0, 0, 1, 10, 220], width: 80, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Body two', transform: [1, 0, 0, 1, 10, 206], width: 80, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Callout one', transform: [1, 0, 0, 1, 14, 192], width: 70, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Callout two', transform: [1, 0, 0, 1, 14, 178], width: 70, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Callout three', transform: [1, 0, 0, 1, 14, 164], width: 70, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Body three', transform: [1, 0, 0, 1, 10, 150], width: 80, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = items.map(item => `${item.str}\n`).join('').replace(/\n$/, '')
    const result = pageSegments({ text, items, pageHeight: PAGE_HEIGHT })
    expect(result.layout).toBe('prose')
    expect(result.segments.map(segment => text.slice(segment.start, segment.end))).toEqual([
      'Body one\nBody two',
      'Callout one\nCallout two\nCallout three',
      'Body three',
    ])
  })

  it('segments: a one-line first-line indent stays in its paragraph', () => {
    const items: PdfTextItem[] = [
      { str: 'Indented first line', transform: [1, 0, 0, 1, 14, 220], width: 90, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Continuation', transform: [1, 0, 0, 1, 10, 206], width: 70, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = items.map(item => `${item.str}\n`).join('').replace(/\n$/, '')
    const result = pageSegments({ text, items, pageHeight: PAGE_HEIGHT })
    expect(result.segments.map(segment => text.slice(segment.start, segment.end))).toEqual([text])
  })

  it('segments: a first-line indent does not hide a later sustained callout', () => {
    const items: PdfTextItem[] = [
      { str: 'Indented first', transform: [1, 0, 0, 1, 14, 220], width: 80, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Body continuation', transform: [1, 0, 0, 1, 10, 206], width: 90, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Callout one', transform: [1, 0, 0, 1, 14, 192], width: 70, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Callout two', transform: [1, 0, 0, 1, 14, 178], width: 70, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Body resumes', transform: [1, 0, 0, 1, 10, 164], width: 80, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = items.map(item => `${item.str}\n`).join('').replace(/\n$/, '')
    const result = pageSegments({ text, items, pageHeight: PAGE_HEIGHT })
    expect(result.segments.map(segment => text.slice(segment.start, segment.end))).toEqual([
      'Indented first\nBody continuation',
      'Callout one\nCallout two',
      'Body resumes',
    ])
  })

  it('segments: a large heading inside the top margin band', () => {
    // The title of a chapter opening starts inside the top margin band, where the running head also sits.
    // The title is set at twice the body's size, so it is the page's first line of type and belongs to the
    // page's translatable text; the small head and the folio are the page's own printed matter.
    const paged: PdfTextItem[] = [
      { str: 'H. Roitman', transform: [1, 0, 0, 1, 10, 299], width: 40, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Chapter Two', transform: [1, 0, 0, 1, 10, 292], width: 160, height: 28, em: 28, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Body line one', transform: [1, 0, 0, 1, 10, 200], width: 120, height: 14, em: 14, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Body line two', transform: [1, 0, 0, 1, 10, 186], width: 120, height: 14, em: 14, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: '286', transform: [1, 0, 0, 1, 10, 20], width: 20, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = paged.map(item => `${item.str ?? ''}${item.hasEOL === true ? '\n' : ''}`).join('').replace(/\n$/, '')
    const result = pageSegments({ text, items: paged, pageHeight: PAGE_HEIGHT })
    expect(result.layout).toBe('prose')
    // The title is a segment of its own; the two body lines make the next one.
    expect(result.segments.map(segment => text.slice(segment.start, segment.end)))
      .toEqual(['Chapter Two', 'Body line one\nBody line two'])
    expect(result.segments.map(segment => segment.lines.map(line => line.fontSize))).toEqual([[28], [14, 14]])
    // The head and the folio feed neither a segment nor a slot: the page keeps their pixels.
    expect(result.segments.flatMap(segment => segment.lines).map(line => text.slice(line.start, line.end)))
      .toEqual(['Chapter Two', 'Body line one', 'Body line two'])
    expect(pageMarginRanges({ text, items: paged, pageHeight: PAGE_HEIGHT }))
      .toEqual([{ start: 0, end: 10 }, { start: 51, end: 54 }])
    // A unit over the page's own text — the title and the two body lines, which the plan keeps clear of
    // both margins — is placed over the title too, so its translation lands there.
    const block = pageBlocks({
      text,
      items: paged,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 11, end: 51 }],
    }).get('page-1-block-1')
    expect(block?.lines.map(line => line.fontSize)).toEqual([28, 14, 14])
  })

  it('segments: a large numeric title inside the top margin band stays content', () => {
    // A year set as a chapter's title starts inside the top margin band at twice the body's size, while the
    // page prints a running folio in that same band at body size. Size decides first: the title's digits are
    // the page's text and are planned, and only the small folio's digits are the page's printed number.
    const paged: PdfTextItem[] = [
      { str: '12', transform: [1, 0, 0, 1, 250, 296], width: 20, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: '2026', transform: [1, 0, 0, 1, 10, 292], width: 80, height: 28, em: 28, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Body line one', transform: [1, 0, 0, 1, 10, 200], width: 120, height: 14, em: 14, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Body line two', transform: [1, 0, 0, 1, 10, 186], width: 120, height: 14, em: 14, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: '287', transform: [1, 0, 0, 1, 10, 20], width: 20, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = paged.map(item => `${item.str ?? ''}${item.hasEOL === true ? '\n' : ''}`).join('').replace(/\n$/, '')
    const result = pageSegments({ text, items: paged, pageHeight: PAGE_HEIGHT })
    expect(result.layout).toBe('prose')
    // The title is a segment of its own at its own size; the two body lines make the next one.
    expect(result.segments.map(segment => text.slice(segment.start, segment.end)))
      .toEqual(['2026', 'Body line one\nBody line two'])
    expect(result.segments.map(segment => segment.lines.map(line => line.fontSize))).toEqual([[28], [14, 14]])
    // Only the small folios are printed matter: the head-band number and the page number below the body.
    expect(pageMarginRanges({ text, items: paged, pageHeight: PAGE_HEIGHT }))
      .toEqual([{ start: 0, end: 2 }, { start: 36, end: 39 }])
    // A unit over the title and the body is placed over the title too, at the title's own size.
    const block = pageBlocks({
      text,
      items: paged,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 3, end: 35 }],
    }).get('page-1-block-1')
    expect(block?.lines.map(line => line.fontSize)).toEqual([28, 14, 14])
  })

  it('segments: a large roman numeral title inside the top margin band stays content', () => {
    // Front matter numbers its pages in Roman numerals, and a chapter may open on one: `XII` set at twice the
    // body's size inside the top band is the page's first line of type, while the small `xii` beside it is the
    // page's printed number. Size decides first, so the title is planned at its own size and only the small
    // folio is printed matter — the Roman letters change which runs are folios, never which side decides.
    const paged: PdfTextItem[] = [
      { str: 'xii', transform: [1, 0, 0, 1, 250, 296], width: 20, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'XII', transform: [1, 0, 0, 1, 10, 292], width: 80, height: 28, em: 28, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Body line one', transform: [1, 0, 0, 1, 10, 200], width: 120, height: 14, em: 14, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'Body line two', transform: [1, 0, 0, 1, 10, 186], width: 120, height: 14, em: 14, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: '287', transform: [1, 0, 0, 1, 10, 20], width: 20, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = textOf(paged)
    const result = pageSegments({ text, items: paged, pageHeight: PAGE_HEIGHT })
    expect(result.layout).toBe('prose')
    expect(result.segments.map(segment => text.slice(segment.start, segment.end)))
      .toEqual(['XII', 'Body line one\nBody line two'])
    expect(result.segments.map(segment => segment.lines.map(line => line.fontSize))).toEqual([[28], [14, 14]])
    // The small Roman folio above and the page number below are printed matter; the large title is not.
    expect(pageMarginRanges({ text, items: paged, pageHeight: PAGE_HEIGHT }))
      .toEqual([{ start: 0, end: 3 }, { start: 36, end: 39 }])
    // A unit over the title and the body is placed over the title too, at the title's own size.
    const block = pageBlocks({
      text,
      items: paged,
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 4, end: 35 }],
    }).get('page-1-block-1')
    expect(block?.lines.map(line => line.fontSize)).toEqual([28, 14, 14])
  })

  it('segments: a roman folio stays in the margin of a page with no body', () => {
    // A title page: its title stands in the top band and its folio in the bottom one, with no body run to
    // measure type against. Front matter numbers its pages in Roman numerals, so a numeral of those letters
    // is the page's printed number, in either case; the margin covers it and no unit is planned over it.
    for (const folio of ['xii', 'XII']) {
      const titlePage: PdfTextItem[] = [
        { str: 'Title Page', transform: [1, 0, 0, 1, 10, 1036], width: 160, height: 28, em: 28, ascent: 0.7, descent: -0.2, hasEOL: true },
        { str: folio, transform: [1, 0, 0, 1, 10, 56], width: 20, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      ]
      const text = `Title Page\n${folio}`
      const result = pageSegments({ text, items: titlePage, pageHeight: LETTER_PAGE_HEIGHT })
      expect(result.segments.map(segment => text.slice(segment.start, segment.end)), folio).toEqual(['Title Page'])
      expect(pageMarginRanges({ text, items: titlePage, pageHeight: LETTER_PAGE_HEIGHT }), folio)
        .toEqual([{ start: 11, end: 11 + folio.length }])
      // A unit reaching the folio cannot be poured: the margin keeps the page's own number, so it is refused.
      expect(pageBlocks({
        text,
        items: titlePage,
        pageHeight: LETTER_PAGE_HEIGHT,
        units: [{ id: 'page-1-block-1', start: 0, end: text.length }],
      }).size, folio).toBe(0)
    }
  })

  it('segments: a page with no body keeps its title and drops only the folio', () => {
    // A title page: one line of type inside the top band and a folio inside the bottom one, with no body
    // run to measure the type against. Only the folio is the page's printed matter, so the title is planned.
    const titlePage: PdfTextItem[] = [
      { str: 'Title Page', transform: [1, 0, 0, 1, 10, 1036], width: 160, height: 28, em: 28, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: '12', transform: [1, 0, 0, 1, 10, 56], width: 20, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = 'Title Page\n12'
    const result = pageSegments({ text, items: titlePage, pageHeight: LETTER_PAGE_HEIGHT })
    expect(result.segments.map(segment => text.slice(segment.start, segment.end))).toEqual(['Title Page'])
    expect(pageMarginRanges({ text, items: titlePage, pageHeight: LETTER_PAGE_HEIGHT })).toEqual([{ start: 11, end: 13 }])
  })

  it('segments: a large numeric title of a page with no body stays content', () => {
    // A part-title page whose whole text is a year and a page number, both spelled in digits. With no body
    // run there is no body size for the size test, and the folio's shape test alone reads the year as the
    // page's printed number, so the year is dropped untranslated. The page's own height decides instead:
    // type set above a sixtieth of it is the page's display type and is planned, and the small folio below
    // that line keeps its pixels.
    const partTitle: PdfTextItem[] = [
      { str: '2026', transform: [1, 0, 0, 1, 10, 1036], width: 80, height: 28, em: 28, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: '9', transform: [1, 0, 0, 1, 500, 56], width: 10, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const text = '2026\n9'
    const result = pageSegments({ text, items: partTitle, pageHeight: LETTER_PAGE_HEIGHT })
    expect(result.layout).toBe('prose')
    expect(result.segments.map(segment => text.slice(segment.start, segment.end))).toEqual(['2026'])
    // The title's digits are the page's text, planned at the title's own size.
    expect(result.segments.map(segment => segment.lines.map(line => line.fontSize))).toEqual([[28]])
    // Only the page number is printed matter, so only its range is a margin.
    expect(pageMarginRanges({ text, items: partTitle, pageHeight: LETTER_PAGE_HEIGHT })).toEqual([{ start: 5, end: 6 }])
    // A unit over the title is poured over the title's line.
    const block = pageBlocks({
      text,
      items: partTitle,
      pageHeight: LETTER_PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 4 }],
    }).get('page-1-block-1')
    expect(block?.lines.map(line => line.fontSize)).toEqual([28])
  })

  it('segments: small lowercase words of a page with no body are not titles', () => {
    // `mix` and `civil` spell themselves out of the letters front matter prints its page numbers in, so the
    // shape test alone reads them as the page's printed number. A page with no body run measures type against
    // its own height, and a word set at the page's body size sits below that line: size decides, never the
    // letters, and a word the page sets that small is no title of the page.
    const small: PdfTextItem[] = [
      { str: 'mix', transform: [1, 0, 0, 1, 10, 1036], width: 20, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'civil', transform: [1, 0, 0, 1, 10, 56], width: 30, height: 10, em: 10, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const smallText = 'mix\ncivil'
    expect(pageSegments({ text: smallText, items: small, pageHeight: LETTER_PAGE_HEIGHT }).segments).toHaveLength(0)
    expect(pageMarginRanges({ text: smallText, items: small, pageHeight: LETTER_PAGE_HEIGHT }))
      .toEqual([{ start: 0, end: 3 }, { start: 4, end: 9 }])
    // The same two words set at the page's display size are its text, whatever letters they spell.
    const large: PdfTextItem[] = [
      { str: 'mix', transform: [1, 0, 0, 1, 10, 1036], width: 60, height: 28, em: 28, ascent: 0.7, descent: -0.2, hasEOL: true },
      { str: 'civil', transform: [1, 0, 0, 1, 10, 1011], width: 80, height: 28, em: 28, ascent: 0.7, descent: -0.2, hasEOL: true },
    ]
    const largeText = 'mix\ncivil'
    expect(pageSegments({ text: largeText, items: large, pageHeight: LETTER_PAGE_HEIGHT }).segments
      .map(segment => largeText.slice(segment.start, segment.end))).toEqual(['mix\ncivil'])
  })

  it('fallback: runs that do not reproduce the page text yield no blocks', () => {
    const blocks = pageBlocks({
      text: 'A different extraction',
      items: items(),
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-1-block-1', start: 0, end: 10 }],
    })
    expect(blocks.size).toBe(0)
  })

  it('fallback: a unit outside every run has no block', () => {
    const blocks = pageBlocks({
      text: PAGE_TEXT,
      items: items(),
      pageHeight: PAGE_HEIGHT,
      units: [{ id: 'page-9-block-1', start: 30, end: 40 }],
    })
    expect(blocks.size).toBe(0)
  })

  it('offsets: each page starts after the previous page and its one joining newline', () => {
    expect(pageOffsets([{ text: 'Alpha' }, { text: 'Beta' }, { text: '' }, { text: 'Gamma' }]))
      .toEqual([0, 6, 11, 12])
  })
})
