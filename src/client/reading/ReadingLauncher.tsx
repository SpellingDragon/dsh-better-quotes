/**
 * The reading view's row in the sidebar's global panel list.
 *
 * The sidebar owns that row: it renders the button, resolves the row's name from the registration's
 * `label`, marks the row while this panel is selected, and calls the layout when it is clicked. So this
 * occupant contributes the glyph alone and the registration contributes the identity — the list id is
 * the main panel key, which is what makes the row address this plugin's panel rather than a second one.
 *
 * The entry is root-scoped and bound to no session, which is the point of it: a reader with no session
 * selected can open the reading view and reach its path input, and a document it then reads resolves its
 * identity from the workspace rather than from a conversation the reader had to start first.
 * @module src/client/reading/ReadingLauncher
 */
import type { ReactNode } from 'react'
import { IconListPenOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/** Props of the reading view's panel-list occupant. */
export type ReadingLauncherProps = PropsRuntime<'sidebar.panellist'>

/**
 * Render the reading view's launch glyph at the size the sidebar asks for.
 * @param props - the sidebar's icon share: the requested edge and whether this panel is selected.
 * @returns the glyph; the sidebar states the row's accessible name itself.
 */
export function ReadingLauncher({ size }: ReadingLauncherProps): ReactNode {
  return <IconListPenOutlineRegular size={size} />
}
