// @vitest-environment jsdom
/**
 * The mindmap's open-analysis action: the frozen command line it dispatches and what it reports
 * when the dispatch does not open a session.
 *
 * The button is driven with the real dispatch face over a scripted session borrow, so these cases
 * cover the gesture a user performs rather than the button's internals.
 */
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { AnalysisButton, type AnalysisButtonProps } from '../src/client/mindmap/AnalysisButton.tsx'
import { zh } from '../src/client/mindmap/locales.ts'
import { createOpenAnalysis, type OpenAnalysisDeps } from '../src/client/mindmap/open-analysis.ts'
import { RootDocumentId } from '../src/lineage/types.ts'
import { LINEAGE_ANALYZE_COMMAND } from '../src/lineage/transport.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => {
  const Button = ({ children, onClick, disabled, icon, 'aria-label': ariaLabel }: {
    children?: ReactNode
    onClick?: () => void
    disabled?: boolean
    icon?: ReactNode
    'aria-label'?: string
  }) => <button type="button" onClick={onClick} disabled={disabled} aria-label={ariaLabel}>{icon}{children}</button>
  return { Button }
})

afterEach(cleanup)

const ROOT_PATH = '/docs/notes.md'
const ROOT = RootDocumentId(ROOT_PATH)
const SESSION = SessionId('session-1')

const translate = ((key: string, params?: Record<string, unknown>) => {
  let text = (zh as Readonly<Record<string, string>>)[key] ?? key
  for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, String(value))
  return text
}) as AnalysisButtonProps['t']

function mount(options: {
  readonly matched?: boolean
  readonly commandError?: { readonly code: string; readonly message: string }
} = {}) {
  const command = vi.fn(async () => options.commandError === undefined
    ? { ok: true as const, value: { matched: options.matched ?? true } }
    : { ok: false as const, error: options.commandError })
  const using = vi.fn(async (
    _target: SessionId,
    _retain: unknown,
    operation: (reference: unknown) => Promise<unknown>,
  ) => operation({ ready: Promise.resolve({}), binding: { session: { command } } }))
  const deps: OpenAnalysisDeps = {
    resolveSessionId: () => SESSION,
    using: using as never,
  }
  const props: AnalysisButtonProps = { rootDocumentId: ROOT, openAnalysis: createOpenAnalysis(deps), t: translate }
  return { ...render(<AnalysisButton {...props} />), command, using }
}

describe('AnalysisButton', () => {
  it('dispatches the frozen lineage-analyze command when the open analysis button is clicked', async () => {
    const ui = mount()

    fireEvent.click(ui.getByRole('button', { name: zh['mindmap.analysis.open'] }))

    await waitFor(() => { expect(ui.getByRole('status')).toBeTruthy() })
    expect(ui.using).toHaveBeenCalledWith(SESSION, { source: 'betterQuotes' }, expect.any(Function))
    expect(ui.command).toHaveBeenCalledOnce()
    expect(ui.command).toHaveBeenCalledWith(`/${LINEAGE_ANALYZE_COMMAND} ${ROOT_PATH}`)
    expect(ui.getByRole('status').textContent).toBe(zh['mindmap.analysis.started'])
    expect(ui.queryByRole('alert')).toBeNull()
  })

  it('shows a visible failure when the analyze command does not match', async () => {
    const ui = mount({ matched: false })

    fireEvent.click(ui.getByRole('button', { name: zh['mindmap.analysis.open'] }))

    await waitFor(() => { expect(ui.getByRole('alert')).toBeTruthy() })
    expect(ui.getByRole('alert').textContent).toBe(
      zh['mindmap.analysis.unmatched'].replace('{command}', `/${LINEAGE_ANALYZE_COMMAND}`),
    )
    expect(ui.queryByRole('status')).toBeNull()
  })

  it('reports a Remote failure instead of an opened session', async () => {
    const ui = mount({ commandError: { code: 'gateway/offline', message: 'host unreachable' } })

    fireEvent.click(ui.getByRole('button', { name: zh['mindmap.analysis.open'] }))

    await waitFor(() => { expect(ui.getByRole('alert')).toBeTruthy() })
    expect(ui.getByRole('alert').textContent).toBe(zh['mindmap.analysis.failed']
      .replace('{code}', 'gateway/offline')
      .replace('{message}', 'host unreachable'))
  })

  it('labels the open analysis button from the locale dictionary', () => {
    const ui = mount()

    expect(ui.getByRole('button', { name: zh['mindmap.analysis.open'] }).textContent).toBe(zh['mindmap.analysis.open'])
  })
})
