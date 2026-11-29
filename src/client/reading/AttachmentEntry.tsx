/**
 * Turn-tail attachment entry: one additive "open in reading view" action per file attachment a completed
 * Turn's input carried.
 *
 * rc.3's file card has no per-card slot, so the entry joins the Turn's own footer instead:
 * `conversation.chat.turnTail` is an ordered list slot a plugin extends with a fresh id. Its owner props
 * carry only the Turn, the closing sequence, and the file opener, so the attachments come from the Chat
 * snapshot through `useChat`, the standard hook bound for a session-scoped entry — the Turn's opening
 * `user` nodes, read through the per-Turn data source the Chat store publishes.
 *
 * A `FileAttachmentRef` is content addressed: `attachmentId` names stored bytes and is never a path. This
 * slice therefore hands the reference to the inject face and opens nothing itself, and the turn tail's own
 * `openFile` is never called with an identifier — the attachment content source belongs to 04-web.
 * @module src/client/reading/AttachmentEntry
 */

import type { ReactNode } from 'react'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { UserMessageNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { INTERACTION_NS } from '../locales.interaction.ts'

/** Business face the turn-tail entry is registered with. */
export interface AttachmentEntryInjected {
  /**
   * Report one attachment the reader asked to read.
   * @param ref - content-addressed attachment reference; it carries no path.
   */
  openAttachment(ref: FileAttachmentRef): void
}

/** Props of the turn-tail attachment entry. */
export type AttachmentEntryProps =
  & PropsRuntime<'conversation.chat.turnTail'>
  & InjectFace<AttachmentEntryInjected>
  & PropsLocale<typeof INTERACTION_NS>

/**
 * Render the attachments of one completed Turn.
 * @param props - the Turn, the Chat standard kit, the entry's gesture, and copy.
 * @returns one button per file attachment, or nothing when the Turn's input carried no file.
 */
export function AttachmentEntry({ turn, useChat, openAttachment, t }: AttachmentEntryProps): ReactNode {
  const messages = useChat(snapshot => snapshot.nodes.turnDataSource(turn.turn, 'user').getSnapshot())
  const files = fileAttachments(messages)
  if (files.length === 0) return null
  return (
    <div className="bq-turn-attachments" data-bq-turn-attachments="">
      {files.map(ref => (
        <button
          key={ref.attachmentId}
          type="button"
          className="bq-reading-button"
          data-bq-attachment={ref.name}
          onClick={() => { openAttachment(ref) }}
        >
          {t('reading.openAttachment', { name: ref.name })}
        </button>
      ))}
    </div>
  )
}

/**
 * File attachments of a Turn's opening user messages, in message order.
 * @param messages - the Turn's `user` Chat nodes, as the Chat store publishes them.
 * @returns one reference per file block; empty when the Turn's input carried no file.
 */
function fileAttachments(messages: readonly UserMessageNode[]): readonly FileAttachmentRef[] {
  const files: FileAttachmentRef[] = []
  for (const message of messages) {
    for (const block of message.content) {
      if (block.type === 'file') files.push(block.attachment)
    }
  }
  return files
}
