/**
 * Lineage tab: the conversation-side landing place of the lineage panel.
 *
 * A right-Sidebar tab type of its own, beside the plugin's existing quotes tab, so browsing a lineage
 * never replaces that tab. The tab derives the tree for the session it shows: the chain from the
 * document root down to this session, then this session's subtree. Sibling branches stay out of a
 * chain they are not on. It is read-only: browsing a tree never records, tombstones, rebuilds, or
 * exports anything.
 * @module src/client/panel/LineageTab
 */
import { useMemo, type ReactNode } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { documentName } from '../document-title.ts'
import { INTERACTION_NS } from '../locales.interaction.ts'
import { LineagePanel, type LineagePanelInjected } from './LineagePanel.tsx'
import { lineageTree } from './lineage-tree.ts'

/** Tab-type identity of the lineage tab; distinct from the quotes tab the plugin already registers. */
export const LINEAGE_TAB_ID = 'better-quotes-lineage'

/** Business face the lineage tab is registered with; the tab never measures a transcript. */
export interface LineageTabInjected extends Omit<LineagePanelInjected, 'measure'> {
  /**
   * Bring one child's fragment back into view in the conversation transcript.
   * @param childSessionId - child whose quoted position is wanted.
   */
  locateChild(childSessionId: string): void
}

/** Props of the lineage tab. */
export type LineageTabProps =
  & PropsRuntime<'sidebar.right.pane.tab', typeof LINEAGE_TAB_ID>
  & InjectFace<LineageTabInjected>
  & PropsLocale<typeof INTERACTION_NS>

/**
 * Render the lineage tab for the session it is open in.
 * @param props - session identity, framework hooks, the inject face, and copy.
 * @returns the shared lineage panel, fed from this session's bridge chain and subtree.
 */
export function LineageTab(props: LineageTabProps): ReactNode {
  const {
    sessionId, useSessions, childrenOf, treeOf, parentOf, rootOf, openDocument, openMindmap,
    jumpToChild, backToParent, locateChild, t,
  } = props
  const lineageState = props.useLineage(value => value)
  const nodeId = String(sessionId)
  const summaries = useSessions(state => state.byId)
  const root = rootOf(nodeId)

  const tree = useMemo(() => {
    if (root === undefined) return { nodes: [], unavailable: 'orphan' as const }
    return lineageTree({
      rootDocumentId: root,
      currentNodeId: nodeId,
      context: 'session',
      reads: { childrenOf, treeOf, parentOf },
      displayTitle: (id: string) => summaries[SessionId(id)]?.displayTitle,
      documentTitle: documentName(String(root)),
    })
    // The lineage state re-derives titles and tombstones when the Host rewrites the bridge.
  }, [childrenOf, lineageState, nodeId, parentOf, root, summaries, treeOf])

  return (
    <LineagePanel
      nodes={tree.nodes}
      unavailable={tree.unavailable}
      backAvailable={parentOf(nodeId) !== undefined}
      onJump={(node) => {
        if (node.kind === 'document') openDocument(String(node.id))
        else jumpToChild(String(node.id))
      }}
      onLocate={(node) => { locateChild(String(node.id)) }}
      onBack={() => { backToParent(nodeId) }}
      onSummonMindmap={() => { openMindmap(root) }}
      failure={lineageState.failure?.message}
      t={t}
    />
  )
}
