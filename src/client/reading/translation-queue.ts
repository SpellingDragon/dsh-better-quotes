/**
 * Batch packing for the translation auto-fill queue.
 *
 * The queue is a pure read of the projection index: which units are still missing, which are already in
 * flight, how many attempts each has spent, and where the reader is looking. Packing decides what to send
 * next and nothing else — sending, retrying, and pausing belong to the reading view that owns the engine
 * session.
 *
 * A batch never bridges a unit the index has settled or a request already covers, so a retried batch
 * re-asks exactly the paragraphs that failed. A batch may also cross a page: the page a reader is on only
 * orders the work, it does not cut it.
 * @module src/client/reading/translation-queue
 */

/** One unit as the queue reads it from the projection index. */
export interface TranslationQueueUnit {
  /** Stable unit identity inside one document. */
  readonly id: string
  /** Lifecycle of the unit: a ready unit is never asked for again. */
  readonly status: 'missing' | 'ready' | 'failed'
  /** 1-based PDF page the unit belongs to; absent for a text document's block. */
  readonly page?: number | undefined
  /** Length of the source text in the document projection, which the character budget counts. */
  readonly sourceLength: number
}

/** Everything one packing round reads. */
export interface TranslationPackingInput {
  /** Units in document order. */
  readonly units: readonly TranslationQueueUnit[]
  /** 1-based page the reader is on; absent for a text document, which has no pages. */
  readonly visiblePage?: number | undefined
  /** Units a request already covers: they neither pack again nor bridge two runs. */
  readonly inFlight: readonly string[]
  /** Attempts each unit has already spent, by unit id. */
  readonly attempts: ReadonlyMap<string, number>
  /** Batches the caller can send right now. */
  readonly freeSlots: number
  /** Most units one batch may carry. */
  readonly maxUnitsPerBatch: number
  /** Most source characters one batch may carry; one larger unit still fills a batch of its own. */
  readonly maxCharsPerBatch: number
  /** Attempts a unit may spend before the queue leaves it to the reader. */
  readonly maxAttempts: number
  /** Whether auto-fill is paused; a paused queue sends nothing. */
  readonly paused: boolean
}

/** One batch to send: its units in document order. */
export interface TranslationBatchPlan {
  readonly unitIds: readonly string[]
}

/**
 * Pack the next batches of missing units.
 * @param input - the plan, the queue state, and the limits one round obeys.
 * @returns at most `freeSlots` batches, visible-page work first, each inside the unit and character
 * budgets; paused or slotless rounds return none.
 */
export function packTranslationBatches(input: TranslationPackingInput): readonly TranslationBatchPlan[] {
  const {
    units, visiblePage, inFlight, attempts, freeSlots,
    maxUnitsPerBatch, maxCharsPerBatch, maxAttempts, paused,
  } = input
  if (paused || freeSlots <= 0) return []
  const claimed = new Set(inFlight)
  const candidate = (unit: TranslationQueueUnit): boolean =>
    unit.status !== 'ready' && !claimed.has(unit.id) && (attempts.get(unit.id) ?? 0) < maxAttempts

  const segments = prioritySegments(units, candidate, visiblePage)
  const plans: TranslationBatchPlan[] = []
  for (const segment of segments) {
    for (const unitIds of cutBatches(segment, maxUnitsPerBatch, maxCharsPerBatch)) plans.push({ unitIds })
    if (plans.length >= freeSlots) break
  }
  return plans.slice(0, freeSlots)
}

/**
 * Split the candidates into the segments one packing round visits in order.
 *
 * A segment is a run of adjacent candidate units: a settled unit, a unit in flight, or a unit that spent
 * every attempt ends the run, so no batch bridges work the index already answered for. The run holding
 * the reader's page is visited first, then the runs below it in document order, then the runs above it.
 * That run is rotated at the reader's page, because otherwise a document with nothing translated yet is
 * one run and the reader would wait behind every page before it.
 * @param units - units in document order.
 * @param candidate - whether one unit may be packed now.
 * @param visiblePage - page the reader is on, or undefined for a text document.
 * @returns segments in the order they should be packed.
 */
function prioritySegments(
  units: readonly TranslationQueueUnit[],
  candidate: (unit: TranslationQueueUnit) => boolean,
  visiblePage: number | undefined,
): readonly (readonly TranslationQueueUnit[])[] {
  const runs: TranslationQueueUnit[][] = []
  let run: TranslationQueueUnit[] = []
  for (const unit of units) {
    if (candidate(unit)) {
      run.push(unit)
      continue
    }
    if (run.length > 0) runs.push(run)
    run = []
  }
  if (run.length > 0) runs.push(run)

  const segments: { members: readonly TranslationQueueUnit[]; rank: number }[] = []
  for (const members of runs) {
    const rank = Math.min(...members.map(unit => rankOf(unit, visiblePage)))
    // Rotation only pays off when the visible page sits inside the run; a run that starts on it already
    // packs from the reader's position.
    const pivot = visiblePage === undefined ? -1 : members.findIndex(unit => unit.page === visiblePage)
    if (pivot <= 0) {
      segments.push({ members, rank })
      continue
    }
    // Both halves keep the run's rank, so the reader's page and the pages after it stay together while
    // the pages before it remain last; each half packs separately so no batch wraps around.
    segments.push({ members: members.slice(pivot), rank })
    segments.push({ members: members.slice(0, pivot), rank })
  }
  return segments
    .map((segment, order) => ({ ...segment, order }))
    .sort((left, right) => left.rank - right.rank || left.order - right.order)
    .map(segment => segment.members)
}

/** Where one unit's segment ranks against the reader's page: 0 on it, 1 after it, 2 before it. */
function rankOf(unit: TranslationQueueUnit, visiblePage: number | undefined): number {
  if (visiblePage === undefined || unit.page === undefined || unit.page === visiblePage) return 0
  return unit.page > visiblePage ? 1 : 2
}

/**
 * Cut one segment into batches inside the unit and character budgets.
 * @param segment - adjacent units in document order.
 * @param maxUnitsPerBatch - most units one batch may carry.
 * @param maxCharsPerBatch - most source characters one batch may carry.
 * @returns the batches, in document order.
 */
function cutBatches(
  segment: readonly TranslationQueueUnit[],
  maxUnitsPerBatch: number,
  maxCharsPerBatch: number,
): readonly (readonly string[])[] {
  const batches: string[][] = []
  let batch: string[] = []
  let chars = 0
  for (const unit of segment) {
    // A single unit larger than the budget still packs: it fills a batch alone rather than waiting for
    // a slot the budget could never offer it.
    if (batch.length > 0 && (batch.length >= maxUnitsPerBatch || chars + unit.sourceLength > maxCharsPerBatch)) {
      batches.push(batch)
      batch = []
      chars = 0
    }
    batch.push(unit.id)
    chars += unit.sourceLength
  }
  if (batch.length > 0) batches.push(batch)
  return batches
}
