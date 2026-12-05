/**
 * The mindmap header's share action: state the export's scope, then download it — or nothing.
 *
 * The confirmation is not ceremony: the package carries every tree, transcript, and document, so the counts
 * the dialog states are what leaves the machine. A cancelled confirmation downloads nothing.
 * @module src/client/share/ShareButton
 */
import { useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { downloadSharePackage } from './download.ts'
import type { NS } from './locales.ts'

/** How much the export will carry, as the forest currently stands. */
export interface ShareScope {
  /** Root documents, i.e. lineage trees. */
  readonly trees: number
  /** Indexed sessions, whose transcripts travel with the package. */
  readonly sessions: number
  /** Root documents whose text travels with the package. */
  readonly documents: number
}

/** What the share action renders. */
export interface ShareButtonProps {
  /** The scope the confirmation states. */
  readonly scope: ShareScope
  readonly t: TranslateNS<typeof NS>
}

/**
 * Render the share action and its confirmation.
 * @param props - the export scope and copy.
 * @returns the action, plus the confirmation while it is open.
 */
export function ShareButton({ scope, t }: ShareButtonProps): ReactNode {
  const [confirming, setConfirming] = useState(false)
  return (
    <>
      <Button variant="ghost" size="sm" aria-label={t('share.button.title')} onClick={() => { setConfirming(true) }}>
        {t('share.button.label')}
      </Button>
      {confirming ? (
        <div className="bq-share-confirm" role="dialog" aria-label={t('share.button.title')}>
          <p>{t('share.button.scope', { trees: scope.trees, sessions: scope.sessions, documents: scope.documents })}</p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setConfirming(false)
              downloadSharePackage()
            }}
          >
            {t('share.button.confirm')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => { setConfirming(false) }}>{t('share.button.cancel')}</Button>
        </div>
      ) : null}
    </>
  )
}
