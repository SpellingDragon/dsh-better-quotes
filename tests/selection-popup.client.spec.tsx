// @vitest-environment jsdom
/** The fragment-quote popup: drafts, gestures, progress, and failure. */
import { useState, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { SelectionPopup, type SelectionPopupProps } from '../src/client/selection/SelectionPopup.tsx'
import { translate } from './interaction-fixture.client.ts'

afterEach(() => { cleanup() })

function mount(overrides: Partial<SelectionPopupProps> = {}) {
  const props = {
    quote: 'alpha beta',
    question: '',
    pending: false,
    failure: undefined,
    onQuestion: vi.fn(),
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
    t: translate,
    ...overrides,
  } as SelectionPopupProps
  return { ...render(<SelectionPopup {...props} />), props }
}

/** A popup that keeps the drafts and reports a rejected confirm, as the reading panel wires it. */
function FailingPopup({ reason }: { readonly reason: string }): ReactNode {
  const [question, setQuestion] = useState('why this fragment?')
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const [pending, setPending] = useState(false)
  return (
    <SelectionPopup
      quote="alpha beta"
      question={question}
      pending={pending}
      failure={failure}
      onQuestion={setQuestion}
      onCancel={() => { setQuestion('') }}
      onConfirm={() => {
        setPending(true)
        void Promise.reject(new Error(reason)).catch((cause: unknown) => {
          setPending(false)
          setFailure(cause instanceof Error ? cause.message : String(cause))
        })
      }}
      t={translate}
    />
  )
}

describe('SelectionPopup', () => {
  it('shows the fragment quote and an optional question input', () => {
    const ui = mount()

    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('alpha beta')
    expect(ui.getByLabelText(interactionZh['selection.questionLabel'])).toBeDefined()
    expect(ui.getByRole('button', { name: interactionZh['selection.confirm'] })).toBeDefined()
  })

  it('keeps the quote and question and reports a failure when confirm fails', async () => {
    const ui = render(<FailingPopup reason="gateway/unavailable" />)

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))

    await waitFor(() => {
      expect(ui.getByRole('alert').textContent).toContain('gateway/unavailable')
    })
    expect(ui.getByLabelText(interactionZh['selection.quote']).textContent).toBe('alpha beta')
    expect((ui.getByLabelText(interactionZh['selection.questionLabel']) as HTMLInputElement).value).toBe('why this fragment?')
  })

  it('confirms a quote fork with an empty question', () => {
    const ui = mount()

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.confirm'] }))

    expect(ui.props.onConfirm).toHaveBeenCalledOnce()
    expect((ui.getByLabelText(interactionZh['selection.questionLabel']) as HTMLInputElement).value).toBe('')
  })

  it('clears the selection on cancel without creating a quote fork', () => {
    const ui = mount()

    fireEvent.click(ui.getByRole('button', { name: interactionZh['selection.cancel'] }))

    expect(ui.props.onCancel).toHaveBeenCalledOnce()
    expect(ui.props.onConfirm).not.toHaveBeenCalled()
  })
})
