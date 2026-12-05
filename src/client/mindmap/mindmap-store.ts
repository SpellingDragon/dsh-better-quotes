/**
 * Mindmap view state: whether the navigation overlay is summoned, the loaded lineage forest, the tree
 * whose graph is shown, and the failure that replaced the forest when a read did not complete.
 *
 * Only viewing facts live here. Session display titles are not stored: the panel reads them through
 * the session hook at render, so nothing here mirrors the object layer. The forest enters at one
 * point only — the commit of a complete bridge read — so a failed or cancelled read publishes no
 * partial forest and a stale forest never answers for a rewritten file. The overlay's open state
 * lives here and nowhere else, so the footer action and the shortcut command write one fact.
 * @module src/client/mindmap/mindmap-store
 */
import { defineStore, type PropsStore } from '@deepseek-ai/dsh-client-store'
import type { RootDocumentId } from '../../lineage/types.ts'
import type { LineageBridgeView } from '../lineage-bridge.ts'

/** Why the panel shows no forest; `code` is the bridge reader's code or the domain's own. */
export interface MindmapLoadFailure {
  readonly code: string
  readonly message: string
}

/** Load state of the lineage forest. The forest exists only while ready. */
export type MindmapLoadState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly view: LineageBridgeView }
  | { readonly kind: 'failed'; readonly failure: MindmapLoadFailure }

/**
 * Mindmap state. The properties are writable because this type is also each action's draft; the
 * published snapshot is read-only for every consumer.
 */
export interface MindmapState {
  /** Whether the navigation overlay is summoned over the current center column. */
  panelOpen: boolean
  load: MindmapLoadState
  /** Tree whose graph is drawn; undefined until the first forest arrives. */
  selected: RootDocumentId | undefined
}

/**
 * Declare the mindmap store.
 *
 * The handle is created once per plugin registration; a module-level handle would be a singleton
 * across plugin reloads.
 * @returns the store handle.
 */
export function createMindmapStore() {
  return defineStore({
    init: (): MindmapState => ({ panelOpen: false, load: { kind: 'idle' }, selected: undefined }),
    actions: {
      /**
       * Summon the navigation overlay. The center column keeps whatever it was showing.
       * @param draft - store draft.
       */
      openPanel(draft): void {
        draft.panelOpen = true
      },
      /**
       * Dismiss the navigation overlay, returning the user to the center column it covered.
       * @param draft - store draft.
       */
      closePanel(draft): void {
        draft.panelOpen = false
      },
      /**
       * Begin one forest read. The previous forest stops being shown, so a failure that follows
       * cannot leave an older forest answering for the file being read.
       * @param draft - store draft.
       */
      beginLoad(draft): void {
        draft.load = { kind: 'loading' }
      },
      /**
       * Publish one complete forest. This is the only write that puts a forest in the store.
       * @param draft - store draft.
       * @param view - read face over the bridge the read completed with.
       */
      commitForest(draft, view: LineageBridgeView): void {
        const roots = view.roots()
        draft.load = { kind: 'ready', view }
        const selected = draft.selected
        if (selected === undefined || !roots.includes(selected)) draft.selected = roots[0]
      },
      /**
       * Publish one read failure. No forest is written, so the failure is reported instead of an
       * empty forest passing as a successful read.
       * @param draft - store draft.
       * @param failure - failure code and message to report.
       */
      failLoad(draft, failure: MindmapLoadFailure): void {
        draft.load = { kind: 'failed', failure }
      },
      /**
       * Choose the tree whose graph is drawn.
       * @param draft - store draft.
       * @param rootDocumentId - tree key the user chose.
       */
      selectRoot(draft, rootDocumentId: RootDocumentId): void {
        draft.selected = rootDocumentId
      },
    },
  })
}

/** Store handle shared by the mindmap registration, its loader, and its inject faces. */
export type MindmapStoreHandle = ReturnType<typeof createMindmapStore>

/** Store props share the mindmap panel receives: `useStore` reads, `actions` writes. */
export type MindmapStoreProps = PropsStore<MindmapStoreHandle>
