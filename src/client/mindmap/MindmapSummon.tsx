/**
 * The mindmap's summon action beside Settings at the sidebar foot.
 *
 * The sidebar owns the row and asks each action only for the column state, so this action decides
 * its own form: glyph plus words in the wide column, glyph only with an accessible name in the
 * collapsed rail. It owns no open state — the click asks the registration to write the store, the
 * same write the shortcut command performs.
 * @module src/client/mindmap/MindmapSummon
 */
import type { ReactNode } from 'react'
import { IconBranchOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { NS } from './locales.ts'

/** Actions the mindmap registration injects into the summon action. */
export interface MindmapSummonInjected {
  /** Summon the navigation overlay, or dismiss it when it is already open. */
  readonly summon: () => void
}

/** Composed props of the sidebar footer action. */
export type MindmapSummonProps =
  PropsRuntime<'sidebar.footer.action'>
  & InjectFace<MindmapSummonInjected>
  & PropsLocale<typeof NS>

/**
 * Render the summon action in the form the current column width allows.
 * @param props - the column state, the summon action, and copy.
 * @returns the trigger for the navigation overlay.
 */
export function MindmapSummon({ wide, summon, t }: MindmapSummonProps): ReactNode {
  const label = t('mindmap.summon')
  return (
    <button
      type="button"
      className="bq-mindmap-summon"
      data-wide={wide ? '' : undefined}
      // The collapsed rail shows the glyph alone, so the name has to be stated for assistive tech;
      // the wide column renders the same words as visible text.
      aria-label={wide ? undefined : label}
      onClick={summon}
    >
      <IconBranchOutlineRegular size={16} />
      {wide ? <span className="bq-mindmap-summon-label">{label}</span> : null}
    </button>
  )
}
