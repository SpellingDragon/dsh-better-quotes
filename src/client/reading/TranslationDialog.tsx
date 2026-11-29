/**
 * Translation dialog: target language, model, and one start gesture.
 *
 * The dialog is chrome only. Model groups arrive loaded by the reading panel, the chosen language and
 * model are its state, and the start callback performs the session work; the dialog never reads a
 * session or a model catalog itself.
 * @module src/client/reading/TranslationDialog
 */
import { useEffect, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { INTERACTION_NS } from '../locales.interaction.ts'
import type { TranslationLanguage, TranslationModelGroup } from './translation.ts'

/** Props of the translation dialog. */
export type TranslationDialogProps = PropsLocale<typeof INTERACTION_NS> & {
  /** Model groups as the Host catalog advertises them; undefined while loading. */
  readonly groups: readonly TranslationModelGroup[] | undefined
  /** Whether the catalog is still loading. */
  readonly loading: boolean
  /** Why the catalog could not be read. */
  readonly failure?: string | undefined
  /** Chosen target language. */
  readonly language: TranslationLanguage
  /** Chosen model as `JSON.stringify([provider, model])`. */
  readonly modelKey: string | undefined
  /** Whether a start request is in flight. */
  readonly busy: boolean
  /** Choose a target language. */
  readonly onLanguage: (language: TranslationLanguage) => void
  /** Choose a model by its serialized provider/model key. */
  readonly onModel: (key: string) => void
  /** Start translating. */
  readonly onStart: () => void
  /** Close without translating. */
  readonly onCancel: () => void
}

/**
 * Render the translation dialog.
 * @param props - model groups, the chosen language and model, start/cancel gestures, and copy.
 * @returns the modal dialog; loading, failure, and an empty catalog each replace the start control's
 * usable state instead of silently starting with no model.
 */
export function TranslationDialog({
  groups, loading, failure, language, modelKey, busy, onLanguage, onModel, onStart, onCancel, t,
}: TranslationDialogProps): ReactNode {
  const hasModels = groups !== undefined && groups.some(group => group.models.length > 0)
  const canStart = hasModels && modelKey !== undefined && !busy && !loading && failure === undefined

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown) }
  }, [onCancel])

  return (
    <div className="bq-translation-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <section
        className="bq-translation-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t('translation.title')}
        data-bq-translation-dialog=""
      >
        <header className="bq-translation-head">
          <span>{t('translation.title')}</span>
          <button type="button" className="bq-reading-button" onClick={onCancel} aria-label={t('translation.cancel')}>×</button>
        </header>
        <label className="bq-translation-field">
          <span>{t('translation.language')}</span>
          <select value={language} onChange={(event) => { onLanguage(event.target.value === 'en' ? 'en' : 'zh') }}>
            <option value="zh">{t('translation.language.zh')}</option>
            <option value="en">{t('translation.language.en')}</option>
          </select>
        </label>
        <label className="bq-translation-field">
          <span>{t('translation.model')}</span>
          <select
            value={modelKey ?? ''}
            disabled={loading || !hasModels}
            onChange={(event) => { onModel(event.target.value) }}
          >
            {modelKey === undefined && <option value="">{loading ? t('translation.loading') : t('translation.noModels')}</option>}
            {(groups ?? []).map(group => (
              <optgroup key={group.id} label={group.name}>
                {group.models.map(model => (
                  <option key={`${group.id}\u0000${model.id}`} value={JSON.stringify([group.id, model.id])}>
                    {model.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {failure !== undefined && <span className="bq-translation-failure" role="alert">{failure}</span>}
        <div className="bq-translation-actions">
          <button type="button" className="bq-reading-button" onClick={onCancel}>{t('translation.cancel')}</button>
          <button
            type="button"
            className="bq-reading-button bq-translation-start"
            disabled={!canStart}
            onClick={onStart}
          >
            {busy ? t('translation.creating') : t('translation.start')}
          </button>
        </div>
      </section>
    </div>
  )
}
