/**
 * Document entry: the file tree's "open in reading view" action.
 *
 * One additive button in the files tab's action row. It seeds the reading view's path input with the
 * directory the tree shows and selects the reading panel; it does not claim the row's own open, so the
 * built-in document preview keeps opening files exactly as before.
 * @module src/client/reading/DocumentEntry
 */
import type { ReactNode } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { INTERACTION_NS } from '../locales.interaction.ts'

/** Business face the file-tree action is registered with. */
export interface DocumentEntryInjected {
  /**
   * Open the reading view seeded with one path.
   * @param path - directory or file the entry was invoked on.
   */
  openReadingEntry(path: string): void
}

/** Props of the file tree's reading-view action. */
export type DocumentEntryProps =
  & PropsRuntime<'sidebar.right.tab.files.actions'>
  & DocumentEntryInjected
  & PropsLocale<typeof INTERACTION_NS>

/**
 * Render the file tree's reading-view action.
 * @param props - the directory the tree shows, the entry's gesture, and copy.
 * @returns one flat button beside the tree's own controls.
 */
export function DocumentEntry({ absolutePath, openReadingEntry, t }: DocumentEntryProps): ReactNode {
  return (
    <button
      type="button"
      className="bq-reading-button"
      onClick={() => { openReadingEntry(absolutePath) }}
    >
      {t('reading.openEntry')}
    </button>
  )
}
