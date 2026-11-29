/**
 * Share viewer state: the opened package, the tree in view, and the packaged node being read.
 *
 * Only viewing facts live here. A package enters at one point — the commit of a fully validated unpack —
 * so a failed or partial package never publishes a forest, and nothing in this store reaches a local
 * session: a node opens the transcript or the document the package itself carries.
 * @module src/client/share/share-store
 */
import { defineStore, type PropsStore } from '@deepseek-ai/dsh-client-store'
import type { RootDocumentId } from '../../lineage/types.ts'
import type { MindmapTreeView } from '../mindmap/forest-view.ts'
import type { SharePackage } from './parse-package.ts'
import type { DocumentQuote } from './share-view.ts'
import type { TranscriptView } from './transcript.ts'

/** Why the panel shows no package, or no node. */
export interface ShareFailure {
  readonly code: string
  readonly message: string
}

/** Load state of the opened package. The forest exists only while ready. */
export type ShareLoadState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly package: SharePackage; readonly trees: readonly MindmapTreeView[] }
  | { readonly kind: 'failed'; readonly failure: ShareFailure }

/** The packaged node the reading pane shows. */
export type ShareNodeState =
  | { readonly kind: 'none' }
  | { readonly kind: 'transcript'; readonly sessionId: string; readonly view: TranscriptView }
  | {
    readonly kind: 'document'
    readonly rootDocumentId: RootDocumentId
    readonly path: string
    readonly text: string
    readonly quotes: readonly DocumentQuote[]
    readonly hashDrift: boolean
  }
  | { readonly kind: 'failed'; readonly failure: ShareFailure }

/** Share viewer state. The properties are writable because this type is also each action's draft. */
export interface ShareState {
  load: ShareLoadState
  /** Tree whose graph the panel draws; undefined until a package arrives. */
  selected: RootDocumentId | undefined
  /** Whether the panel hides its tree list, showing only the reading pane. */
  reading: boolean
  node: ShareNodeState
  /** Package path to a `data:` URL of the packaged bytes, so the viewer never requests anything remote. */
  media: ReadonlyMap<string, string>
}

/**
 * Declare the share viewer store.
 * @returns the store handle; the registration creates one per plugin lifetime.
 */
export function createShareStore() {
  return defineStore({
    init: (): ShareState => ({ load: { kind: 'idle' }, selected: undefined, reading: false, node: { kind: 'none' }, media: new Map() }),
    actions: {
      /**
       * Begin one unpack. The previous package stops being shown, so a failure cannot leave an older
       * forest answering for the file being read.
       * @param draft - store draft.
       */
      beginLoad(draft): void {
        draft.load = { kind: 'loading' }
        draft.node = { kind: 'none' }
        draft.media = new Map()
      },
      /**
       * Publish one fully validated package. This is the only write that puts a forest in the store.
       * @param draft - store draft.
       * @param result - the validated package and its projected forest.
       * @param media - packaged media as `data:` URLs, by package path.
       */
      commitPackage(
        draft,
        result: { readonly package: SharePackage; readonly trees: readonly MindmapTreeView[] },
        media: ReadonlyMap<string, string>,
      ): void {
        draft.load = { kind: 'ready', package: result.package, trees: result.trees }
        draft.media = media
        const roots = result.trees.map(tree => tree.rootDocumentId)
        draft.selected = roots[0]
        draft.node = { kind: 'none' }
        draft.reading = false
      },
      /**
       * Publish one failure. No package is written, so a broken file is reported instead of shown empty.
       * @param draft - store draft.
       * @param failure - failure code and message.
       */
      failLoad(draft, failure: ShareFailure): void {
        draft.load = { kind: 'failed', failure }
        draft.node = { kind: 'none' }
        draft.media = new Map()
      },
      /**
       * Choose the tree whose graph is drawn.
       * @param draft - store draft.
       * @param rootDocumentId - tree key the user chose.
       */
      selectRoot(draft, rootDocumentId: RootDocumentId): void {
        draft.selected = rootDocumentId
      },
      /**
       * Show one packaged session's transcript, read-only.
       * @param draft - store draft.
       * @param selection - the session and its projected transcript.
       */
      openTranscript(draft, selection: { readonly sessionId: string; readonly view: TranscriptView }): void {
        draft.node = { kind: 'transcript', sessionId: selection.sessionId, view: selection.view }
        draft.reading = true
      },
      /**
       * Show one packaged document with its quote locations.
       * @param draft - store draft.
       * @param selection - the document root, its packaged text, and its located quotes.
       */
      openDocument(
        draft,
        selection: {
          readonly rootDocumentId: RootDocumentId
          readonly path: string
          readonly text: string
          readonly quotes: readonly DocumentQuote[]
          readonly hashDrift: boolean
        },
      ): void {
        draft.node = { kind: 'document', ...selection }
        draft.reading = true
      },
      /**
       * Report a node the package cannot open, without discarding the forest around it.
       * @param draft - store draft.
       * @param failure - failure code and message.
       */
      failNode(draft, failure: ShareFailure): void {
        draft.node = { kind: 'failed', failure }
        draft.reading = true
      },
      /**
       * Return to the tree list.
       * @param draft - store draft.
       */
      closeNode(draft): void {
        draft.node = { kind: 'none' }
        draft.reading = false
      },
      /**
       * Close the package and everything derived from it.
       * @param draft - store draft.
       */
      closePackage(draft): void {
        draft.load = { kind: 'idle' }
        draft.selected = undefined
        draft.node = { kind: 'none' }
        draft.media = new Map()
        draft.reading = false
      },
    },
  })
}

/** Store handle shared by the share registration, its unpack pipeline, and its inject faces. */
export type ShareStoreHandle = ReturnType<typeof createShareStore>

/** Store props share the panel receives: `useStore` reads, `actions` writes. */
export type ShareStoreProps = PropsStore<ShareStoreHandle>
