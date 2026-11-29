/**
 * The content the registration asked the reading panel to open, or the address it asked it to seed.
 *
 * Every acquisition entry — the file-tree action, the reading and URL commands, the native dialog, a drop,
 * and the header's address menu — ends at one `request` call in the apply world, and the panel consumes the
 * published value once by key.
 *
 * The value travels as a bare observable in the registrant's `hooks` compartment rather than through the
 * inject face. An entry's inject factory is a snapshot the renderer takes once per registration, so a
 * request published after that snapshot would never reach a mounted panel; the observable is the channel
 * the renderer binds as `useRequest`, and the panel re-reads it when the request moves.
 * @module src/client/reading/request
 */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'

/** A fragment the opening document should reveal after its DOM commits. */
export interface DocumentLocateRequest {
  readonly exact: string
  readonly offsetHint: number
}

/** One content the registration asked the panel to open. */
export interface DocumentRequest {
  /** Address to open or seed, exactly as the entry spelled it: a local path or a URL. */
  readonly path: string
  /**
   * Whether this request seeds the header's address entry instead of opening content. A file-tree
   * directory and the URL command's empty prompt both ask the reader to start typing; no read is issued.
   */
  readonly seed: boolean
  /** Request identity: a new key means a new open, even for the same address. */
  readonly key: number
  /** Fragment to reveal after the document commits, when the open came from a source pin. */
  readonly locate?: DocumentLocateRequest
}

/** The pending request, plus the publish steps only its owner calls. */
export interface ReadingRequestSource extends HostObservable<DocumentRequest | undefined> {
  /**
   * Ask the panel to open one content, or to seed the address entry.
   * @param path - address as the entry spelled it.
   * @param seed - whether this seeds the address entry instead of opening content.
   * @param locate - fragment to reveal after the document commits.
   */
  request(path: string, seed: boolean, locate?: DocumentLocateRequest): void
  /** Drop the pending request, so a panel opened afresh has none. */
  clear(): void
}

/**
 * Create one request source.
 * @returns the source, starting with no pending request.
 */
export function createReadingRequestSource(): ReadingRequestSource {
  const listeners = new Set<() => void>()
  let current: DocumentRequest | undefined
  let nextKey = 1
  const publish = (next: DocumentRequest | undefined): void => {
    if (next === current) return
    current = next
    for (const listener of [...listeners]) listener()
  }
  return {
    getSnapshot: () => current,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    request: (path, seed, locate) => {
      publish({ path, seed, key: nextKey, ...(locate === undefined ? {} : { locate }) })
      nextKey += 1
    },
    clear: () => { publish(undefined) },
  }
}
