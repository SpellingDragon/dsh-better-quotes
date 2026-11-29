/**
 * Lineage tree view: the relationship tree shared by the reading view's split and the conversation's
 * lineage tab.
 *
 * Presentational only. Rows come from {@link import('./lineage-tree.ts').lineageTree}, navigation is
 * the caller's, and expand state is local. A whole row is the hit area a reader aims at, while the
 * disclosure and the row's own actions are separate targets that never open the node. A tombstone row
 * keeps its quote and cannot be opened; a stale row keeps its relation, says so, and offers no locate
 * action.
 * @module src/client/panel/LineageTree
 */
import { useState, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { INTERACTION_NS } from '../locales.interaction.ts'
import type { LineageTreeNode, LineageTreeUnavailable } from './lineage-tree.ts'

/** Props of the lineage tree. */
export type LineageTreeProps = PropsLocale<typeof INTERACTION_NS> & {
  /** Rows in depth order, from {@link import('./lineage-tree.ts').lineageTree}. */
  readonly nodes: readonly LineageTreeNode[]
  /** Fragment the reader focused; its row is marked as the one a discussion belongs to. */
  readonly focusedQuote?: string | undefined
  /**
   * Enter one row: a session opens its conversation, a document root opens the document. The node is
   * passed whole so the caller routes on `kind` without looking it up again.
   * @param node - row the reader chose.
   */
  readonly onJump: (node: LineageTreeNode) => void
  /** Bring one direct child's fragment back into view; omitted where the surface cannot locate. */
  readonly onLocate?: ((node: LineageTreeNode) => void) | undefined
  /** Embed one direct child's discussion beside the document; omitted in the conversation tab. */
  readonly onDiscuss?: ((node: LineageTreeNode) => void) | undefined
  /** Why the model derived no chain; reported in place of the rows. */
  readonly unavailable?: LineageTreeUnavailable | undefined
  /** Why the lineage bridge could not be read; replaces the rows with its report. */
  readonly failure?: string | undefined
  /** Copy for an empty tree with no derivation failure; absent falls back to the unavailable words. */
  readonly placeholder?: string | undefined
}

/**
 * Render the lineage tree.
 * @param props - rows, the focused fragment, gestures, the two hints, and copy.
 * @returns the tree; a failed bridge read and an empty chain are both reported in place.
 */
export function LineageTree({
  nodes, focusedQuote, onJump, onLocate, onDiscuss, unavailable, failure, placeholder, t,
}: LineageTreeProps): ReactNode {
  const [choices, setChoices] = useState<ReadonlyMap<string, boolean>>(() => new Map())
  // The model decides what starts collapsed; a reader's own choice overrides it and survives a re-read.
  const isExpanded = (node: LineageTreeNode): boolean => choices.get(node.id) ?? !node.defaultCollapsed
  const toggle = (node: LineageTreeNode): void => {
    setChoices(current => {
      const next = new Map(current)
      next.set(node.id, !(current.get(node.id) ?? !node.defaultCollapsed))
      return next
    })
  }

  if (failure !== undefined) {
    return (
      <div className="bq-lineage-tree" data-bq-lineage-tree="">
        <span className="bq-lineage-failure" role="alert">{t('lineage.bridgeFailed', { reason: failure })}</span>
      </div>
    )
  }
  if (nodes.length === 0) {
    return (
      <div className="bq-lineage-tree" data-bq-lineage-tree="">
        <span className="bq-lineage-empty" data-bq-lineage-unavailable={unavailable ?? ''}>
          {placeholder ?? t('lineage.unavailable')}
        </span>
      </div>
    )
  }

  return (
    <div className="bq-lineage-tree" data-bq-lineage-tree="">
      <ul className="bq-lineage-rows">
        {visibleRows(nodes, isExpanded).map(node => (
          <LineageTreeRow
            key={node.id}
            node={node}
            expanded={isExpanded(node)}
            focused={focusedQuote !== undefined && node.quote === focusedQuote}
            onToggle={toggle}
            onJump={onJump}
            onLocate={onLocate}
            onDiscuss={onDiscuss}
            t={t}
          />
        ))}
      </ul>
    </div>
  )
}

/**
 * Drop the rows under a collapsed node.
 *
 * Rows arrive in depth order, so one bound is enough: a row deeper than the bound is hidden, and the
 * first row at or above it is the next visible one.
 * @param nodes - rows in depth order.
 * @param isExpanded - whether one node shows its descendants.
 * @returns the rows a reader can see.
 */
function visibleRows(
  nodes: readonly LineageTreeNode[],
  isExpanded: (node: LineageTreeNode) => boolean,
): readonly LineageTreeNode[] {
  const visible: LineageTreeNode[] = []
  let hiddenBelow: number | undefined
  for (const node of nodes) {
    if (hiddenBelow !== undefined && node.depth > hiddenBelow) continue
    hiddenBelow = undefined
    visible.push(node)
    if (node.hasChildren && !isExpanded(node)) hiddenBelow = node.depth
  }
  return visible
}

/** One row: its indentation, markers, quote, and the actions its position allows. */
function LineageTreeRow({
  node, expanded, focused, onToggle, onJump, onLocate, onDiscuss, t,
}: {
  readonly node: LineageTreeNode
  readonly expanded: boolean
  readonly focused: boolean
  readonly onToggle: (node: LineageTreeNode) => void
  readonly onJump: (node: LineageTreeNode) => void
  readonly onLocate: ((node: LineageTreeNode) => void) | undefined
  readonly onDiscuss: ((node: LineageTreeNode) => void) | undefined
  readonly t: LineageTreeProps['t']
}): ReactNode {
  // A stale row states the fact once: through its locate control when the surface has one, else as a hint.
  const staleControl = onLocate !== undefined && (node.locatable || node.stale)
  const currentDocument = node.kind === 'document' && node.current
  const openable = node.openable && !currentDocument
  /**
   * Open this row, unless it is one the surface cannot enter.
   *
   * The whole row is the hit area a reader aims at; the disclosure and the actions inside it are their
   * own targets and stop the event before it reaches this one, so a click on them never opens the node.
   */
  const open = (): void => {
    if (openable) onJump(node)
  }
  const openTitle = node.kind === 'document'
    ? (currentDocument ? t('lineage.currentDocument') : t('lineage.openDocument'))
    : node.kind === 'translation'
      ? (node.current ? t('lineage.currentDocument') : t('translation.openNode'))
      : (node.openable ? t('lineage.jump') : t('lineage.tombstone'))
  // The disclosure slot exists on every row, so a leaf's title aligns under its parent's title instead
  // of sitting to the left of it. The disclosure names its own node, distinct from the header's 展开.
  return (
    <li
      className="bq-lineage-row"
      data-bq-lineage-node={node.id}
      data-bq-lineage-kind={node.kind}
      data-bq-lineage-depth={node.depth}
      data-bq-lineage-focused={focused ? '' : undefined}
      data-bq-lineage-openable={openable ? '' : undefined}
      aria-current={node.current ? 'true' : undefined}
      onClick={open}
      style={{ paddingInlineStart: `${12 + node.depth * 12}px` }}
    >
      <span className="bq-lineage-node">
        <span className="bq-lineage-disclosure">
          {node.hasChildren && (
            <button
              type="button"
              className="bq-reading-button"
              aria-expanded={expanded}
              aria-label={`${t('lineage.expand')} ${node.title}`}
              onClick={(event) => { event.stopPropagation(); onToggle(node) }}
            >
              {expanded ? '▾' : '▸'}
            </button>
          )}
        </span>
        <button
          type="button"
          className="bq-reading-button"
          disabled={!openable}
          title={openTitle}
          onClick={(event) => { event.stopPropagation(); open() }}
        >
          <span className="bq-lineage-row-title">{node.title}</span>
        </button>
        {node.current && <span className="bq-lineage-hint">{t('lineage.current')}</span>}
        {node.kind === 'document' && <span className="bq-lineage-hint">{t('lineage.documentRoot')}</span>}
        {node.kind === 'translation' && node.translationBadge !== undefined && (
          <span className="bq-lineage-hint bq-lineage-progress">{node.translationBadge}</span>
        )}
        {node.tombstone && <span className="bq-lineage-hint">{t('lineage.tombstone')}</span>}
        {node.stale && !staleControl && <span className="bq-lineage-hint">{t('lineage.stale')}</span>}
      </span>
      {node.quote !== undefined && node.quote !== node.title && (
        <span className="bq-lineage-quote">{node.quote}</span>
      )}
      {(staleControl || (onDiscuss !== undefined && node.discussable)) && (
        <span className="bq-lineage-hint bq-lineage-actions">
          {staleControl && (
            <button
              type="button"
              className="bq-reading-button"
              disabled={!node.locatable}
              title={node.locatable ? t('lineage.locate') : t('lineage.stale')}
              onClick={(event) => { event.stopPropagation(); if (node.locatable) onLocate(node) }}
            >
              {node.locatable ? t('lineage.locate') : t('lineage.stale')}
            </button>
          )}
          {onDiscuss !== undefined && node.discussable && (
            <button
              type="button"
              className="bq-reading-button"
              title={t('lineage.discuss')}
              onClick={(event) => { event.stopPropagation(); onDiscuss(node) }}
            >
              {t('lineage.discuss')}
            </button>
          )}
        </span>
      )}
    </li>
  )
}
