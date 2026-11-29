/** Translation plans, batch prompts, and the model options the header offers. */
import { describe, expect, it } from 'vitest'
import type { PdfContentPage } from '../src/client/pdf/pdf-content.ts'
import { translationTextHash } from '../src/lineage/translation.ts'
import { pageBlocksResult, pageSegments, type PageSegment } from '../src/client/pdf/page-blocks.ts'
import { readPageItems } from '../src/client/pdf/pdf-page-items.ts'
import { planPdfDocumentUnits } from '../src/client/reading/translation.ts'
import { PDF_PAGE_SCALE } from '../src/client/pdf/pdf-runtime.ts'
import {
  TRANSLATION_UNIT_MAX,
  planPdfUnits,
  translationModelGroups,
  translationModelOptions,
} from '../src/client/reading/translation.ts'

const PAGES: readonly PdfContentPage[] = [
  { kind: 'text', pageNumber: 1, text: 'Alpha beta\n\nGamma' },
  { kind: 'image', pageNumber: 2, image: 'data:image/png;base64,' },
  { kind: 'text', pageNumber: 3, text: 'Delta\n\n\nEpsilon' },
]

/** The projection those pages produce: page texts joined by one newline, images contributing nothing. */
const PROJECTION = 'Alpha beta\n\nGamma\n\nDelta\n\n\nEpsilon'

describe('translation units', () => {
  it('plans one unit per paragraph inside each PDF page, offset by the joined projection', () => {
    const units = planPdfUnits(PAGES)

    expect(units.map(unit => unit.id)).toEqual([
      'page-1-block-1', 'page-1-block-2', 'page-3-block-1', 'page-3-block-2',
    ])
    expect(units[0]).toEqual({
      id: 'page-1-block-1',
      sourceHash: translationTextHash('Alpha beta'),
      kind: 'block',
      page: 1,
      sourceOffset: 0,
      sourceLength: 'Alpha beta'.length,
      sourceText: 'Alpha beta',
    })
    expect(units[1]).toMatchObject({ page: 1, sourceOffset: 'Alpha beta\n\n'.length, sourceText: 'Gamma' })
    // The image page contributes no unit but keeps its join newline, so page 3 keeps its place.
    expect(units[2]).toMatchObject({ page: 3, sourceOffset: 'Alpha beta\n\nGamma\n\n'.length, sourceText: 'Delta' })
    expect(units[3]?.sourceOffset).toBe('Alpha beta\n\nGamma\n\nDelta\n\n\n'.length)
    // Every offset points at its text in the projection the reading view commits.
    for (const unit of units) {
      expect(PROJECTION.slice(unit.sourceOffset, unit.sourceOffset + unit.sourceLength)).toBe(unit.sourceText)
    }
  })

  it('plan: a PDF plans one unit per layout segment, each with its own source range', () => {
    // Page 1 has two layout segments, page 3 none (its layout refused), the image page never has any.
    const segments = new Map<number, readonly PageSegment[]>([
      [1, [
        {
          start: 0,
          end: 10,
          lines: [{ rect: { x: 0, y: 0, width: 60, height: 10 }, fontSize: 8, fontFamily: '', start: 0, end: 10 }],
          rect: { x: 0, y: 0, width: 60, height: 10 },
        },
        {
          start: 12,
          end: 17,
          lines: [{ rect: { x: 0, y: 20, width: 40, height: 10 }, fontSize: 8, fontFamily: '', start: 12, end: 17 }],
          rect: { x: 0, y: 20, width: 40, height: 10 },
        },
      ]],
      [3, []],
    ])
    const units = planPdfUnits(PAGES, pageNumber => segments.get(pageNumber))
    // The segments decide the units: page 3's blank-line blocks are not planned while its layout refuses.
    expect(units.map(unit => unit.id)).toEqual(['page-1-block-1', 'page-1-block-2'])
    expect(units[0]).toMatchObject({ page: 1, sourceOffset: 0, sourceText: 'Alpha beta' })
    expect(units[1]).toMatchObject({ page: 1, sourceOffset: 12, sourceText: 'Gamma' })
    // A page with no segment provider entry keeps the text-only blank-line plan.
    expect(planPdfUnits(PAGES, pageNumber => pageNumber === 1 ? segments.get(1) : undefined).map(unit => unit.id))
      .toEqual(['page-1-block-1', 'page-1-block-2', 'page-3-block-1', 'page-3-block-2'])
  })

  it('plan: many small clean segments', async () => {
    // A page of twenty short blocks — a formula sheet, a glossary's entries — each starting its own segment
    // by a jump in type size. They own their characters in reading order, so the page is planned as it reads:
    // many pieces is a layout, not a failure, and only segments that would claim each other's characters
    // send a page back to whole-page blocks.
    const lines: string[] = []
    for (let index = 0; index < 20; index += 1) lines.push(`line ${String(index)}`)
    const items = lines.map((line, index) => ({
      str: line,
      transform: [1, 0, 0, 1, 10, 700 - index * 25],
      width: 40,
      height: index % 2 === 0 ? 20 : 10,
      hasEOL: true,
    }))
    const text = lines.join('\n')
    const document = {
      numPages: 1,
      async pageTextLayer() {
        return { textContent: { items, styles: {}, lang: null }, viewport: { width: 816, height: 1056, scale: PDF_PAGE_SCALE, rotation: 0 } }
      },
      async renderPage() { throw new Error('no raster') },
      async destroy() { return undefined },
    }
    const units = await planPdfDocumentUnits([{ kind: 'text', pageNumber: 1, text }], document as never)
    expect(units.map(unit => unit.id)).toEqual(lines.map((line, index) => `page-1-block-${String(index + 1)}`))
    expect(units.map(unit => unit.sourceText)).toEqual(lines)
    // Every unit points at its own line in the projection the reader commits.
    for (const unit of units) {
      expect(text.slice(unit.sourceOffset, unit.sourceOffset + unit.sourceLength)).toBe(unit.sourceText)
    }
  })

  it('plan: a page that does not segment cleanly keeps its whole-page blocks', async () => {
    // The page's content order does not follow its lines (a run of one line sits between two runs of the
    // other), so its segments cannot own their characters and the page keeps the whole-page plan. The two
    // runs of one line stay inside the column gate's gutter: the page is prose, not a table row.
    const text = 'HF\naabbcc\n9'
    const items = [
      { str: 'HF', transform: [1, 0, 0, 1, 10, 795], width: 20, height: 10, hasEOL: true },
      { str: 'aa', transform: [1, 0, 0, 1, 10, 500], width: 20, height: 10, hasEOL: false },
      { str: 'bb', transform: [1, 0, 0, 1, 10, 400], width: 20, height: 10, hasEOL: false },
      { str: 'cc', transform: [1, 0, 0, 1, 32, 500], width: 20, height: 10, hasEOL: true },
      { str: '9', transform: [1, 0, 0, 1, 10, 40], width: 10, height: 10, hasEOL: true },
    ]
    const document = {
      numPages: 1,
      async pageTextLayer() {
        return { textContent: { items, styles: {}, lang: null }, viewport: { width: 816, height: 1056, scale: PDF_PAGE_SCALE, rotation: 0 } }
      },
      async renderPage() { throw new Error('no raster') },
      async destroy() { return undefined },
    }
    const units = await planPdfDocumentUnits([{ kind: 'text', pageNumber: 1, text }], document as never)
    expect(units.map(unit => unit.id)).toEqual(['page-1-block-1'])
    // The page's printed head and folio are not in its unit: the fallback subtracts the margin ranges.
    expect(units[0]?.sourceText.trim()).toBe('aabbcc')
    expect(units[0]?.sourceText).not.toContain('HF')
    expect(units[0]?.sourceText).not.toContain('9')
  })

  it("plan: a page's fallback blocks subtract its margins", async () => {
    // The page's content order does not follow its lines: the run of the second visual line sits between
    // the two runs of the first, so the first line's segment would claim the second line's characters and
    // the page falls back to whole-page blocks. Its running head and folio stay out of the unit all the same.
    const text = 'RUN HEAD\nalpha beta gamma \n286'
    const items = [
      { str: 'RUN HEAD', transform: [1, 0, 0, 1, 10, 795], width: 40, height: 10, hasEOL: true },
      { str: 'alpha ', transform: [1, 0, 0, 1, 10, 500], width: 30, height: 10, hasEOL: false },
      { str: 'beta ', transform: [1, 0, 0, 1, 10, 400], width: 20, height: 10, hasEOL: false },
      { str: 'gamma ', transform: [1, 0, 0, 1, 42, 500], width: 30, height: 10, hasEOL: true },
      { str: '286', transform: [1, 0, 0, 1, 10, 40], width: 10, height: 10, hasEOL: true },
    ]
    const document = {
      numPages: 1,
      async pageTextLayer() {
        return { textContent: { items, styles: {}, lang: null }, viewport: { width: 816, height: 1056, scale: PDF_PAGE_SCALE, rotation: 0 } }
      },
      async renderPage() { throw new Error('no raster') },
      async destroy() { return undefined },
    }
    const units = await planPdfDocumentUnits([{ kind: 'text', pageNumber: 1, text }], document as never)
    expect(units.length).toBe(1)
    // The unit is the page's body text in its content order, with the margin ranges cut out of both ends.
    expect(units[0]?.sourceText.trim()).toBe('alpha beta gamma')
    expect(units[0]?.sourceText).not.toContain('RUN HEAD')
    expect(units[0]?.sourceText).not.toContain('286')
  })

  it('plan: an overlapping page falls back to one body unit', async () => {
    // The page's content order does not follow its lines — the first line is set as two runs, the second
    // sits between them — so the segments would claim each other's characters and the page falls back to
    // one unit over its body. The blank line between its lines is the page's layout, not a paragraph break
    // the plan may cut at: one unit, its margins cut out.
    const text = 'RUN HEAD\nalpha beta \n\ngamma \n286'
    const items = [
      { str: 'RUN HEAD', transform: [1, 0, 0, 1, 10, 795], width: 40, height: 10, hasEOL: true },
      { str: 'alpha ', transform: [1, 0, 0, 1, 10, 500], width: 30, height: 10, hasEOL: false },
      { str: 'beta ', transform: [1, 0, 0, 1, 10, 400], width: 20, height: 10, hasEOL: true },
      { str: '', transform: [1, 0, 0, 1, 10, 360], width: 0, height: 10, hasEOL: true },
      { str: 'gamma ', transform: [1, 0, 0, 1, 42, 500], width: 30, height: 10, hasEOL: true },
      { str: '286', transform: [1, 0, 0, 1, 10, 40], width: 10, height: 10, hasEOL: true },
    ]
    const document = {
      numPages: 1,
      async pageTextLayer() {
        return { textContent: { items, styles: {}, lang: null }, viewport: { width: 816, height: 1056, scale: PDF_PAGE_SCALE, rotation: 0 } }
      },
      async renderPage() { throw new Error('no raster') },
      async destroy() { return undefined },
    }
    const units = await planPdfDocumentUnits([{ kind: 'text', pageNumber: 1, text }], document as never)
    // One unit over the whole body, blank line and all, with the running head and the folio cut out.
    expect(units).toHaveLength(1)
    expect(units[0]?.sourceText.trim()).toBe('alpha beta \n\ngamma')
    expect(units[0]?.sourceText).not.toContain('RUN HEAD')
    expect(units[0]?.sourceText).not.toContain('286')
  })

  it('plan: layout segments subtract interleaved margins', async () => {
    const text = 'Body one\nHEAD\nBody two'
    const page = { kind: 'text' as const, pageNumber: 1, text }
    const segment: PageSegment = {
      start: 0,
      end: text.length,
      lines: [],
      rect: { x: 0, y: 0, width: 60, height: 20 },
    }
    const planned = planPdfUnits([page], () => [segment], () => [{ start: 9, end: 13 }])
    expect(planned.map(unit => unit.sourceText.trim())).toEqual(['Body one', 'Body two'])
    const items = [
      { str: 'Body one', transform: [1, 0, 0, 1, 10, 806], width: 60, height: 10, hasEOL: true },
      { str: 'HEAD', transform: [1, 0, 0, 1, 10, 1046], width: 30, height: 8, hasEOL: true },
      { str: 'Body two', transform: [1, 0, 0, 1, 10, 826], width: 60, height: 10, hasEOL: true },
    ]
    const document = {
      numPages: 1,
      async pageTextLayer() {
        return { textContent: { items, styles: {}, lang: null }, viewport: { width: 816, height: 1056 * PDF_PAGE_SCALE, scale: PDF_PAGE_SCALE, rotation: 0 } }
      },
      async renderPage() { throw new Error('no raster') },
      async destroy() {},
    }
    const units = await planPdfDocumentUnits([{ kind: 'text', pageNumber: 1, text }], document as never)
    expect(units.map(unit => unit.sourceText.trim())).toEqual(['Body one', 'Body two'])
    expect(units.map(unit => unit.sourceText).join('')).not.toContain('HEAD')
    const read = await readPageItems(document as never, page)
    if (read === undefined) throw new Error('fixture geometry missing')
    const blocks = pageBlocksResult({
      ...read,
      units: units.map(unit => ({ id: unit.id, start: unit.sourceOffset, end: unit.sourceOffset + unit.sourceLength })),
    })
    expect(blocks.blocks.size).toBe(2)
  })

  it('plan: large-type word space stays prose', async () => {
    const text = 'Helloworld'
    const document = {
      numPages: 1,
      async pageTextLayer() {
        return {
          textContent: {
            items: [
              { str: 'Hello', dir: 'ltr', transform: [1, 0, 0, 20, 10, 200], width: 80, height: 20, fontName: 'fake', hasEOL: false },
              { str: 'world', dir: 'ltr', transform: [1, 0, 0, 20, 95, 200], width: 80, height: 20, fontName: 'fake', hasEOL: true },
            ],
            styles: { fake: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
            lang: null,
          },
          viewport: { width: 816, height: 1056 * PDF_PAGE_SCALE, scale: PDF_PAGE_SCALE, rotation: 0 },
        }
      },
      async renderPage() { throw new Error('not rasterized in planner probe') },
      async destroy() {},
    }
    const units = await planPdfDocumentUnits([{ kind: 'text', pageNumber: 1, text }], document as never)
    expect(units.map(unit => unit.sourceText)).toEqual([text])
  })

  it('plan: large-type word space after a middle run stays prose', async () => {
    const text = 'Alpha in text'
    const runs = [
      { str: 'Alpha', transform: [1, 0, 0, 10, 10, 200], width: 20, height: 10, fontName: 'body', hasEOL: false },
      { str: ' in ', transform: [1, 0, 0, 20, 35, 200], width: 20, height: 20, fontName: 'body', hasEOL: false },
      { str: 'text', transform: [1, 0, 0, 10, 60, 200], width: 20, height: 10, fontName: 'body', hasEOL: true },
    ]
    const read = {
      text,
      pageHeight: 1056,
      items: runs.map(run => ({
        str: run.str,
        transform: [0, 0, 0, 0, run.transform[4] ?? 0, run.transform[5] ?? 0],
        width: run.width,
        height: run.height,
        em: run.transform[3] ?? 10,
        ascent: 0.8,
        descent: -0.2,
        fontFamily: 'Body',
        hasEOL: run.hasEOL,
      })),
    }
    expect(pageSegments(read).layout).toBe('prose')
    expect(pageBlocksResult({ ...read, units: [{ id: 'page-1-block-1', start: 0, end: text.length }] }).blocks.size).toBe(1)
    const document = {
      numPages: 1,
      async pageTextLayer() {
        return {
          textContent: {
            items: runs,
            styles: { body: { fontFamily: 'Body', ascent: 0.8, descent: -0.2, vertical: false } },
            lang: null,
          },
          viewport: { width: 816, height: 1056, scale: PDF_PAGE_SCALE, rotation: 0 },
        }
      },
      async renderPage() { throw new Error('planner does not rasterize') },
      async destroy() {},
    }
    const units = await planPdfDocumentUnits([{ kind: 'text', pageNumber: 1, text }], document as never)
    expect(units.map(unit => unit.sourceText)).toEqual([text])
  })

  it('plan: a page that is not prose plans no units', async () => {
    // Monospace characters dominate: the page is a listing, keeps its pixels, and plans nothing.
    const text = 'code line one\ncode line two'
    const items = [
      { str: 'code line one', fontName: 'mono', transform: [1, 0, 0, 1, 10, 200], width: 120, height: 10, hasEOL: true },
      { str: 'code line two', fontName: 'mono', transform: [1, 0, 0, 1, 10, 185], width: 120, height: 10, hasEOL: true },
    ]
    const document = {
      numPages: 1,
      async pageTextLayer() {
        return {
          textContent: { items, styles: { mono: { fontFamily: 'monospace', ascent: 0.7, descent: -0.2, vertical: false } }, lang: null },
          viewport: { width: 816, height: 1056, scale: PDF_PAGE_SCALE, rotation: 0 },
        }
      },
      async renderPage() { throw new Error('no raster') },
      async destroy() { return undefined },
    }
    const units = await planPdfDocumentUnits([{ kind: 'text', pageNumber: 1, text }], document as never)
    expect(units).toEqual([])
  })

  it('caps one PDF block at the unit limit and skips pages without text', () => {
    const long = 'x'.repeat(TRANSLATION_UNIT_MAX + 10)
    const units = planPdfUnits([
      { kind: 'text', pageNumber: 1, text: long },
      { kind: 'text', pageNumber: 2, text: '   \n' },
    ])

    expect(units).toHaveLength(1)
    expect(units[0]).toMatchObject({
      page: 1,
      sourceLength: TRANSLATION_UNIT_MAX,
      sourceText: long.slice(0, TRANSLATION_UNIT_MAX),
    })
  })

  it('flattens the catalog into header options keyed by the route a switch sends', () => {
    const options = translationModelOptions([
      { id: 'zai', name: 'Z.ai', models: [{ id: 'glm-5.3', name: 'GLM-5.3' }, { id: 'glm-4.6', name: 'GLM-4.6' }] },
      { id: 'fixture', name: 'Fixture', models: [{ id: 'model', name: 'Model' }] },
    ])

    // A flat select has no optgroups, so each option names the provider it belongs to.
    expect(options).toEqual([
      { key: JSON.stringify(['zai', 'glm-5.3']), label: 'GLM-5.3' },
      { key: JSON.stringify(['zai', 'glm-4.6']), label: 'GLM-4.6' },
      { key: JSON.stringify(['fixture', 'model']), label: 'Model' },
    ])
  })

  it('maps provider groups without changing their order or names', () => {
    const groups = translationModelGroups({
      groups: [{ id: 'p', name: 'Provider', models: [{ id: 'm', name: 'Model' }] }],
    })

    expect(groups).toEqual([{ id: 'p', name: 'Provider', models: [{ id: 'm', name: 'Model' }] }])
  })
})
