/**
 * Stylesheet of the source pin, owned by the pin rather than the shared interaction sheet so the two
 * frames that show it keep their own layout rules. Every color comes from a `--dsw-*` token; the pin's
 * buttons and its tertiary hints reuse the interaction sheet's controls instead of restating them.
 * @module src/client/selection/source-pin-styles
 */

const STYLE_ID = 'dsh-better-quotes-source-pin-styles'

const CSS = `
.bq-sourcepin {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.bq-sourcepin-compact {
  box-sizing: border-box;
  flex-direction: row;
  align-items: center;
  width: min(64ch, 48vw);
  max-width: 100%;
  margin-left: 4px;
  white-space: nowrap;
  container-type: inline-size;
  container-name: bq-pin;
}

/* The right rail owns its columns and can be wider than the design's sketch; while one of this
   plugin's tabs occupies it, the citation shares the header with the rail, so the row yields to the
   actual center column instead of running under the rail. */
body:has(.bq-lineage, .bq-drawer) .bq-sourcepin-compact {
  width: min(64ch, 24vw);
}

.bq-sourcepin-compact .bq-sourcepin-head {
  flex-wrap: nowrap;
  overflow: hidden;
}

.bq-sourcepin-excerpt {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bq-sourcepin-compact .bq-sourcepin-link {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 28ch;
}

.bq-sourcepin-compact .bq-sourcepin-source-hint {
  flex: none;
}

/* The source label yields first, then the document name shortens, then it folds away; 定位片段 stays
   on the row at every width. The pin's own width is the query container, so these tiers follow the
   space the header actually gives the citation. */
@container bq-pin (max-width: 520px) {
  .bq-sourcepin-compact .bq-sourcepin-source-hint {
    display: none;
  }

  .bq-sourcepin-compact .bq-sourcepin-link {
    max-width: 160px;
  }
}

@container bq-pin (max-width: 400px) {
  .bq-sourcepin-compact .bq-sourcepin-link {
    max-width: 96px;
  }
}

@container bq-pin (max-width: 300px) {
  .bq-sourcepin-compact .bq-sourcepin-link {
    display: none;
  }
}

.bq-sourcepin-compact .bq-reading-button {
  flex: none;
  white-space: nowrap;
}

.bq-sourcepin-banner {
  padding: 6px 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l4);
}

.bq-sourcepin-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.bq-sourcepin-link {
  overflow: hidden;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-state-business-primary);
  font: inherit;
  text-decoration: underline;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.bq-sourcepin-quote {
  display: block;
  max-height: 4em;
  overflow: auto;
  color: var(--dsw-alias-label-primary);
  font-family: var(--bq-quote-font);
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
`

/**
 * Install the source-pin stylesheet unless another instance already owns it.
 * @returns a disposer that removes only the stylesheet this call created.
 */
export function installSourcePinStyles(): () => void {
  if (typeof document === 'undefined') return () => undefined
  if (document.getElementById(STYLE_ID) !== null) return () => undefined
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.append(style)
  return () => { style.remove() }
}
