/**
 * Discussion split: the relationship tree and the focused fragment's child discussion, one tab each.
 *
 * The document stays in the left column; this pane only fills the reading view's internal right split, so
 * entering a discussion never leaves the reading view. The discussion is a real dsh Conversation: the
 * pane seats a session-scoped child slot and binds it with a `SessionProvider` to the reference the apply
 * world retained, and the child renders the shared `conversation.content` factory in its `embedded`
 * variant. Nothing here builds a transcript or a composer of its own.
 *
 * Two chrome details come from the framework, not from this module: the `SessionProvider` seat exists
 * because the reading panel declares a session-scoped child, and `renderFactorySlot` reaches the child
 * because the renderer binds it into every entry it creates.
 *
 * The banner above the transcript is this module's own: the embedded factory carries no session header,
 * so the fragment the discussion is about is pinned here instead.
 * @module src/client/reading/DiscussionPane
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type {
  PropsLocale,
  PropsRenderFactories,
  PropsRenderSlots,
  PropsRuntime,
  SessionProviderComponent,
} from '@deepseek-ai/dsh-client-ui-slots'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { INTERACTION_NS } from '../locales.interaction.ts'
import type { LineageTreeNode, LineageTreeUnavailable } from '../panel/lineage-tree.ts'
import { LineagePanel } from '../panel/LineagePanel.tsx'
import { SourcePin, type SourcePinInjected } from '../selection/SourcePin.tsx'
import type { ReadingDiscussion } from './discussion.ts'

/** Session-scoped child slot the reading panel declares for its embedded discussion. */
export const DISCUSSION_SLOT = 'better-quotes.reading.discussion'

/**
 * Session-scoped seat for the fragment selection observer beside an embedded translation. The embedded
 * Conversation does not render the composer's overlay list, so the translation page carries the same
 * observer here; it measures selections against the bound translation session and creates its fork.
 */
export const TRANSLATION_SELECTION_SLOT = 'better-quotes.reading.translation-selection'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** One embedded child discussion inside the reading view's right split. */
    'better-quotes.reading.discussion': { kind: 'single'; scope: 'session' }
    /** The fragment selection observer for an embedded translation. */
    'better-quotes.reading.translation-selection': { kind: 'single'; scope: 'session' }
  }
}

/** Which page of the right split is showing. */
type DetailTab = 'tree' | 'discussion'

/** Props of the discussion split; every value is derived or supplied by the reading panel. */
export type DiscussionPaneProps = PropsLocale<typeof INTERACTION_NS> & {
  /** Relationship rows in depth order. */
  readonly nodes: readonly LineageTreeNode[]
  /** Why the model derived no chain, when it did not. */
  readonly unavailable?: LineageTreeUnavailable | undefined
  /** Whether a parent node is available to go back to. */
  readonly backAvailable: boolean
  /** Why the lineage bridge could not be read; replaces the tree. */
  readonly failure?: string | undefined
  /** Copy for an empty tree with no failure, e.g. before a document is open. */
  readonly placeholder?: string | undefined
  /** Fragment the reader focused, whose discussion is embedded. */
  readonly focusedQuote?: string | undefined
  /** The embedded discussion; absent while no fragment or child is focused. */
  readonly discussion: ReadingDiscussion | undefined
  /** Whether the embedded discussion is the translation node, so its page is named as a translation. */
  readonly translationActive?: boolean | undefined
  /** The source pin's read model and gestures, rendered above the embedded transcript. */
  readonly pin: SourcePinInjected
  readonly onJump: (node: LineageTreeNode) => void
  readonly onLocate: (node: LineageTreeNode) => void
  readonly onBack: () => void
  readonly onDiscuss: (node: LineageTreeNode) => void
  readonly onSummonMindmap: () => void
  /** Framework seat binding the child slot to one session reference. */
  readonly SessionProvider: SessionProviderComponent
  /** Framework dispatch of the declared child slot. */
  readonly renderSlot: PropsRenderSlots<typeof DISCUSSION_SLOT>['renderSlot']
  /** Framework dispatch of the translation selection seat. */
  readonly renderSelection: PropsRenderSlots<typeof TRANSLATION_SELECTION_SLOT>['renderSlot']
}

/**
 * Render the reading view's right split.
 * @param props - relationship rows, the embedded discussion, the child-slot seat, gestures, and copy.
 * @returns the split; the discussion page reports an empty state instead of an error when nothing is
 * focused.
 */
export function DiscussionPane({
  nodes, unavailable, backAvailable, failure, placeholder, focusedQuote, discussion, translationActive, pin, onJump,
  onLocate, onBack, onDiscuss, onSummonMindmap, SessionProvider, renderSlot, renderSelection, t,
}: DiscussionPaneProps): ReactNode {
  const [tab, setTab] = useState<DetailTab>('tree')
  const lastDiscussion = useRef<string | undefined>(undefined)

  // A discussion started elsewhere (a marginalia mark or a focused fragment) is a request to show it,
  // so a new child moves the split to its page. Re-renders of the same child leave the reader's choice.
  useEffect(() => {
    const next = discussion?.childSessionId
    if (next === undefined || next === lastDiscussion.current) return
    lastDiscussion.current = next
    setTab('discussion')
  }, [discussion])

  const treeTabId = 'bq-lineage-tab-tree'
  const discussionTabId = 'bq-lineage-tab-discussion'
  const treePanelId = 'bq-lineage-panel-tree'
  const discussionPanelId = 'bq-lineage-panel-discussion'
  return (
    <div className="bq-reading-detail" data-bq-reading-detail="">
      <div className="bq-lineage-tabs" role="tablist" aria-label={t('lineage.title')}>
        <button
          type="button"
          role="tab"
          id={treeTabId}
          className="bq-lineage-tab"
          aria-selected={tab === 'tree'}
          aria-controls={treePanelId}
          onClick={() => { setTab('tree') }}
        >
          {t('lineage.treeTab')}
        </button>
        <button
          type="button"
          role="tab"
          id={discussionTabId}
          className="bq-lineage-tab"
          aria-selected={tab === 'discussion'}
          aria-controls={discussionPanelId}
          onClick={() => { setTab('discussion') }}
        >
          {t(translationActive === true ? 'translation.tab' : 'lineage.discussionTab')}
        </button>
      </div>
      {/* The tree stays mounted while the discussion page shows: a reader's expand state survives the
          round trip, and only the visible page is exposed to assistive technology. */}
      <div
        id={treePanelId}
        role="tabpanel"
        aria-labelledby={treeTabId}
        className="bq-lineage-page"
        hidden={tab !== 'tree'}
      >
        <LineagePanel
          nodes={nodes}
          unavailable={unavailable}
          backAvailable={backAvailable}
          focusedQuote={focusedQuote}
          onJump={onJump}
          onLocate={onLocate}
          onDiscuss={(node) => { setTab('discussion'); onDiscuss(node) }}
          onBack={onBack}
          onSummonMindmap={onSummonMindmap}
          failure={failure}
          placeholder={placeholder}
          t={t}
        />
      </div>
      {tab === 'discussion' && (
        <section
          id={discussionPanelId}
          role="tabpanel"
          aria-labelledby={discussionTabId}
          className="bq-discussion"
          data-bq-discussion=""
          aria-label={t('discussion.title')}
        >
          {discussion === undefined
            ? <span className="bq-lineage-empty" data-bq-discussion-empty="">{t('discussion.empty')}</span>
            : (
              <SessionProvider session={discussion.reference}>
                <SourcePin variant="banner" sessionId={discussion.childSessionId} {...pin} t={t} />
                {renderSlot(DISCUSSION_SLOT, {})}
                {translationActive === true && renderSelection(TRANSLATION_SELECTION_SLOT, {})}
              </SessionProvider>
            )}
        </section>
      )}
    </div>
  )
}

/** Props of the embedded discussion entry: the session scope it is bound to, plus the factory dispatch. */
export type EmbeddedDiscussionProps =
  & PropsRuntime<typeof DISCUSSION_SLOT>
  & PropsRenderFactories

/** Fixed View selection of an embedded discussion: the quote-fork child's Chat, never a replacement. */
export function FixedChatView(props: ConversationViewsProps): ReactNode {
  return <>{props.renderSlot('conversation.session', { view: 'chat' })}</>
}

/**
 * Render the embedded discussion through the shared Conversation content factory.
 * @param props - the bound session's standard hooks and the factory dispatch seat.
 * @returns the embedded Conversation occurrence.
 */
export function EmbeddedDiscussion({ useSession, useConversation, renderFactorySlot }: EmbeddedDiscussionProps): ReactNode {
  const session = useSession(value => value)
  const conversation = useConversation(value => value)
  const active = conversation.activeTargets.size > 0
    || (!session.blank && !session.awaitingFirstTurn)
    || session.running
  const phase = session.openState === 'loading' ? 'settling' : active ? 'active' : 'hero'
  return (
    <div className="bq-discussion-body" data-bq-discussion-body="">
      {renderFactorySlot(
        'conversation.content',
        { variant: 'embedded', phase, hero: false },
        { slots: { views: FixedChatView } },
      )}
    </div>
  )
}
