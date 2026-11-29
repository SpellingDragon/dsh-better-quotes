/**
 * Set a translation into the original paragraph's line boxes.
 *
 * A translated page keeps the original's layout only if every translated line lands in the box the
 * original line occupied: a heading slot stays where the heading is, a line inside a coloured banner
 * stays on the banner. The translation is therefore poured into the original line boxes in order — one
 * translated line per box, each at that box's own type size — and the type shrinks toward the readable
 * floor only when the words do not fit the boxes.
 *
 * Two rules keep a poured paragraph looking set rather than spilled. A translation shorter than the boxes
 * it has is spread over them, instead of sitting in the leading boxes and leaving the paragraph's tail as
 * bare paper — and every box takes a character before the rest are shared out. And a Chinese line never
 * begins with a closing mark: the characters before the mark move down with it until one that may open the
 * line leads them, with the boxes before it giving characters back in turn, so the marks of a run open a line
 * together rather than a mark opening one alone. A break that leaves the mark no character to move down with
 * it is no break at all.
 *
 * A layout that leaves a line box bare is not a layout: the page would paint that box over the original
 * line and show bare paper, so the words are set again one step smaller, and the paragraph keeps its
 * original when no step fills every box. A caller that measures what the faces paint hands that measure
 * along, and every candidate that fills the boxes is measured again at the size that step sets: a candidate
 * its measure refuses is set one step smaller too, so the words land at the size the faces hold them instead
 * of keeping the original at the first size the ems fit.
 * @module src/client/reading/inplace-fit
 */

/** How wide one character is at one em: a full em for a character drawn, half for a space. */
export type AdvanceModel = (character: string) => number

/** Smallest fraction of the original type size a translation may shrink to. */
export const FIT_FLOOR = 0.85

/** Shrink steps tried between the original size and the floor. */
const FIT_STEPS = 4

/** Whether a character is drawn full-width: CJK, CJK punctuation, and full-width forms. */
const fullWidth = (character: string): boolean => /[\u2E80-\u9FFF\u3000-\u303F\uFF00-\uFFEF]/.test(character)

/** Advance of a space, in em: half the em, while every character drawn reserves the whole one. */
const SPACE_ADVANCE = 0.5

/**
 * Default advance: a full em for every character drawn, half for the space.
 *
 * A width table guessed per character under-estimates what a face paints somewhere: measured over the faces
 * the sample is set in, 216 of 785 characters ran wider than their table entry — an @ runs about 0.9 em —
 * and four of them filled a 20.81 box that the 0.65 em entry called a fit, which the browser then clipped.
 * An estimate under the painted width loses the words at the line's end, while an estimate over it only
 * wraps the line early, so every character but the space takes the whole em. A full-width form is drawn at
 * its em even where it is blank, and keeps that em here rather than the half of a space.
 */
export const defaultAdvance: AdvanceModel = (character) =>
  fullWidth(character) || !/\s/.test(character) ? 1 : SPACE_ADVANCE

/**
 * Marks a Chinese line may not begin with: the sentence marks, the closing brackets, and the closing
 * quotes.
 */
const CLOSING_MARKS = new Set([...'，。、：；！？', ...'）］｝〉》」』】〕', ...'”’'])

/** Characters that occupy no visible slot, including zero-width format controls. */
const INVISIBLE_CHARACTER = /[\p{Cf}\p{Cc}\p{M}\p{Zl}\p{Zp}\s]/gu

/** Whether text contains at least one character a reader can see. */
const hasVisibleCharacters = (text: string): boolean => text.replace(INVISIBLE_CHARACTER, '') !== ''

/** One original line box the translation fills, with the type size that line is set at. */
export interface SlotLine {
  /** Width the translation line may take, in page-space display units. */
  readonly width: number
  /** Type size of the original line, in page-space display units. */
  readonly fontSize: number
}

/** One translated line placed in an original line box. */
export interface SlotText {
  /** The translated words on this line, verbatim. */
  readonly text: string
  /** Type size the line is set at, never above its original size. */
  readonly size: number
}

/** The translation poured into the original's line boxes. */
export interface SlotLayout {
  /** One entry per original line, in order: the translated line, or undefined for an unused box. */
  readonly slots: readonly (SlotText | undefined)[]
  /** Whether every word found a box and every box took visible characters, at the floor size or above. */
  readonly fits: boolean
}

/**
 * Pour one translation into the original's line boxes.
 * @param lines - the original's line boxes, in reading order.
 * @param text - the translation; a blank line starts a new line box, while a single newline (the engine
 * mirroring the original's line breaks) is joined.
 * @param advance - character widths in em, by script.
 * @param accept - a caller's own measure of a candidate layout, asked of every candidate that fills every
 * box before it is returned; a candidate it refuses is set again one step smaller, and the translation is
 * blocked only when the smallest step's candidate is refused as well.
 * @returns the placed lines and whether the whole translation fits; a blocked translation places nothing.
 */
export function layoutInSlots(
  lines: readonly SlotLine[],
  text: string,
  advance: AdvanceModel = defaultAdvance,
  accept?: (slots: readonly SlotText[]) => boolean,
): SlotLayout {
  const paragraphs = paragraphsOf(text)
  for (let step = 0; step <= FIT_STEPS; step += 1) {
    const factor = 1 - ((1 - FIT_FLOOR) * step) / FIT_STEPS
    const placed = pour(lines, paragraphs, factor, advance)
    if (placed === undefined) continue
    // A paragraph that reached this step with a box left bare is set again one step smaller, where the
    // words it has take more of the boxes' room: only a pour that fills every box with visible characters is
    // a layout.
    const filled = placed.filter((slot): slot is SlotText => slot !== undefined && hasVisibleCharacters(slot.text))
    if (filled.length !== placed.length) continue
    // A pour filling every box is a layout in the fitter's own ems, not yet one on the page: the caller's
    // measure of what the faces paint decides this step, and a candidate it refuses takes the next one.
    if (accept !== undefined && !accept(filled)) continue
    return { slots: placed, fits: true }
  }
  return { slots: lines.map(() => undefined), fits: false }
}

/**
 * Split a translation into paragraphs and join the line breaks inside each one.
 *
 * Engines usually answer a whole page line for line, so most single newlines mirror the original's own
 * line breaks rather than paragraphs of the translation; treating each as a paragraph would spend a line
 * box per source line and overflow the page. Two or more newlines are a real paragraph break. A join puts
 * a space between two Latin words and nothing between two CJK characters.
 * @param text - the translation, verbatim.
 * @returns the paragraphs to pour into the line boxes.
 */
function paragraphsOf(text: string): readonly string[] {
  return text
    .replace(/\n+$/, '')
    .split(/\n{2,}/)
    .map(paragraph => paragraph.split('\n').reduce((joined, line) => {
      if (joined === '' || line === '') return joined + line
      const glue = fullWidth(joined.slice(-1)) || fullWidth(line[0] ?? '') ? '' : ' '
      return joined + glue + line
    }, ''))
    .filter(paragraph => hasVisibleCharacters(paragraph))
}

/** Width one line of text takes at one type size. */
function measure(text: string, size: number, advance: AdvanceModel): number {
  let width = 0
  for (const character of text) width += advance(character) * size
  return width
}

/**
 * How many characters move down with a closing mark that overflowed the box they were set in.
 *
 * A mark may not begin a line, and neither may a run of marks: the box's characters move down with the mark
 * until one that may open the line leads them, so they open it together rather than the mark opening it alone.
 * A box whose words are marks alone has no such character, and a box that would keep none of its words leaves
 * the line below to open on the mark — neither is a break the boxes offer.
 * @param text - the characters the box holds when the mark overflows it.
 * @returns how many of them move down with the mark, or undefined when the box offers no line the mark may open.
 */
function carriedWithMark(text: readonly string[]): number | undefined {
  let lead = text.length - 1
  while (lead >= 0 && CLOSING_MARKS.has(text[lead] ?? '')) lead -= 1
  return lead < 1 ? undefined : text.length - lead
}

/** One attempt to fill the boxes at one shrink factor. */
function pour(
  lines: readonly SlotLine[],
  paragraphs: readonly string[],
  factor: number,
  advance: AdvanceModel,
): readonly (SlotText | undefined)[] | undefined {
  const broken: (readonly SlotText[])[] = []
  let slot = 0
  for (const paragraph of paragraphs) {
    const poured = breakLine(lines, slot, paragraph, factor, advance)
    if (poured === undefined) return undefined
    broken.push(poured)
    slot += poured.length
  }
  const counts = [...spreadCounts(lines.length, paragraphs, broken)]
  const slots: (SlotText | undefined)[] = lines.map(() => undefined)
  slot = 0
  for (const [index, paragraph] of paragraphs.entries()) {
    const needed = broken[index]?.length ?? 0
    let count = counts[index] ?? 0
    // A paragraph that fits in fewer boxes than it is given takes its share of them instead, so the words
    // reach the paragraph's last line rather than stopping partway down it.
    let spread = count > needed ? spreadLine(lines, slot, paragraph, count, factor, advance) : undefined
    // A later paragraph can use a box that would force this one into an illegal closing-mark-only line.
    while (spread === undefined && count > needed) {
      const receiver = counts.findIndex((value, candidate) => candidate > index
        && value < [...(paragraphs[candidate] ?? '')].length)
      if (receiver < 0) break
      count -= 1
      counts[index] = count
      counts[receiver] = (counts[receiver] ?? 0) + 1
      spread = spreadLine(lines, slot, paragraph, count, factor, advance)
    }
    for (const line of spread ?? broken[index] ?? []) {
      slots[slot] = line
      slot += 1
    }
  }
  return slots
}

/**
 * Break one paragraph into the boxes it takes, filling each box before carrying on to the next.
 * @param lines - the paragraph's line boxes, in reading order.
 * @param start - the first box this paragraph may take.
 * @param paragraph - the paragraph's words, verbatim.
 * @param factor - the shrink this attempt sets the type at.
 * @param advance - character widths in em, by script.
 * @returns the lines, one per box, or undefined when the words do not fit the boxes left, or when the only
 * break the boxes offer would open a line on a closing mark.
 */
function breakLine(
  lines: readonly SlotLine[],
  start: number,
  paragraph: string,
  factor: number,
  advance: AdvanceModel,
): readonly SlotText[] | undefined {
  const placed: SlotText[] = []
  let index = start
  let current = lines[index]
  if (current === undefined) return undefined
  let size = current.fontSize * factor
  let text: string[] = []
  let used = 0
  for (const character of paragraph) {
    const width = advance(character) * size
    if (used + width > current.width) {
      // The box is full; carry the character to the next box and take that box's own size.
      if (text.length === 0) return undefined
      // A closing mark cannot open a line, so the characters before it move down with it until one that may
      // open the line leads them. A box holding nothing but marks has no character to open with, and no break
      // to give: the words as a whole take another shrink step, and keep the original when no step places them.
      const moved = CLOSING_MARKS.has(character) ? carriedWithMark(text) : 0
      if (moved === undefined) return undefined
      const carry = [...text.slice(text.length - moved), character]
      placed.push({ text: text.slice(0, text.length - moved).join(''), size })
      index += 1
      current = lines[index]
      if (current === undefined) return undefined
      size = current.fontSize * factor
      text = carry
      used = measure(carry.join(''), size, advance)
      // A character wider than an empty box never fits, at any shrink this attempt allows.
      if (used > current.width) return undefined
      continue
    }
    text.push(character)
    used += width
  }
  placed.push({ text: text.join(''), size })
  return placed
}

/**
 * Break one paragraph into exactly `count` boxes, with each box taking the share of the words its own width
 * has room for.
 *
 * Equal shares of the characters suit a paragraph whose boxes are equal. A page's boxes are not equal: a
 * heading runs wider than the body under it, an indented line stops short, a line inside a banner is narrower
 * still. An equal share then overflows the narrow box, so the paragraph loses the spread altogether and the
 * boxes past its greedy break stay bare paper. Each box is charged in proportion to its own room — its width
 * over the type size it is set at — so the shares end equally full of the boxes they were given, and a box the
 * shares left with nothing takes one character from the box that has the most of them.
 *
 * @param lines - the paragraph's line boxes, in reading order.
 * @param start - the first box this paragraph may take.
 * @param paragraph - the paragraph's words, verbatim.
 * @param count - how many boxes to fill.
 * @param factor - the shrink this attempt sets the type at.
 * @param advance - character widths in em, by script.
 * @returns one line per box, or undefined when a share does not fit its box.
 */
function spreadLine(
  lines: readonly SlotLine[],
  start: number,
  paragraph: string,
  count: number,
  factor: number,
  advance: AdvanceModel,
): readonly SlotText[] | undefined {
  const characters = [...paragraph]
  const boxes = lines.slice(start, start + count)
  const sizes = boxes.map(line => line.fontSize * factor)
  // A box with no type size has no room to divide by, and a run of them would leave words unplaced.
  if (boxes.length < count || characters.length < count || sizes.some(size => size <= 0)) return undefined
  const room = boxes.map((line, index) => line.width / (sizes[index] ?? 0))
  const totalRoom = room.reduce((sum, value) => sum + value, 0)
  const shares = room.map(value => (characters.length * value) / totalRoom)
  const counts = shares.map(value => Math.floor(value))
  // Every box takes one character of its own. A box the shares left empty would be filled with the paper
  // patch of a line that carries no words, and the words it should have shown would be covered instead.
  for (let index = 0; index < count; index += 1) if ((counts[index] ?? 0) === 0) counts[index] = 1
  let left = characters.length - counts.reduce((sum, value) => sum + value, 0)
  // Giving an empty box its character can take the total past the paragraph when the room is lopsided: the box
  // holding the most characters gives one back, and a share never falls back to empty.
  while (left < 0) {
    const donor = counts.reduce((most, value, index) => (value > (counts[most] ?? 0) ? index : most), 0)
    if ((counts[donor] ?? 0) < 2) return undefined
    counts[donor] = (counts[donor] ?? 0) - 1
    left += 1
  }
  // The characters the shares did not use go to the shares cut by the largest fraction, the earlier box first:
  // boxes with equal room therefore keep the split they always had, a share each and the extras to the leading
  // boxes.
  const byFraction = counts
    .map((count, index) => index)
    .sort((a, b) => ((shares[b] ?? 0) - (counts[b] ?? 0)) - ((shares[a] ?? 0) - (counts[a] ?? 0)) || a - b)
  for (const index of byFraction) {
    if (left === 0) break
    counts[index] = (counts[index] ?? 0) + 1
    left -= 1
  }
  // Proportional shares are a preference, not the only legal layout: nearby one-character transfers can
  // move a closing mark off a line start or fit a narrow box without changing the paragraph's box count.
  const queue = [counts]
  const seen = new Set([counts.join(',')])
  for (let cursor = 0; cursor < queue.length && seen.size <= 256; cursor += 1) {
    const candidate = queue[cursor]
    if (candidate === undefined) continue
    const ends = breaksOf(characters, candidate)
    if (ends !== undefined) {
      const placed: SlotText[] = []
      let fits = true
      for (const [index, line] of boxes.entries()) {
        const text = characters.slice(ends[index], ends[index + 1]).join('')
        const size = sizes[index] ?? 0
        if (text === '' || !hasVisibleCharacters(text) || measure(text, size, advance) > line.width) {
          fits = false
          break
        }
        placed.push({ text, size })
      }
      if (fits) return placed
    }
    for (let donor = 0; donor < count; donor += 1) {
      if ((candidate[donor] ?? 0) <= 1) continue
      for (let receiver = 0; receiver < count; receiver += 1) {
        if (receiver === donor) continue
        const next = [...candidate]
        next[donor] = (next[donor] ?? 0) - 1
        next[receiver] = (next[receiver] ?? 0) + 1
        const key = next.join(',')
        if (seen.has(key)) continue
        seen.add(key)
        queue.push(next)
      }
    }
  }
  return undefined
}

/**
 * Where each box's share ends, choosing boundaries a closing mark may not open.
 *
 * A closing mark cannot begin a line: the character before it moves down with it, and the box after the one
 * that gave a character up moves back in turn. That is why the boundaries are chosen from the last box to the
 * first — each boundary stays above the one after it, and every box keeps a character of its own, so a mark
 * that finds no boundary to stand on blocks the paragraph instead of taking a line to itself.
 * @param characters - the paragraph's characters, verbatim.
 * @param counts - the characters each box is to take, one or more apiece.
 * @returns the end offset of each box's share, plus the paragraph's own length, or undefined when no boundary
 * may open on a word.
 */
function breaksOf(characters: readonly string[], counts: readonly number[]): number[] | undefined {
  const ends: number[] = [0]
  for (const [index, count] of counts.entries()) ends.push((ends[index] ?? 0) + count)
  for (let index = counts.length - 1; index >= 1; index -= 1) {
    // `index` boxes stand before this boundary, so it cannot fall below their one character each.
    let end = Math.min(ends[index] ?? 0, (ends[index + 1] ?? 0) - 1)
    while (end > index && CLOSING_MARKS.has(characters[end] ?? '')) end -= 1
    if (end < index || CLOSING_MARKS.has(characters[end] ?? '')) return undefined
    ends[index] = end
  }
  return ends
}

/**
 * How many boxes each paragraph takes: the boxes it needs, plus the boxes of the paragraph's block that its
 * translation does not need, shared out in document order.
 *
 * A line holds at least one character, so a paragraph never takes more boxes than it has characters, and a
 * paragraph that already fills its boxes takes none of the spare ones.
 * @param total - how many boxes the paragraph's block has.
 * @param paragraphs - the paragraphs to pour, in order.
 * @param broken - each paragraph's lines when it fills its boxes greedily.
 * @returns one box count per paragraph.
 */
function spreadCounts(
  total: number,
  paragraphs: readonly string[],
  broken: readonly (readonly SlotText[])[],
): readonly number[] {
  let spare = total - broken.reduce((sum, lines) => sum + lines.length, 0)
  const counts: number[] = []
  for (const [index, paragraph] of paragraphs.entries()) {
    const needed = broken[index]?.length ?? 0
    const room = Math.max(0, Math.min(spare, [...paragraph].length - needed))
    counts.push(needed + room)
    spare -= room
  }
  return counts
}
