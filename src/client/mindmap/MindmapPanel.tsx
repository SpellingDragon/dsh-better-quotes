/**
 * The mindmap content: the header chrome and the graph canvas it controls, rendered inside the
 * navigation overlay's dialog.
 *
 * The canvas is the surface: no document list competes with it, a document with more than one
 * lineage tree is chosen from the header, and the drawing fills what the header leaves. The panel
 * reads only framework hooks and its derived props shares: the forest arrives from the store, session
 * display titles and session identity from the session hook, and every action from the inject face.
 * Zoom is view state of this one dialog, so it lives here and is never persisted.
 * @module src/client/mindmap/MindmapPanel
 */
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, IconChevronLeftOutlineRegular, IconRefreshOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { RootDocumentId } from '../../lineage/types.ts'
import { AnalysisButton } from './AnalysisButton.tsx'
import { projectForest } from './forest-view.ts'
import { measureTree, MindmapGraph } from './MindmapGraph.tsx'
import { NS } from './locales.ts'
import type { MindmapLoadFailure, MindmapStoreProps } from './mindmap-store.ts'
import type { OpenAnalysisOutcome } from './open-analysis.ts'
import { fitScale, zoomIn, zoomOut } from './zoom.ts'

/** Actions the mindmap registration injects into its panel. */
export interface MindmapPanelInjected {
  /** Read the lineage bridge again, showing the read in progress. */
  readonly refresh: () => void
  /** Dismiss the navigation overlay; the center column was never replaced, so this returns to it. */
  readonly closePanel: () => void
  /**
   * Enter the session one graph node stands for.
   * @param sessionId - session identity of the clicked node.
   */
  readonly enterSession: (sessionId: string) => void
  /**
   * Open an analysis session for one tree.
   * @param rootDocumentId - tree key the analysis session receives.
   * @returns what the dispatch settled into.
   */
  readonly openAnalysis: (rootDocumentId: RootDocumentId) => Promise<OpenAnalysisOutcome>
  /**
   * Session the overlay was opened on, read at render so the current marker follows the workspace.
   * @returns the selected session, or undefined when no session is selected.
   */
  readonly readCurrentSession: () => SessionId | undefined
}

/** Composed props of the mindmap content, seated through the navigation overlay entry. */
export type MindmapPanelProps =
  PropsRuntime<'shell.overlay'>
  & MindmapStoreProps
  & InjectFace<MindmapPanelInjected>
  & PropsLocale<typeof NS>
  & {
    /**
     * Session the overlay was opened on, marked as current in the drawing. Absent until the seat
     * that summons the overlay supplies it; a panel without it draws no current marker.
     */
    readonly currentSessionId?: SessionId | undefined
  }

/** No node has an excerpt while no tree is ready. */
const NO_EXCERPTS: ReadonlyMap<string, string> = new Map()

/**
 * Render the mindmap: read failures, the empty forest, the header chrome, and the graph canvas.
 * @param props - the store share, framework hooks, the inject face, the current session, and copy.
 * @returns the panel.
 */
export function MindmapPanel({
  useStore, actions, useSessions, refresh, closePanel, enterSession, openAnalysis, currentSessionId, t,
}: MindmapPanelProps): ReactNode {
  const load = useStore(state => state.load)
  const selected = useStore(state => state.selected)
  const sessions = useSessions(state => state.byId)
  const [scale, setScale] = useState(1)
  const viewport = useRef<HTMLDivElement | null>(null)
  // Display titles are a session fact, so they are read here at render instead of being copied into
  // the store with the forest.
  const trees = useMemo(
    () => load.kind === 'ready' ? projectForest(load.view, id => sessions[SessionId(id)]?.displayTitle ?? id) : [],
    [load, sessions],
  )
  const tree = trees.find(candidate => candidate.rootDocumentId === selected) ?? trees[0]
  // A node's excerpt is the fragment its fork was made from, which only the bridge edge carries: the
  // view is read here rather than copied into the projection, whose rows are ordered, not quoted.
  const excerpts = useMemo(() => {
    if (load.kind !== 'ready' || tree === undefined) return NO_EXCERPTS
    const edges = load.view.treeOf(tree.rootDocumentId)?.edges ?? []
    return new Map(edges.map(edge => [edge.childSessionId, edge.quote]))
  }, [load, tree])
  const extent = useMemo(() => (tree === undefined ? undefined : measureTree(tree)), [tree])

  /**
   * Scale the drawing to the viewport it is shown in and return the scroll to the drawing's corner,
   * so a fitted tree is seen from its root instead of from wherever the reader had panned to.
   */
  const fit = (): void => {
    const pane = viewport.current
    if (pane === null || extent === undefined) return
    // Fit the content box, not the padding box: the viewport's padding is not canvas the tree may use.
    const style = getComputedStyle(pane)
    const width = pane.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight)
    const height = pane.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom)
    setScale(fitScale(extent, { width: Math.max(0, width), height: Math.max(0, height) }))
    pane.scrollTop = 0
    pane.scrollLeft = 0
  }

  return (
    <section className="bq-mindmap-panel" aria-label={t('mindmap.title')}>
      <header className="bq-mindmap-header">
        <h2 className="bq-mindmap-title">{t('mindmap.title')}</h2>
        {tree === undefined ? null : (
          <div className="bq-mindmap-document">
            <span className="bq-mindmap-document-name" title={tree.name}>{tree.name}</span>
            <span className="bq-mindmap-document-count">{t('mindmap.tree.nodes', { count: tree.nodeCount })}</span>
          </div>
        )}
        {trees.length > 1 ? (
          <select
            className="bq-mindmap-selector"
            aria-label={t('mindmap.selector.label')}
            value={tree === undefined ? '' : String(tree.rootDocumentId)}
            onChange={event => { actions.selectRoot(RootDocumentId(event.target.value)) }}
          >
            {trees.map(candidate => (
              <option key={String(candidate.rootDocumentId)} value={String(candidate.rootDocumentId)}>
                {candidate.name}
              </option>
            ))}
          </select>
        ) : null}
        <div className="bq-mindmap-actions">
          <div className="bq-mindmap-zoom">
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('mindmap.action.zoomOut')}
              onClick={() => { setScale(zoomOut(scale)) }}
            >
              −
            </Button>
            <span className="bq-mindmap-zoom-value">{Math.round(scale * 100)}%</span>
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('mindmap.action.zoomIn')}
              onClick={() => { setScale(zoomIn(scale)) }}
            >
              +
            </Button>
            <Button variant="ghost" size="sm" aria-label={t('mindmap.action.fit')} onClick={fit}>
              {t('mindmap.action.fit')}
            </Button>
          </div>
          <AnalysisButton rootDocumentId={tree?.rootDocumentId} openAnalysis={openAnalysis} t={t} />
          <Button
            variant="ghost"
            size="sm"
            icon={<IconRefreshOutlineRegular size={16} />}
            aria-label={t('mindmap.action.refresh')}
            onClick={refresh}
          />
          <Button
            variant="ghost"
            size="sm"
            icon={<IconChevronLeftOutlineRegular size={16} />}
            aria-label={t('mindmap.action.close')}
            onClick={closePanel}
          />
        </div>
      </header>
      {load.kind === 'failed' ? (
        <p className="bq-mindmap-failure" role="alert">{failureText(load.failure, t)}</p>
      ) : load.kind !== 'ready' ? (
        <p className="bq-mindmap-notice">{t('mindmap.loading')}</p>
      ) : tree === undefined ? (
        <p className="bq-mindmap-empty">{t('mindmap.empty')}</p>
      ) : (
        <div className="bq-mindmap-viewport" ref={viewport}>
          <MindmapGraph
            tree={tree}
            scale={scale}
            excerpts={excerpts}
            currentSessionId={currentSessionId}
            enterSession={enterSession}
            t={t}
          />
        </div>
      )}
    </section>
  )
}

/**
 * The copy one read failure is reported with.
 * @param failure - the failure the loader published.
 * @param t - bound translate for this namespace.
 * @returns the sentence to show.
 */
function failureText(failure: MindmapLoadFailure, t: MindmapPanelProps['t']): string {
  if (failure.code === 'no-session') return t('mindmap.failure.noSession')
  return t('mindmap.failure.load', { code: failure.code, message: failure.message })
}
