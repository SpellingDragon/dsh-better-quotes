// @vitest-environment jsdom
/**
 * The mindmap's summon action at the sidebar foot.
 *
 * The sidebar asks each footer action only for the column width, so these cases cover the two forms
 * it must render from that one fact: glyph plus words in the wide column, glyph alone with an
 * accessible name in the collapsed rail. The action writes no state of its own — the click hands the
 * request to the inject face, which the registration spec drives against the real store.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { MindmapSummon, type MindmapSummonProps } from '../src/client/mindmap/MindmapSummon.tsx'
import { zh } from '../src/client/mindmap/locales.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({ IconBranchOutlineRegular: () => null }))

afterEach(cleanup)

const translate = ((key: string) => (zh as Readonly<Record<string, string>>)[key] ?? key) as MindmapSummonProps['t']

/**
 * Mount the action in one column width.
 * @param wide - whether the sidebar renders wide content.
 * @returns the render result and the summon spy.
 */
function mount(wide: boolean) {
  const summon = vi.fn()
  const props = { wide, summon, t: translate } as MindmapSummonProps
  return { ...render(<MindmapSummon {...props} />), summon }
}

describe('MindmapSummon', () => {
  it('summons the mindmap overlay from the sidebar footer action', () => {
    const ui = mount(true)

    expect(ui.getByText(zh['mindmap.summon'])).toBeTruthy()
    fireEvent.click(ui.getByRole('button', { name: zh['mindmap.summon'] }))

    expect(ui.summon).toHaveBeenCalledOnce()
  })

  it('renders an icon only summon action with an accessible name in the collapsed rail', () => {
    const ui = mount(false)

    // The rail is 56px wide: no words are rendered, so the name has to be stated.
    expect(ui.queryByText(zh['mindmap.summon'])).toBeNull()
    expect(ui.getByRole('button', { name: zh['mindmap.summon'] })).toBeTruthy()
    fireEvent.click(ui.getByRole('button', { name: zh['mindmap.summon'] }))

    expect(ui.summon).toHaveBeenCalledOnce()
  })
})
