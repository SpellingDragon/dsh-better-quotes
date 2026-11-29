/**
 * Translation units and copy shared by the reading view and its apply world.
 *
 * A unit is the text one model call translates. The engine protocol plans every unit up front — one per
 * blank-line block of a text document or inside each PDF text page — and sends a batch of
 * `<translation_unit>` tags over their source texts to one engine session per translation. The v1 helpers
 * below it (selection and opening units, the unit chooser, and their prompts) remain for the legacy
 * single-session path. Nothing here reads a session or calls a model.
 * @module src/client/reading/translation
 */
import {
  formatTranslationBatch,
  translationTextHash,
  type TranslationUnitPlanEntry,
} from '../../lineage/translation.ts'
import type { PdfContentPage } from '../pdf/pdf-content.ts'
import { pageMarginRanges, pageSegments, type PageSegment } from '../pdf/page-blocks.ts'
import { readPageItems } from '../pdf/pdf-page-items.ts'
import type { PdfDocument } from '../pdf/pdf-runtime.ts'

/** Target language a translation node is written in. */
export type TranslationLanguage = 'zh' | 'en'

/** One selectable model as the translation dialog presents it. */
export interface TranslationModel {
  readonly id: string
  readonly name: string
}

/** One provider's models, in catalog order. */
export interface TranslationModelGroup {
  readonly id: string
  readonly name: string
  readonly models: readonly TranslationModel[]
}

/** One planned unit with the text it covers: the plan entry feeds the manifest, the text the prompt. */
export type TranslationPlannedUnit = TranslationUnitPlanEntry & { readonly sourceText: string }

/** What the reader asked to translate, before the apply world creates or reuses an engine session. */
export interface TranslationOpenRequest {
  readonly documentPath: string
  readonly rootDocumentId: string
  readonly contentHash: string
  /** Identity the document, its content hash, and the language hash to, as the projection keys it by. */
  readonly translationId: string
  readonly language: TranslationLanguage
  readonly languageLabel: string
  readonly provider: string
  readonly model: string
  readonly modelName: string
  /** Full unit plan; the engine manifest carries it whole so the Host can seed every unit as missing. */
  readonly units: readonly TranslationPlannedUnit[]
  /** Unit the first prompt translates: the page the reader is on, else the first unit of the plan. */
  readonly firstUnitId: string
}

/** One later batch sent to an existing translation engine session. */
export interface TranslationBatchSendRequest {
  readonly sessionId: string
  readonly translationId: string
  readonly units: readonly TranslationPlannedUnit[]
  readonly languageLabel: string
}

/** Longest text one unit sends; a longer block is translated up to this prefix. */
export const TRANSLATION_UNIT_MAX = 8000

/** Text a page contributes to the joined projection; image and unrendered pages contribute none. */
function pageTextOf(page: PdfContentPage | undefined): string {
  return page?.kind === 'text' ? page.text : ''
}

/** One block of a projection: from its first non-blank character to the blank line that ends it. */
const textBlockPattern = /\S[\s\S]*?(?=\n\s*\n|$)/g

/**
 * How one page's units are planned: its layout segments, or one unit over the page's whole body.
 *
 * A page whose runs cannot be cut into segments is still readable — its content order just does not follow
 * its lines — so its body is translated as one unit and a blank line inside it stays layout, not a
 * paragraph break the plan cuts at.
 */
export type PdfPagePlan = readonly PageSegment[] | 'whole-body'

/**
 * Plan the units of a PDF: one per layout segment inside each text page, in document order.
 *
 * A segment is a piece of the page that reads as one block — a paragraph, a heading, a box's text — and
 * carries the line boxes its translation is put back into. A page planned as `'whole-body'` is one unit
 * over its body; without any plan (a document that cannot describe its runs) the page falls back to its
 * blank-line blocks, which is the text-only plan. Offsets address the pages' joined projection, so an image
 * or unrendered page contributes no unit while keeping every later page's offset where the join puts it. A
 * unit keeps its page number, so the page layer and the reader know which page a unit belongs to without
 * deriving pages from offsets again.
 * @param pages - extracted pages in document order.
 * @param planOf - one page's plan, or undefined when the page has no geometry to plan over.
 * @param excludesOf - one page's margin character ranges, subtracted from its units so a running head or
 * printed folio never becomes part of one; absent, a page's units keep their whole text.
 * @returns the full plan; a PDF without any non-blank text yields none.
 */
export function planPdfUnits(
  pages: readonly PdfContentPage[],
  planOf?: (pageNumber: number) => PdfPagePlan | undefined,
  excludesOf?: (pageNumber: number) => readonly { readonly start: number; readonly end: number }[] | undefined,
): readonly TranslationPlannedUnit[] {
  const units: TranslationPlannedUnit[] = []
  let offset = 0
  for (const page of pages) {
    const source = pageTextOf(page)
    const plan = planOf?.(page.pageNumber)
    let blocks = 0
    const pushUnit = (start: number, end: number): void => {
      const text = source.slice(start, end)
      if (text.trim() === '') return
      blocks += 1
      units.push({
        id: `page-${page.pageNumber}-block-${blocks}`,
        sourceHash: translationTextHash(text),
        kind: 'block',
        page: page.pageNumber,
        sourceOffset: offset + start,
        sourceLength: text.length,
        sourceText: text,
      })
    }
    // A unit subtracts the page's margin text: a running head or folio inside it would otherwise be sent
    // for translation and replaced, and the page's printed number must stay the page's own.
    const excludes = excludesOf?.(page.pageNumber) ?? []
    const emit = (start: number, end: number): void => {
      let cursor = start
      for (const exclude of excludes) {
        if (exclude.end <= cursor || exclude.start >= end) continue
        if (exclude.start > cursor) pushUnit(cursor, Math.min(exclude.start, end))
        cursor = Math.max(cursor, exclude.end)
        if (cursor >= end) break
      }
      if (cursor < end) pushUnit(cursor, end)
    }
    if (plan !== undefined && plan !== 'whole-body') {
      for (const segment of plan) emit(segment.start, segment.end)
      offset += source.length + 1
      continue
    }
    if (plan === 'whole-body') {
      // One unit over the page's whole body: its blank lines are layout, not paragraph breaks to cut at.
      emit(0, source.length)
    } else {
      // A fresh copy per page: the global flag carries match position in the pattern itself.
      const block = new RegExp(textBlockPattern.source, textBlockPattern.flags)
      for (let match = block.exec(source); match !== null; match = block.exec(source)) {
        emit(match.index, match.index + Math.min(match[0].length, TRANSLATION_UNIT_MAX))
      }
    }
    offset += source.length + 1
  }
  return units
}

/**
 * Plan the units of a text document: one per blank-line-separated block, in document order.
 * @param text - the document projection.
 * @returns the full plan; a document with no non-blank text yields none.
 */
export function planTextUnits(text: string): readonly TranslationPlannedUnit[] {
  const units: TranslationPlannedUnit[] = []
  // A fresh copy per call: the global flag carries match position in the pattern itself.
  const block = new RegExp(textBlockPattern.source, textBlockPattern.flags)
  for (let match = block.exec(text); match !== null; match = block.exec(text)) {
    const source = match[0]
    units.push({
      id: `block-${units.length + 1}`,
      sourceHash: translationTextHash(source),
      kind: 'block',
      sourceOffset: match.index,
      sourceLength: source.length,
      sourceText: source,
    })
  }
  return units
}

/** One model as the header's flat select offers it, keyed by the route a switch names. */
export interface TranslationModelOption {
  /** `JSON.stringify([provider, model])`, the same spelling the dialog's options carry. */
  readonly key: string
  /** Provider and model name; a flat select has no optgroups to carry the provider. */
  readonly label: string
}

/**
 * Flatten the catalog into the header select's options.
 * @param groups - provider groups in catalog order.
 * @returns one option per model, in catalog order, keyed by its provider and model.
 */
export function translationModelOptions(
  groups: readonly TranslationModelGroup[],
): readonly TranslationModelOption[] {
  return groups.flatMap(group => group.models.map(model => ({
    key: JSON.stringify([group.id, model.id]),
    label: model.name,
  })))
}

/**
 * Read the model groups the translation dialog offers.
 * @param catalog - the host model catalog.
 * @returns provider groups and their selectable models.
 */
export function translationModelGroups(catalog: {
  readonly groups: readonly {
    readonly id: string
    readonly name: string
    readonly models: readonly { readonly id: string; readonly name: string }[]
  }[]
}): readonly TranslationModelGroup[] {
  return catalog.groups.map(group => ({
    id: group.id,
    name: group.name,
    models: group.models.map(model => ({ id: model.id, name: model.name })),
  }))
}

/**
 * Prompt for one batch: the output contract first, one blank line, then the unit tags over their sources.
 * @param translationId - translation the units belong to.
 * @param units - units this message asks to translate, in document order.
 * @param languageLabel - localized target language.
 * @returns the model-facing prompt.
 */
export function batchPromptText(
  translationId: string,
  units: readonly TranslationPlannedUnit[],
  languageLabel: string,
): string {
  const instruction = `请把下面每一段都翻译成${languageLabel}。只返回一个 JSON 对象，不要输出其它文字：{"units":[{"id":"<unit id>","translation":"<translation>"}]}。逐段保留，不要合并、不要遗漏。`
  return `${instruction}\n\n${formatTranslationBatch(translationId, units)}`
}

/**
 * Plan a PDF's units from the document's own layout: one unit per geometric segment of each text page.
 *
 * The segments carry the line boxes a translation is put back into, so every unit is a block the layer can
 * refill in place. A page whose layout cannot be cut into segments is read as it is and falls back to one
 * unit over its body; a page whose layout is not one column of prose plans no units and keeps its original
 * pixels. A page the document cannot describe falls back to its blank-line blocks.
 * @param pages - extracted pages in document order.
 * @param pdfDocument - the open document the runs are read from.
 * @returns the full plan.
 */
export async function planPdfDocumentUnits(
  pages: readonly PdfContentPage[],
  pdfDocument: PdfDocument,
): Promise<readonly TranslationPlannedUnit[]> {
  const byPage = new Map<number, PdfPagePlan | undefined>()
  const excludes = new Map<number, readonly { readonly start: number; readonly end: number }[]>()
  for (const page of pages) {
    if (page.kind !== 'text' || page.text.trim() === '') continue
    const read = await readPageItems(pdfDocument, page)
    if (read === undefined) continue
    const result = pageSegments(read)
    // Prose pages are planned by segment; a page that cannot be cut into segments plans its whole body as
    // one unit, its margin ranges subtracted; a page that is not prose plans nothing and keeps its original
    // pixels; a page whose runs do not reproduce its text keeps the text-only plan.
    let plan: PdfPagePlan | undefined
    switch (result.layout) {
      case 'prose': plan = result.segments; break
      case 'fragmented': plan = 'whole-body'; break
      case 'complex': plan = []; break
      case 'unaligned': plan = undefined; break
    }
    byPage.set(page.pageNumber, plan)
    excludes.set(page.pageNumber, pageMarginRanges(read))
  }
  return planPdfUnits(pages, pageNumber => byPage.get(pageNumber), pageNumber => excludes.get(pageNumber))
}
