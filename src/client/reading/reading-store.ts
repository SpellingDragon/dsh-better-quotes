/**
 * Reading view state: the document address, the committed body, and the interaction drafts the panel
 * and its inject face share.
 *
 * Only viewing and interaction facts live here. Session facts, the chat snapshot, and the lineage
 * bridge stay out: components read those through framework hooks and the inject face, so the store
 * carries no mirror of the object layer. Body text appears at one point only, the commit of a finished
 * read, so a cancelled or failed load publishes no partial document.
 * @module src/client/reading/reading-store
 */
import { defineStore, type PropsStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RootDocumentId } from '../../lineage/types.ts'
import type { ContentAddress } from '../content-source/content-address.ts'
import type { ContentFormat } from '../content-source/content-source.ts'
import type { PdfContentPage } from '../pdf/pdf-content.ts'

/**
 * Which content the reading view shows: its address, the session whose workspace resolves a relative
 * path, and its lineage tree key.
 */
export interface ReadingDocumentAddress {
  /** Address being shown: a local path or a web URL. */
  readonly address: ContentAddress
  /** Tree key of that address, derived by the content address domain. */
  readonly rootDocumentId: RootDocumentId
  /** Session the load read under; an empty id before the load settles which session answered. */
  readonly sessionId: SessionId
}

/** The complete body of the content the reading view shows. */
export interface ReadingDocument {
  /** Text the reading view projects: source text, or a PDF's extracted pages joined by `\n`. */
  readonly text: string
  /** Version the read's pages agreed on. */
  readonly version: string
  /** `contentHash` of the source text, never of the rendered projection (D7/A1). */
  readonly contentHash: string
  /** Format the source produced; the reading view picks its renderer from it. */
  readonly format: ContentFormat
  /** PDF pages, present only for a PDF; their text joins into `text`. */
  readonly pages?: readonly PdfContentPage[]
}

/** Why a load produced no body; `code` is the reader's code or a Remote code passed through. */
export interface ReadingLoadFailure {
  readonly code: string
  readonly message: string
}

/**
 * Load state of the shown document. The body exists only while ready, so a load in flight or a failed
 * one cannot leave earlier text visible under the address being loaded.
 */
export type ReadingLoadState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | ({ readonly kind: 'ready' } & ReadingDocument)
  | { readonly kind: 'failed'; readonly failure: ReadingLoadFailure }

/** A fragment quote selected in the rendered projection, before it becomes a document anchor. */
export interface ReadingSelectionDraft {
  /** Selected text, verbatim from the rendered projection. */
  readonly text: string
  /** Inclusive character offset in the rendered projection. */
  readonly start: number
  /** Exclusive character offset in the rendered projection. */
  readonly end: number
}

/**
 * Where the reader is in the document: the page of a PDF the reader is looking at.
 */
export interface ReadingLocation {
  /** 1-based page of a PDF. */
  readonly page?: number | undefined
}

/**
 * The fragment the reader focused: the fragment quote whose discussion the right split embeds.
 *
 * Only the focus lives here. The embedded child session and its reference belong to the apply world
 * (see {@link import('./discussion.ts').ReadingDiscussionSource}), because the reference's lifetime is
 * object-layer state; recording it here as well would make two claims about one lifetime.
 */
export interface ReadingFragmentFocus {
  /** Quoted text of the fragment, verbatim from the source. */
  readonly quote: string
  /** Character offset recorded when the anchor was captured. */
  readonly offsetHint: number
}

/**
 * Reading view state. The properties are writable because this type is also each action's draft; the
 * published snapshot is read-only for every consumer.
 */
export interface ReadingState {
  /** Document being shown; set by `beginLoad`, cleared by a load settled before it commits. */
  address: ReadingDocumentAddress | undefined
  load: ReadingLoadState
  /** Fragment quote draft: the selection the popup offers as a quote-fork. */
  selection: ReadingSelectionDraft | undefined
  /** Optional question drafted with the fragment quote. */
  question: string
  /** Fragment the reader focused; its discussion is the one embedded beside the document. */
  focusedFragment: ReadingFragmentFocus | undefined
  /** Where the reader is in the document. */
  location: ReadingLocation | undefined
}

/**
 * Declare the reading view store.
 *
 * The handle is created once per plugin registration and passed to every registration that shares the
 * state; a module-level handle would be a singleton across plugin reloads.
 * @returns the store handle.
 */
export function createReadingStore() {
  return defineStore({
    init: (): ReadingState => ({
      address: undefined,
      load: { kind: 'idle' },
      selection: undefined,
      question: '',
      focusedFragment: undefined,
      location: undefined,
    }),
    actions: {
      /**
       * Begin loading one document. The address becomes current and any earlier body stops being
       * visible under it. Drafts belong to the document they were drawn on: a selection, question, or
       * focused fragment from the previous document must not survive into the new projection, where its
       * offsets would quote the wrong text. The reading location belongs to the document it was measured
       * in: a page of another document addresses nothing here, so it goes with the drafts when the
       * document changes, and the same document loading again keeps it.
       * @param draft - store draft.
       * @param address - document being loaded.
       */
      beginLoad(draft, address: ReadingDocumentAddress): void {
        if (draft.address?.rootDocumentId !== address.rootDocumentId) draft.location = undefined
        draft.address = address
        draft.load = { kind: 'loading' }
        draft.selection = undefined
        draft.question = ''
        draft.focusedFragment = undefined
      },
      /**
       * Record the reader's position in the document.
       * @param draft - store draft.
       * @param location - the page the reader moved to.
       */
      setLocation(draft, location: ReadingLocation): void {
        draft.location = location
      },
      /**
       * Settle a load whose request was replaced before it committed.
       *
       * A seed or an address-less open asks for an address, not a page; the interrupted read must not
       * keep the view reporting progress. A document that already committed is left alone: the entry
       * only opened an address entry beside it.
       * @param draft - store draft.
       */
      settleInterruptedLoad(draft): void {
        if (draft.load.kind !== 'loading') return
        draft.address = undefined
        draft.load = { kind: 'idle' }
        draft.selection = undefined
        draft.question = ''
        draft.focusedFragment = undefined
        draft.location = undefined
      },
      /**
       * Publish one complete document. This is the only write that puts body text in the store: it
       * settles the load `beginLoad` started.
       * @param draft - store draft.
       * @param document - the complete body with its version and source hash.
       */
      commitDocument(draft, document: ReadingDocument): void {
        draft.load = { kind: 'ready', ...document }
      },
      /**
       * Publish one load failure. No body is written, so the failure is reported instead of an empty
       * document passing as a success.
       * @param draft - store draft.
       * @param failure - failure code and message to report.
       */
      failLoad(draft, failure: ReadingLoadFailure): void {
        draft.load = { kind: 'failed', failure }
      },
      /**
       * Hold the fragment quote the reader selected.
       * @param draft - store draft.
       * @param selection - measured selection.
       */
      setSelection(draft, selection: ReadingSelectionDraft): void {
        draft.selection = selection
      },
      /**
       * Drop the fragment quote draft.
       * @param draft - store draft.
       */
      clearSelection(draft): void {
        draft.selection = undefined
      },
      /**
       * Hold the question drafted with the fragment quote.
       * @param draft - store draft.
       * @param question - question text, empty when the quote-fork carries none.
       */
      setQuestion(draft, question: string): void {
        draft.question = question
      },
      /**
       * Hold the fragment the reader focused, whose discussion the right split shows.
       * @param draft - store draft.
       * @param focus - the focused fragment quote and its capture-time offset.
       */
      focusFragment(draft, focus: ReadingFragmentFocus): void {
        draft.focusedFragment = focus
      },
      /**
       * Drop the focused fragment, so no fragment reads as current.
       * @param draft - store draft.
       */
      clearFragmentFocus(draft): void {
        draft.focusedFragment = undefined
      },
    },
  })
}

/** Store handle shared by the reading panel registration and its inject face. */
export type ReadingStoreHandle = ReturnType<typeof createReadingStore>

/** Store props share the reading panel receives: `useStore` reads, `actions` writes. */
export type ReadingStoreProps = PropsStore<ReadingStoreHandle>
