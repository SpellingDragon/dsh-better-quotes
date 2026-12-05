/**
 * Report fragment selections made inside one rendered root.
 *
 * The observer owns listener wiring and nothing else: it keeps no state, publishes nothing, and
 * hands each measurement to its caller, so a component can attach it in an effect and drop it in
 * cleanup. The selection itself stays the document's, never a copy.
 * @module src/client/selection/observe-selection
 */
import { measureSelection, selectionInsideRoot, type FragmentRange } from './range-text.ts'

/** The events after which a selection inside the root may have moved. */
const SELECTION_EVENTS = ['selectionchange', 'pointerup', 'keyup'] as const

/**
 * Observe the selections made inside `root`.
 *
 * `selectionchange` reports the mutation itself, and a pointer or key release re-reads the selection
 * once the gesture that produced it has finished. A selection whose ends lie outside `root` is not
 * reported at all; a selection that moved inside the root but no longer forms a fragment is reported
 * as null, so a pending fragment quote can be dropped.
 * @param root - root whose rendered projection is measured.
 * @param onChange - receives the measured fragment, or null when no fragment remains inside `root`.
 * @returns disposer detaching every listener; no measurement is reported after it returns.
 */
export function observeSelection(
  root: Element,
  onChange: (range: FragmentRange | null) => void,
): () => void {
  const report = (): void => {
    const selection = document.getSelection()
    if (!selectionInsideRoot(root, selection)) return
    onChange(measureSelection(root, selection))
  }
  for (const event of SELECTION_EVENTS) document.addEventListener(event, report)
  return () => {
    for (const event of SELECTION_EVENTS) document.removeEventListener(event, report)
  }
}
