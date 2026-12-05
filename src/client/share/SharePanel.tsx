/**
 * The share panel: the opened package's tree, the reading pane, the read-only banner, and the way in.
 *
 * The panel is the package's only surface. It reads the store's shares and its inject face, renders no
 * composer or send action, and offers no resume entry: a recipient browses a document, a transcript, or the
 * tree, and nothing here writes to this machine's sessions or to the lineage registry.
 * @module src/client/share/SharePanel
 */
import type { ReactNode } from 'react'
import { Button, IconChevronLeftOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { RootDocumentId } from '../../lineage/types.ts'
import { DocumentView } from './DocumentView.tsx'
import { NS } from './locales.ts'
import { treeOf } from './share-view.ts'
import type { ShareFailure, ShareNodeState, ShareStoreProps } from './share-store.ts'
import { ShareTree } from './ShareTree.tsx'
import { TranscriptView } from './TranscriptView.tsx'

/** Identity of the share panel in both the launcher list and the main column. */
export const SHARE_PANEL_ID = 'better-quotes-share'

/** Actions the share registration injects into its panel. */
export interface SharePanelInjected {
  /**
   * Unpack one share package the recipient opened.
   * @param bytes - the file's bytes.
   * @returns resolution after the package committed or the failure was published.
   */
  readonly openPackage: (bytes: ArrayBuffer) => Promise<void>
  /**
   * Open one node of the package.
   * @param nodeId - node id inside the selected tree.
   * @param kind - whether the node is the document root or a session.
   */
  readonly openNode: (nodeId: string, kind: 'document' | 'session') => void
  /**
   * Choose the tree whose graph is drawn.
   * @param rootDocumentId - tree key the user chose.
   */
  readonly selectRoot: (rootDocumentId: RootDocumentId) => void
  /** Return to the tree list. */
  readonly closeNode: () => void
  /** Leave the share panel; the frame goes back to whatever it showed. */
  readonly closePanel: () => void
}

/** Composed props of the share panel, seated through the `main` keyed slot. */
export type SharePanelProps =
  & PropsRuntime<'main', typeof SHARE_PANEL_ID>
  & ShareStoreProps
  & InjectFace<SharePanelInjected>
  & PropsLocale<typeof NS>

/**
 * Render the share panel.
 * @param props - the store share, the framework hooks, the inject face, and copy.
 * @returns the panel.
 */
export function SharePanel({ useStore, openPackage, openNode, selectRoot, closeNode, closePanel, t }: SharePanelProps): ReactNode {
  const load = useStore(state => state.load)
  const selected = useStore(state => state.selected)
  const node = useStore(state => state.node)
  const reading = useStore(state => state.reading)
  const media = useStore(state => state.media)
  const tree = load.kind === 'ready' ? treeOf(load.trees, selected) : undefined

  return (
    <section className="bq-share-panel" aria-label={t('share.title')} data-panel={SHARE_PANEL_ID}>
      <header className="bq-share-header">
        <h2 className="bq-share-title">{t('share.title')}</h2>
        <div className="bq-share-actions">
          <label className="bq-share-open" data-action="open">
            <span>{t('share.action.open')}</span>
            <input
              type="file"
              accept=".zip,application/zip"
              aria-label={t('share.action.open')}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file === undefined) return
                void file.arrayBuffer().then(bytes => openPackage(bytes))
              }}
            />
          </label>
          {reading ? (
            <Button variant="ghost" size="sm" icon={<IconChevronLeftOutlineRegular size={16} />} aria-label={t('share.action.back')} onClick={closeNode} />
          ) : null}
          <Button variant="ghost" size="sm" icon={<IconChevronLeftOutlineRegular size={16} />} aria-label={t('share.action.close')} onClick={closePanel} />
        </div>
      </header>
      <p className="bq-share-banner" role="note">{t('share.banner')}</p>
      {load.kind === 'failed' ? (
        <p className="bq-share-failure" role="alert">{failureText(load.failure, t)}</p>
      ) : load.kind === 'loading' ? (
        <p className="bq-share-notice">{t('share.loading')}</p>
      ) : load.kind === 'idle' ? (
        <p className="bq-share-empty">{t('share.empty')}</p>
      ) : reading ? (
        <ReadingPane node={node} media={media} t={t} />
      ) : tree === undefined ? (
        <p className="bq-share-empty">{t('share.empty')}</p>
      ) : (
        <ShareTree
          trees={load.trees}
          selected={tree.rootDocumentId}
          selectRoot={selectRoot}
          openNode={openNode}
          t={t}
        />
      )}
    </section>
  )
}

/**
 * Render whichever packaged node the reading pane holds.
 * @param props - the node state, the packaged media, and copy.
 * @returns the pane.
 */
function ReadingPane({ node, media, t }: {
  readonly node: ShareNodeState
  readonly media: ReadonlyMap<string, string>
  readonly t: SharePanelProps['t']
}): ReactNode {
  if (node.kind === 'transcript') return <TranscriptView view={node.view} media={media} t={t} />
  if (node.kind === 'document') {
    return <DocumentView path={node.path} text={node.text} quotes={node.quotes} hashDrift={node.hashDrift} t={t} />
  }
  if (node.kind === 'failed') return <p className="bq-share-failure" role="alert">{failureText(node.failure, t)}</p>
  return <p className="bq-share-empty">{t('share.empty')}</p>
}

/**
 * The copy one failure is reported with.
 * @param failure - the failure the registration published.
 * @param t - bound translate for this namespace.
 * @returns the sentence to show.
 */
function failureText(failure: ShareFailure, t: SharePanelProps['t']): string {
  return t('share.failure.load', { code: failure.code, message: failure.message })
}
