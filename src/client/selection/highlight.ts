/**
 * Fragment highlight painting over the CSS Custom Highlight API.
 *
 * The API paints a named range over the text it covers without touching the DOM, which keeps rendered
 * content (and its own selection handling) untouched. Support is a runtime fact — no browser without
 * `CSS.highlights` can paint one — so the caller is told explicitly instead of silently losing the
 * mark. Disposal removes only this plugin's key: the registry is shared with every other painter on
 * the page and clearing it would erase their marks too.
 * @module src/client/selection/highlight
 */
import { FRAGMENT_HIGHLIGHT_NAME } from '../styles.interaction.ts'

/** One {@link Highlight} constructor as the browser exposes it. */
interface HighlightConstructor {
  new (...ranges: readonly Range[]): unknown
}

/** The part of `CSS.highlights` this module uses. */
interface HighlightRegistry {
  set(name: string, highlight: unknown): unknown
  delete(name: string): boolean
}

/** The globals the highlight API lives on. */
interface HighlightGlobals {
  readonly CSS?: { readonly highlights?: HighlightRegistry | undefined } | undefined
  readonly Highlight?: HighlightConstructor | undefined
}

/**
 * Whether this browser can paint a named highlight.
 * @returns whether both the `Highlight` constructor and a highlights registry exist.
 */
export function highlightSupported(): boolean {
  const globals: HighlightGlobals = globalThis
  return typeof globals.Highlight === 'function' && globals.CSS?.highlights !== undefined
}

/** Paints one fragment range under this plugin's own highlight key. */
export interface FragmentHighlight {
  /** Whether this painter can paint at all; false leaves the reader unmarked but the quote intact. */
  readonly supported: boolean
  /**
   * Paint one range, replacing this plugin's previous paint.
   * @param range - range to mark, or null to drop the mark.
   */
  paint(range: Range | null): void
  /** Remove this plugin's highlight key, leaving every other painter's key in place. */
  dispose(): void
}

/**
 * Create the fragment highlight painter for this plugin.
 *
 * Consumers keep the returned object for the lifetime of one selection surface: `paint` is called with
 * the current fragment and `dispose` once when that surface goes away. A browser without the API gets
 * `supported: false`; both methods then do nothing, and the caller reports the degradation.
 * @returns the painter bound to this plugin's highlight key.
 */
export function createFragmentHighlight(): FragmentHighlight {
  const globals: HighlightGlobals = globalThis
  const registry = globals.CSS?.highlights
  const Highlight = globals.Highlight
  const supported = highlightSupported() && registry !== undefined && Highlight !== undefined
  return {
    supported,
    paint: (range) => {
      if (!supported || registry === undefined || Highlight === undefined) return
      if (range === null) registry.delete(FRAGMENT_HIGHLIGHT_NAME)
      else registry.set(FRAGMENT_HIGHLIGHT_NAME, new Highlight(range))
    },
    dispose: () => {
      if (!supported || registry === undefined) return
      registry.delete(FRAGMENT_HIGHLIGHT_NAME)
    },
  }
}
