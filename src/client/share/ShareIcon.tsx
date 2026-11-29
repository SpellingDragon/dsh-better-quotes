/**
 * Sidebar launcher icon of the share panel.
 *
 * The panel list owns the button; this component only draws the glyph at the size the row asks for, so the
 * selected state the shell reports is carried as a data attribute instead of a second visual system.
 * @module src/client/share/ShareIcon
 */
import type { ReactNode } from 'react'
import { IconShareOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'

/** Owner props the sidebar's global panel row supplies. */
export interface ShareIconOwnerProps {
  /** Requested square edge in pixels. */
  readonly size: number
  /** Whether the share panel is the selected main panel. */
  readonly active: boolean
}

/**
 * Draw the share panel's icon.
 * @param props - the requested size and the row's selected state.
 * @returns the glyph.
 */
export function ShareIcon({ size, active }: ShareIconOwnerProps): ReactNode {
  return <span data-share-icon="" data-active={active ? '' : undefined}><IconShareOutlineRegular size={size} /></span>
}
