/**
 * Report fragment selections made on a translated page or column.
 *
 * A translated fragment is anchored on the unit it lies inside, so the measurement is two: the offsets
 * inside that unit — what the quote records — and the offsets in the body's own projection, which is the
 * space the highlight and the popup already use. A selection outside every unit is a selection of source
 * text the layer kept, and is measured against the body alone: it is quoted as the original layer. A
 * selection crossing a unit boundary names no single anchor, and is reported as null rather than clipped
 * into a fragment the reader never selected.
 *
 * The observer owns listener wiring and nothing else: it keeps no state, publishes nothing, and hands
 * each measurement to its caller.
 * @module src/client/selection/observe-translation-selection
 */
import { measureSelection, selectionInsideRoot, type FragmentRange, type ReadableSelection } from './range-text.ts'

/** The attribute every drawn translation unit carries. */
const UNIT_ATTRIBUTE = 'data-bq-unit'

/** The events after which a selection inside the body may have moved. */
const SELECTION_EVENTS = ['selectionchange', 'pointerup', 'keyup'] as const

/**
 * Why a selection inside the body named no quotable fragment: its two ends did not fall inside one
 * `data-bq-unit`, which is the only anchor a translated quote can carry.
 */
export type TranslationSelectionReject = 'cross-unit'

/** One fragment measured against both the unit it lies in and the body that renders it. */
export interface TranslationFragment {
  /** Unit the fragment lies inside; the anchor's unit identity. */
  readonly unitId: string
  /** Inclusive character offset inside that unit's own text. */
  readonly start: number
  /** Exclusive character offset inside that unit's own text. */
  readonly end: number
  /** Selected text, verbatim from the layer. */
  readonly text: string
  /** Inclusive character offset in the body's rendered projection. */
  readonly globalStart: number
  /** Exclusive character offset in the body's rendered projection. */
  readonly globalEnd: number
}

/** What one selection on a translated body names. */
export type TranslationSelection =
  | { readonly kind: 'unit'; readonly fragment: TranslationFragment }
  | { readonly kind: 'source'; readonly fragment: FragmentRange }

/**
 * Observe the selections made inside one translated body.
 *
 * A selection outside `root` is not reported at all — that is the reader working somewhere else, and the
 * draft it left behind stays. A selection whose ends both lie outside every unit is source text the layer
 * kept, measured against the body. A selection whose two ends fall in different units — or one in a unit
 * and one outside — is named to `onReject`, because a drag across a boundary looks deliberate and the
 * reader needs to be told why it quoted nothing. A caret is not a selection: it is dropped silently.
 * @param root - element whose rendered projection the body occupies.
 * @param onChange - receives the measured selection, or null when no quotable fragment remains.
 * @param onReject - receives the named reason a selection inside `root` was not quotable.
 * @returns disposer detaching every listener; no measurement is reported after it returns.
 */
export function observeTranslationSelection(
  root: HTMLElement,
  onChange: (selection: TranslationSelection | null) => void,
  onReject?: ((reason: TranslationSelectionReject) => void) | undefined,
): () => void {
  const report = (): void => {
    const selection = document.getSelection()
    if (selection === null || !selectionInsideRoot(root, selection)) return
    const range = selection.getRangeAt(0)
    const startUnit = unitOfNode(root, range.startContainer)
    const endUnit = unitOfNode(root, range.endContainer)
    if (startUnit === null && endUnit === null) {
      const fragment = measureSelection(root, selection)
      onChange(fragment === null ? null : { kind: 'source', fragment })
      return
    }
    if (startUnit === null || endUnit === null || startUnit !== endUnit) {
      // A caret names no fragment and crosses nothing, so it is silence: the rejection is about a drag
      // that spanned two units, and a plain click inside the body must not raise it.
      if (!range.collapsed) onReject?.('cross-unit')
      onChange(null)
      return
    }
    const local = measureSelection(startUnit, selection)
    const global = measureSelection(root, selection)
    if (local === null || global === null) {
      onChange(null)
      return
    }
    onChange({
      kind: 'unit',
      fragment: {
        unitId: startUnit.getAttribute(UNIT_ATTRIBUTE) ?? '',
        start: local.start,
        end: local.end,
        text: local.text,
        globalStart: global.start,
        globalEnd: global.end,
      },
    })
  }
  for (const event of SELECTION_EVENTS) document.addEventListener(event, report)
  return () => {
    for (const event of SELECTION_EVENTS) document.removeEventListener(event, report)
  }
}

/**
 * The unit one boundary point lies inside.
 * @param root - body root the unit must belong to.
 * @param node - boundary point's container.
 * @returns the unit element, or null when the point is outside every unit of `root`.
 */
function unitOfNode(root: HTMLElement, node: Node): Element | null {
  const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement
  const unit = element?.closest(`[${UNIT_ATTRIBUTE}]`)
  if (unit === null || unit === undefined) return null
  return root.contains(unit) ? unit : null
}
