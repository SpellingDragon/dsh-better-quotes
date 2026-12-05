/**
 * Dispatch the frozen analyze command that opens an analysis session for one lineage tree.
 *
 * The client half of the analysis hand-off is only this dispatch: the Host owns the command handler,
 * the lineage snapshot attachment, and the read-only tools (01-data). The command line is built from
 * the frozen constant, so a rename on either side cannot drift into a literal here.
 * @module src/client/mindmap/open-analysis
 */
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RootDocumentId } from '../../lineage/types.ts'
import { LINEAGE_ANALYZE_COMMAND } from '../../lineage/transport.ts'

/** One dispatch failure, kept with its own code so a Remote failure differs from an unmatched line. */
export interface OpenAnalysisFailure {
  readonly code: string
  readonly message: string
}

/**
 * One command line's admission result, as the session face reports it: the matched flag, or the
 * Remote failure that answered instead.
 */
type CommandAdmission =
  | { readonly ok: true; readonly value: { readonly matched: boolean } }
  | { readonly ok: false; readonly error: OpenAnalysisFailure }

/** What one open-analysis gesture settled into; every non-dispatched outcome is reported to the user. */
export type OpenAnalysisOutcome =
  | { readonly kind: 'dispatched' }
  /** No session identity is available to run the command in; nothing was dispatched. */
  | { readonly kind: 'unavailable' }
  /** The session ran no command for this line: the Host never registered it. */
  | { readonly kind: 'unmatched' }
  | { readonly kind: 'failed'; readonly failure: OpenAnalysisFailure }

/** What the dispatch needs from the apply world: one session lookup and one scoped borrow. */
export interface OpenAnalysisDeps {
  /** Session to run the command in; absent while no session identity is available. */
  readonly resolveSessionId: () => SessionId | undefined
  /** Scoped session borrow, normally `ctx.sessions.using` bound to its service. */
  readonly using: ISessions['using']
}

/**
 * The command line one tree's analysis session is opened with.
 * @param rootDocumentId - tree key the analysis session receives.
 * @returns `/lineage-analyze <rootDocumentId>`.
 */
function analysisCommandLine(rootDocumentId: RootDocumentId): string {
  return `/${LINEAGE_ANALYZE_COMMAND} ${String(rootDocumentId)}`
}

/**
 * Build the open-analysis face the mindmap panel calls.
 *
 * The session is borrowed only for the dispatch, so the gesture never changes the central panel:
 * entering the analysis session is the Host's business, not this one's.
 * @param deps - session lookup and scoped borrow.
 * @returns a dispatcher reporting what the gesture settled into.
 */
export function createOpenAnalysis(deps: OpenAnalysisDeps): (rootDocumentId: RootDocumentId) => Promise<OpenAnalysisOutcome> {
  return async (rootDocumentId) => {
    const sessionId = deps.resolveSessionId()
    if (sessionId === undefined) return { kind: 'unavailable' }
    const line = analysisCommandLine(rootDocumentId)
    let result: CommandAdmission
    try {
      result = await deps.using(sessionId, { source: 'betterQuotes' }, async (reference) => {
        await reference.ready
        return reference.binding.session.command(line)
      })
    } catch (cause) {
      // An assembly fault rejects instead of folding into the result, and an unknown outcome must not
      // pass as a dispatched command.
      return { kind: 'failed', failure: { code: 'command-failed', message: messageOf(cause) } }
    }
    if (!result.ok) return { kind: 'failed', failure: { code: result.error.code, message: result.error.message } }
    return result.value.matched ? { kind: 'dispatched' } : { kind: 'unmatched' }
  }
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}
