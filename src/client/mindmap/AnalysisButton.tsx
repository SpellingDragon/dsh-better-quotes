/**
 * The mindmap header's "open analysis" action and the outcome it reports.
 *
 * The button owns one thing beyond the gesture: what the gesture settled into. A dispatch that the
 * Host never matched, a Remote failure, and a missing session identity are all stated here — none of
 * them may pass as an opened session.
 * @module src/client/mindmap/AnalysisButton
 */
import { useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { RootDocumentId } from '../../lineage/types.ts'
import { LINEAGE_ANALYZE_COMMAND } from '../../lineage/transport.ts'
import type { NS } from './locales.ts'
import type { OpenAnalysisOutcome } from './open-analysis.ts'

/** What the button settled into since its last click. */
type AnalysisState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'running' }
  | { readonly kind: 'started' }
  | { readonly kind: 'problem'; readonly message: string }

/** What the analysis action renders and reports. */
export interface AnalysisButtonProps {
  /** Tree the analysis session would cover; undefined while no forest offers one. */
  readonly rootDocumentId: RootDocumentId | undefined
  /**
   * Open an analysis session for one tree.
   * @param rootDocumentId - tree key the analysis session receives.
   * @returns what the dispatch settled into.
   */
  readonly openAnalysis: (rootDocumentId: RootDocumentId) => Promise<OpenAnalysisOutcome>
  readonly t: TranslateNS<typeof NS>
}

/**
 * Render the open-analysis action with its visible outcome.
 * @param props - the current tree, the dispatch callback, and copy.
 * @returns the action and, when it settled on one, its outcome.
 */
export function AnalysisButton({ rootDocumentId, openAnalysis, t }: AnalysisButtonProps): ReactNode {
  const [state, setState] = useState<AnalysisState>({ kind: 'idle' })

  const run = (): void => {
    if (rootDocumentId === undefined) return
    setState({ kind: 'running' })
    void openAnalysis(rootDocumentId).then(
      outcome => { setState(outcomeState(outcome, t)) },
      // An assembly fault rejects instead of returning an outcome; an unknown result must not leave
      // the action reading as merely un-pressed.
      (cause: unknown) => {
        setState({ kind: 'problem', message: t('mindmap.analysis.failed', { code: 'command-failed', message: messageOf(cause) }) })
      },
    )
  }

  return (
    <div className="bq-mindmap-analysis">
      <Button
        variant="outline"
        size="sm"
        disabled={rootDocumentId === undefined || state.kind === 'running'}
        onClick={run}
      >
        {t('mindmap.analysis.open')}
      </Button>
      {state.kind === 'problem' ? <p className="bq-mindmap-failure" role="alert">{state.message}</p> : null}
      {state.kind === 'started' ? <p className="bq-mindmap-status" role="status">{t('mindmap.analysis.started')}</p> : null}
    </div>
  )
}

function outcomeState(outcome: OpenAnalysisOutcome, t: TranslateNS<typeof NS>): AnalysisState {
  switch (outcome.kind) {
    case 'dispatched': return { kind: 'started' }
    case 'unavailable': return { kind: 'problem', message: t('mindmap.analysis.unavailable') }
    case 'unmatched': return { kind: 'problem', message: t('mindmap.analysis.unmatched', { command: `/${LINEAGE_ANALYZE_COMMAND}` }) }
    case 'failed': return {
      kind: 'problem',
      message: t('mindmap.analysis.failed', { code: outcome.failure.code, message: outcome.failure.message }),
    }
  }
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}
