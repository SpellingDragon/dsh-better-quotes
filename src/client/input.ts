import type { InputActions } from '@deepseek-ai/dsh-client-ui-conversation/client'

/**
 * Insert one serialized quoted-message bundle through the host's atomic quote action.
 * @param inputActions - Session input actions.
 * @param text - serialized quoted-message bundle.
 * @returns whether the draft accepted the insertion.
 */
export function insertQuoteText(inputActions: InputActions, text: string): boolean {
  return inputActions.insertQuote(text)
}
