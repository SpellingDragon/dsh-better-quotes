/**
 * The mindmap as a navigation overlay: a `shell.overlay` entry that renders the mindmap content in a
 * dialog while it is summoned, and nothing while it is not.
 *
 * The entry and its content are two units. This file owns only the opening gate and the dialog
 * chrome: it reads the store's `panelOpen`, hands the close action to the modal primitive, and
 * forwards every share it received to {@link MindmapPanel}. Portal, mask, Escape, focus trap and
 * focus return belong to `Modal` and `useModalLayer`; the open state belongs to the store. Nothing
 * here selects a center panel, so the document or conversation underneath keeps its place.
 * @module src/client/mindmap/MindmapOverlay
 */
import type { ReactNode } from 'react'
import { Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { MindmapPanel, type MindmapPanelProps } from './MindmapPanel.tsx'

/**
 * Identity of the navigation overlay.
 *
 * One constant carries both seats: the `shell.overlay` entry's list id and the command scope name the
 * shortcut registration allows, so the summoning command keeps working while the dialog is open.
 */
export const MINDMAP_OVERLAY_ID = 'better-quotes-mindmap'

/**
 * Composed props of the overlay entry: the shares its content component consumes, forwarded whole.
 * One type for both, so a share the seat adds cannot reach the entry and stop short of the content.
 */
export type MindmapOverlayProps = MindmapPanelProps

/**
 * Render the mindmap content while the overlay is summoned.
 * @param props - the store share, the inject face, and copy; forwarded unchanged to the content.
 * @returns the dialog with the mindmap content, or null while the overlay is dismissed.
 */
export function MindmapOverlay(props: MindmapOverlayProps): ReactNode {
  const open = props.useStore(state => state.panelOpen)
  if (!open) return null
  return (
    <Modal
      headless
      open
      title={props.t('mindmap.title')}
      onClose={props.closePanel}
      shortcutModal={MINDMAP_OVERLAY_ID}
      className="bq-mindmap-overlay"
    >
      <MindmapPanel {...props} currentSessionId={props.currentSessionId ?? props.readCurrentSession()} />
    </Modal>
  )
}
