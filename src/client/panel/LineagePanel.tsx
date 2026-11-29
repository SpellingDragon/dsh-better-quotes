/**
 * Lineage panel: the relationship tree of what the reader is looking at, with node navigation.
 *
 * One presentation for both landing places — the reading view's internal split and the conversation's
 * right-Sidebar tab — because both show the same derivation. The rows come from
 * {@link import('./lineage-tree.ts').lineageTree}; this module owns only the header toolbar, because
 * both landing places already name the panel (the tab title and the split's tree tab). A tombstone row
 * keeps its quote snapshot and cannot be opened; a stale row keeps its relation and cannot jump to its
 * position. Neither is hidden, because a lineage that silently drops what it cannot open misrepresents
 * the tree.
 * @module src/client/panel/LineagePanel
 */
import type { ReactNode } from 'react'
import type { HostObservable, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { RootDocumentId } from '../../lineage/types.ts'
import type {
  LineageBridgeEdge,
  LineageBridgeState,
  LineageBridgeTree,
} from '../lineage-bridge.ts'
import { INTERACTION_NS } from '../locales.interaction.ts'
import { LineageTree } from './LineageTree.tsx'
import type { LineageTreeNode, LineageTreeUnavailable } from './lineage-tree.ts'
import type { MeasuredAnchor, ViewportRect } from './viewport-children.ts'

/** One fragment whose anchor a surface can locate in its own projection. */
export interface FragmentAnchorCandidate {
  /** Child session whose quote is being located. */
  readonly childSessionId: string
  /** Quoted text, verbatim from the source. */
  readonly exact: string
  /** Character offset recorded at capture time; a hint the measurement starts from. */
  readonly offsetHint: number
  /** Durable message identity for a session anchor. */
  readonly messageId?: string
  /** Log position for a session anchor. */
  readonly seq?: number
}

/** What one measurement pass resolves to: the visible viewport and the boxes of the anchors in it. */
export interface LineageMeasurement {
  /** Visible box of the scrolling surface the anchors were measured in. */
  readonly viewport: ViewportRect
  /** One or more boxes per located anchor; empty for an anchor the surface no longer renders. */
  readonly anchors: readonly MeasuredAnchor[]
}

/**
 * Business face every lineage panel view is registered with.
 *
 * The reads answer over the parsed lineage bridge the apply world holds; `measure` answers in the
 * coordinate space of the surface the component rendered, which only the browser can measure.
 */
export interface LineagePanelInjected {
  hooks: {
    /** Current bridge snapshot; the renderer binds it as `useLineage` so a file change re-renders rows. */
    readonly lineage: HostObservable<LineageBridgeState>
  }
  /**
   * Read the quote-forks whose parent is one node.
   * @param nodeId - parent node id, a document root or a session.
   * @returns matching edges, in the order the bridge wrote them.
   */
  childrenOf(nodeId: string): readonly LineageBridgeEdge[]
  /**
   * Read one lineage tree, for node titles and tombstones.
   * @param rootDocumentId - tree key.
   * @returns the tree, or undefined when the bridge knows no quote-fork for that document.
   */
  treeOf(rootDocumentId: RootDocumentId): LineageBridgeTree | undefined
  /**
   * Read the quote-fork that created one node, for back navigation.
   * @param nodeId - the child session whose parent is wanted.
   * @returns the creating edge, or undefined for a document root and an unknown node.
   */
  parentOf(nodeId: string): LineageBridgeEdge | undefined
  /**
   * Resolve the document root one node belongs to.
   * @param nodeId - a document root, a session on a quote-fork chain, or an unrelated session.
   * @returns the tree key, or undefined when the node has no lineage chain.
   */
  rootOf(nodeId: string): RootDocumentId | undefined
  /**
   * Open a document in the reading view.
   * @param address - the address as a node records it.
   */
  openDocument(address: string): void
  /**
   * Open the mindmap on one document root.
   * @param rootDocumentId - tree the overlay should select; absent lets the overlay choose.
   */
  openMindmap(rootDocumentId?: RootDocumentId): void
  /**
   * Locate the children's fragment quotes in the surface the caller renders.
   * @param anchors - fragment quotes to locate.
   * @returns the visible viewport and the boxes of the anchors that are rendered.
   */
  measure(anchors: readonly FragmentAnchorCandidate[]): LineageMeasurement
  /**
   * Enter one quote-fork child session.
   * @param childSessionId - child to open.
   */
  jumpToChild(childSessionId: string): void
  /**
   * Open the parent of one node.
   * @param nodeId - node whose parent is wanted.
   */
  backToParent(nodeId: string): void
}

/** Props of the lineage panel. */
export type LineagePanelProps = PropsLocale<typeof INTERACTION_NS> & {
  /** Rows in depth order, from {@link import('./lineage-tree.ts').lineageTree}. */
  readonly nodes: readonly LineageTreeNode[]
  /** Why the model derived no chain, when it did not. */
  readonly unavailable?: LineageTreeUnavailable | undefined
  /** Whether a parent node is available to go back to. */
  readonly backAvailable: boolean
  /** Fragment the reader focused; its row is marked as the current discussion. */
  readonly focusedQuote?: string | undefined
  /**
   * Enter one node: a session opens its conversation, a document root opens the document.
   * @param node - row the reader chose.
   */
  readonly onJump: (node: LineageTreeNode) => void
  /**
   * Bring one direct child's fragment position back into view.
   * @param node - row whose quoted position is wanted.
   */
  readonly onLocate?: ((node: LineageTreeNode) => void) | undefined
  /**
   * Embed one direct child's discussion beside the document instead of opening the session.
   * @param node - row whose discussion is wanted.
   */
  readonly onDiscuss?: ((node: LineageTreeNode) => void) | undefined
  /** Open the parent of the current node. */
  readonly onBack: () => void
  /** Open the mindmap on the current document; omitted where no overlay is wired. */
  readonly onSummonMindmap?: (() => void) | undefined
  /** Why the lineage bridge could not be read; replaces the rows with its report. */
  readonly failure?: string | undefined
  /** Copy for an empty tree with no derivation failure, e.g. the reading view before a document opens. */
  readonly placeholder?: string | undefined
}

/**
 * Render the lineage panel.
 * @param props - tree rows, navigation availability, gestures, and copy.
 * @returns the panel; a failed bridge read and a chainless node are both reported in place.
 */
export function LineagePanel({
  nodes, unavailable, backAvailable, focusedQuote, onJump, onLocate, onDiscuss, onBack,
  onSummonMindmap, failure, placeholder, t,
}: LineagePanelProps): ReactNode {
  // A document root, and a translation variant whose only ancestor is that root, are the top of what this
  // panel shows: there is no parent to go back to, so the reading split hides the control instead of
  // showing a permanently disabled one. A chainless session still says why.
  const idle = placeholder !== undefined
  const currentAtTop = nodes.some(node => node.current && (node.kind === 'document' || node.kind === 'translation'))
  const showBack = !idle && (backAvailable || !currentAtTop)
  return (
    <section className="bq-lineage" aria-label={t('lineage.title')}>
      <header className="bq-lineage-header">
        {onSummonMindmap !== undefined && (
          <button
            type="button"
            className="bq-reading-button"
            title={t('lineage.expand')}
            onClick={onSummonMindmap}
          >
            {t('lineage.expand')}
          </button>
        )}
        {showBack && (
          <button
            type="button"
            className="bq-reading-button"
            disabled={!backAvailable}
            title={backAvailable ? t('lineage.back') : t('lineage.backUnavailable')}
            onClick={onBack}
          >
            {t('lineage.back')}
          </button>
        )}
      </header>
      <LineageTree
        nodes={nodes}
        unavailable={unavailable}
        focusedQuote={focusedQuote}
        onJump={onJump}
        onLocate={onLocate}
        onDiscuss={onDiscuss}
        failure={failure}
        placeholder={placeholder}
        t={t}
      />
      {!idle && !backAvailable && !currentAtTop && (
        <span className="bq-lineage-hint">{t('lineage.backUnavailable')}</span>
      )}
    </section>
  )
}
