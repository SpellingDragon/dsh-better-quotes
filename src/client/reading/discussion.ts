/**
 * The reading view's embedded discussion: which quote-fork child the right split shows beside the
 * document, and the lifetime handle that keeps that child open.
 *
 * The reference is object-layer state, so it lives here and is published to the renderer as a bare
 * observable (the registrant's `hooks` compartment) rather than in the reading store: the apply world is
 * the single owner that retains and releases it, and a store copy would be a second claim about the same
 * lifetime. The renderer wraps this value in a `SessionProvider`, which is how a session-scoped slot gets
 * its binding.
 * @module src/client/reading/discussion
 */
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'

/** One embedded discussion: the child session and the reference whose release closes it. */
export interface ReadingDiscussion {
  /** Child session the embedded Conversation shows. */
  readonly childSessionId: string
  /** This plugin's single reference on that child; released when the discussion moves or closes. */
  readonly reference: SessionReference
}

/** The discussion the reading view embeds, plus the publish step only its owner calls. */
export interface ReadingDiscussionSource extends HostObservable<ReadingDiscussion | undefined> {
  /**
   * Publish the embedded discussion.
   * @param next - the discussion now embedded, or undefined when none is.
   */
  publish(next: ReadingDiscussion | undefined): void
}

/**
 * Create one discussion source.
 * @returns the source, starting with no embedded discussion.
 */
export function createReadingDiscussionSource(): ReadingDiscussionSource {
  const listeners = new Set<() => void>()
  let current: ReadingDiscussion | undefined
  return {
    getSnapshot: () => current,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    publish: (next) => {
      if (next === current) return
      current = next
      for (const listener of [...listeners]) listener()
    },
  }
}
