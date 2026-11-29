/**
 * The reading view's chrome: a title row naming the document, and one tool row holding every control.
 *
 * The title row carries the back button, the document title, the language-layer switch, and the overflow
 * menu; the tool row carries the controls the document supplies (the PDF pager, zoom, and text layer)
 * beside the translation's own language, model, activity, progress, and pause entries. Both language
 * layers render this one structure, so switching layers moves no control and adds no second overflow
 * menu.
 *
 * The address input lives inside that menu only, so a reader who is already reading sees a title instead
 * of a path field; the entries the two-row header used to show always — open, browse, back — stay one
 * gesture away, and an empty submit still opens the native picker rather than doing nothing.
 *
 * The component is chrome and nothing else: it renders no measured body, so the projection a fragment
 * anchor is captured over never contains a title, a page number, or menu copy. The menu's open state,
 * the address draft, and the copy report are its own; the document it names, the layer it shows, and the
 * load it starts arrive as callbacks, because those belong to the panel that owns the document.
 * @module src/client/reading/ReadingHeader
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { INTERACTION_NS } from '../locales.interaction.ts'

/** Which language layer the reading body shows; the switch in the title row is the only mode control. */
export type ReadingLayer = 'original' | 'translation'

/** How far the document's translation got: the one standing both language layers report. */
export interface ReadingTranslationStatus {
  /** Units already translated. */
  readonly ready: number
  /** Units the translation plans. */
  readonly total: number
  /** Whether every unit is translated. */
  readonly complete: boolean
  /** Units the queue gave up on, as the index records them; absent when none failed. */
  readonly failed?: number | undefined
  /** Whether the queue stands paused; absent while it runs. */
  readonly paused?: boolean | undefined
  /** Why the latest batch failed, in the reader's words; absent when nothing failed. */
  readonly failureReason?: string | undefined
}

/** What the translation layer adds to the tool row. */
export interface ReadingTranslationTools {
  /** Language the translation renders into. */
  readonly languageLabel: string
  /** Whether auto-fill is paused; the toggle offers the other state. */
  readonly paused: boolean
  /** Toggle auto-fill between running and paused. */
  readonly onTogglePause?: (() => void) | undefined
  /** Models the engine session may run, in catalog order; omitted while the catalog loads. */
  readonly models?: readonly { readonly key: string; readonly label: string }[] | undefined
  /** Route the engine session records, as `JSON.stringify([provider, model])`. */
  readonly modelKey?: string | undefined
  /** Switch the engine session's model; the next batch uses it. */
  readonly onSelectModel?: ((key: string) => void) | undefined
  /** Accessibility name of the model select. */
  readonly modelLabel?: string | undefined
  /**
   * Copy saying that a model the reader just chose applies to the next batch; shown beside the select
   * until the route the index records is the chosen one.
   */
  readonly modelNote?: string | undefined
  /**
   * Waiting and failure report: how many batches are out, how long the last answer took, and whether
   * the queue is paused, plus the retry control for paragraphs it gave up on.
   */
  readonly activity?: {
    readonly label: string
    readonly failedLabel?: string | undefined
    readonly failedTitle?: string | undefined
    readonly retryLabel?: string | undefined
    readonly onRetry?: (() => void) | undefined
    readonly retryDisabled?: boolean | undefined
  } | undefined
}

/** Props of the reading header. */
export type ReadingHeaderProps = PropsLocale<typeof INTERACTION_NS> & {
  /** Visible document title; a blank one means no document is open and the view's own name is shown. */
  readonly title: string
  /** Address the open document was read from; the full spelling is a tooltip and the menu's address. */
  readonly addressText?: string | undefined
  /** Controls the document supplies — the PDF pager, page count, and zoom — rendered in the tool row. */
  readonly pdfControls?: ReactNode | undefined
  /** Address an entry asked for; the menu opens with it filled in, including an empty one. */
  readonly seed?: string | undefined
  /** Identity of the seed request, so the same text asked twice still opens the menu again. */
  readonly seedKey?: number | undefined
  /** Open an address the reader typed into the menu. */
  readonly onOpen: (address: string) => void
  /** Open the shell's native file picker. */
  readonly onBrowse: () => void
  /** Return the center column to the conversation. */
  readonly onBack: () => void
  /** Layer the body shows; the segmented switch is the only mode control. */
  readonly layer: ReadingLayer
  /**
   * Switch the layer. The view decides what the translation layer means: it opens the translation the
   * document already has, or asks for one through the dialog when it has none.
   */
  readonly onLayerSwitch: (layer: ReadingLayer) => void
  /**
   * Whether the document has a translation to open. The switch fires either way — a document without one
   * asks for it — so this only names what the gesture will do.
   */
  readonly translationExists: boolean
  /** The translation's standing, shown on both layers; omitted while the document has no translation. */
  readonly status?: ReadingTranslationStatus | undefined
  /** Tools the translation layer adds to the tool row; omitted on the original layer. */
  readonly translation?: ReadingTranslationTools | undefined
  /** Copy the document's full address; a rejection is reported, never claimed as a copy. */
  readonly onCopyPath: (address: string) => Promise<void>
}

/** What the last clipboard write reported, once one has finished since the menu opened. */
type CopyReport = 'copied' | 'failed'

/**
 * Render the reading header.
 * @param props - the document's title and address, the document's own controls, the layer the body shows
 * and how to switch it, the translation's standing and tools, the entries' callbacks, a pending address
 * seed, and copy.
 * @returns the title row and, when a control belongs in it, the tool row; the address input exists only
 * while the overflow menu is open.
 */
export function ReadingHeader({
  title, addressText, pdfControls, seed, seedKey, onOpen, onBrowse, onBack, onCopyPath,
  layer, onLayerSwitch, translationExists, status, translation, t,
}: ReadingHeaderProps): ReactNode {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [report, setReport] = useState<CopyReport | undefined>(undefined)
  const overflowRef = useRef<HTMLDivElement | null>(null)
  const moreRef = useRef<HTMLButtonElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const consumedSeed = useRef<string | number | undefined>(undefined)
  // The segmented switch is one control: an arrow key is the same gesture as clicking the other half, and
  // focus follows so a reader can flip back and forth without leaving the keyboard.
  const layerButtons = useRef<Partial<Record<ReadingLayer, HTMLButtonElement | null>>>({})
  // A blank address names no document, so it is neither a tooltip nor something the menu may copy.
  const fullAddress = addressText === undefined || addressText.trim() === '' ? undefined : addressText

  /** Close the menu and drop the report a previous clipboard write left in it. */
  const dismiss = (): void => {
    setOpen(false)
    setReport(undefined)
  }

  // An entry that names content (a command, an attachment) arrives as a seed: the menu opens on it,
  // including an empty seed from the URL command. The request identity, not the text, decides whether
  // this is a new ask, so the same empty seed asked twice still opens the menu.
  const seedIdentity = seedKey ?? seed
  useEffect(() => {
    if (seed === undefined || consumedSeed.current === seedIdentity) return
    consumedSeed.current = seedIdentity
    setDraft(seed)
    setOpen(true)
  }, [seed, seedIdentity])

  // The menu is a keyboard surface: focus lands in the address input the moment it opens.
  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  // A menu left open covers the document, so Escape and a click outside both close it. Escape hands
  // focus back to the button that opened it, which is where the reader's next gesture comes from.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpen(false)
      setReport(undefined)
      moreRef.current?.focus()
    }
    const onMouseDown = (event: MouseEvent): void => {
      const wrapper = overflowRef.current
      if (wrapper !== null && event.target instanceof Node && wrapper.contains(event.target)) return
      setOpen(false)
      setReport(undefined)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onMouseDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onMouseDown)
    }
  }, [open])

  /** Open what the reader submitted; an empty submit is the native picker, as it always was. */
  const submit = (): void => {
    // A typed address opens directly; an empty submit opens the native file picker instead of doing
    // nothing, so the primary control always responds with a Finder-style dialog.
    const address = draft.trim()
    dismiss()
    if (address === '') { onBrowse(); return }
    onOpen(address)
  }

  /** Copy the full address and report what the clipboard actually did. */
  const copyPath = (): void => {
    if (fullAddress === undefined) return
    setReport(undefined)
    void onCopyPath(fullAddress).then(
      () => { setReport('copied') },
      () => { setReport('failed') },
    )
  }

  /** Move to the other layer from the keyboard, taking focus with the choice. */
  const onSwitchKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const next: ReadingLayer = event.key === 'ArrowLeft' ? 'original' : 'translation'
    onLayerSwitch(next)
    layerButtons.current[next]?.focus()
  }

  // The tool row exists only when a control belongs in it: a text document on the original layer with no
  // translation has nothing to put there, and an empty row would push the body down for nothing.
  const tools = pdfControls !== undefined || status !== undefined
    || (layer === 'translation' && translation !== undefined)
  const activity = translation?.activity
  // The original layer names the layer its standing belongs to; the translation layer's chip sits beside
  // that layer's own progress, so it only counts.
  const standing = status === undefined || layer !== 'original' ? undefined : standingLabel(status, t)
  // A blank title is how the view says no document is open. A layer switch over no document would be a
  // control with nothing to switch, so it appears once a document is named.
  const named = title.trim() !== ''

  return (
    <header
      className={[
        'bq-reading-header',
        pdfControls === undefined ? undefined : 'bq-reading-header-pdf',
        layer === 'translation' ? 'bq-reading-header-variant' : undefined,
      ].filter(part => part !== undefined).join(' ')}
      data-bq-reading-header=""
    >
      <div className="bq-reading-title-row" data-bq-reading-title-row="">
        <button
          type="button"
          className="bq-reading-button bq-reading-back"
          onClick={onBack}
          aria-label={t('reading.back')}
          title={t('reading.back')}
        >
          ←
        </button>
        <span className="bq-reading-title" title={fullAddress}>
          {title.trim() === '' ? t('reading.title') : title}
        </span>
        {/* The layer switch replaces the mode controls the two headers used to carry: one gesture picks
            which projection the body shows, and neither side of it is a separate reading mode. */}
        {named && (
          <span className="bq-layer-switch" role="group" aria-label={t('reading.layer')} data-bq-layer-switch="">
            <button
              type="button"
              className="bq-layer-switch-button"
              aria-pressed={layer === 'original'}
              ref={(element) => { layerButtons.current.original = element }}
              onClick={() => { onLayerSwitch('original') }}
              onKeyDown={onSwitchKeyDown}
            >
              {t('reading.layerOriginal')}
            </button>
            <button
              type="button"
              className="bq-layer-switch-button"
              aria-pressed={layer === 'translation'}
              ref={(element) => { layerButtons.current.translation = element }}
              // A document with a translation opens it; one without asks for it. The label names the layer
              // either way, so the gesture is the same one and only its outcome differs.
              title={translationExists ? t('translation.openNode') : t('translation.action')}
              onClick={() => { onLayerSwitch('translation') }}
              onKeyDown={onSwitchKeyDown}
            >
              {t('reading.layerTranslation')}
            </button>
          </span>
        )}
        <div className="bq-reading-overflow" data-bq-reading-overflow="" ref={overflowRef}>
          <button
            type="button"
            className="bq-reading-button bq-reading-more"
            ref={moreRef}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={t('reading.more')}
            title={t('reading.more')}
            onClick={() => { if (open) dismiss(); else setOpen(true) }}
          >
            ⋯
          </button>
          {open && (
            <div className="bq-reading-menu" role="dialog" aria-label={t('reading.more')}>
              {fullAddress !== undefined && (
                <span className="bq-reading-menu-address" title={fullAddress}>{fullAddress}</span>
              )}
              <form
                className="bq-reading-menu-form"
                onSubmit={(event) => { event.preventDefault(); submit() }}
              >
                <span className="bq-reading-menu-hint">{t('reading.menuAddress')}</span>
                <input
                  className="bq-reading-path-input"
                  type="text"
                  ref={inputRef}
                  aria-label={t('reading.pathLabel')}
                  placeholder={t('reading.pathPlaceholder')}
                  value={draft}
                  onChange={(event) => { setDraft(event.target.value) }}
                />
                <button type="submit" className="bq-reading-button">{t('reading.open')}</button>
              </form>
              <button
                type="button"
                className="bq-reading-button"
                onClick={() => { dismiss(); onBrowse() }}
              >
                {t('reading.browse')}
              </button>
              <button
                type="button"
                className="bq-reading-button"
                onClick={() => { dismiss(); onBack() }}
              >
                {t('reading.back')}
              </button>
              <button
                type="button"
                className="bq-reading-button"
                disabled={fullAddress === undefined}
                onClick={copyPath}
              >
                {t('reading.copyPath')}
              </button>
              {report === 'copied' && (
                <span className="bq-reading-menu-report" role="status">{t('reading.copiedPath')}</span>
              )}
              {report === 'failed' && (
                <span className="bq-reading-menu-report" role="alert">{t('reading.copyFailed')}</span>
              )}
            </div>
          )}
        </div>
      </div>
      {tools && (
        <div className="bq-reading-tools" data-bq-reading-tools="">
          {pdfControls !== undefined && <span className="bq-reading-pdf-controls">{pdfControls}</span>}
          {layer === 'translation' && translation !== undefined && (
            <span className="bq-reading-variant-controls">
              <span className="bq-reading-variant-sub">{translation.languageLabel}</span>
              {/* The model is the engine session's property, so the switch belongs beside the language it
                  translates into rather than in the menu or a dialog: a reader changes it mid-translation. */}
              {translation.models !== undefined && translation.modelKey !== undefined && (
                <select
                  className="bq-header-model"
                  aria-label={translation.modelLabel}
                  value={translation.modelKey}
                  onChange={(event) => { translation.onSelectModel?.(event.target.value) }}
                >
                  {translation.models.map(option => (
                    <option key={option.key} value={option.key}>{option.label}</option>
                  ))}
                </select>
              )}
              {/* A batch already sent keeps its model; the reader is told when the chosen one takes over. */}
              {translation.modelNote !== undefined && (
                <span className="bq-reading-activity" data-bq-translation-model-note="">{translation.modelNote}</span>
              )}
              {/* A still counter cannot tell translating from slowing down from stuck, so the activity
                  line names the batches out and the wait since the last answer; the retry entry sits with
                  the failure count it acts on rather than in a notification. */}
              {activity !== undefined && (
                <>
                  <span className="bq-reading-activity" data-bq-translation-activity="">
                    {activity.label}
                  </span>
                  {activity.failedLabel !== undefined && (
                    <span
                      className="bq-reading-activity bq-reading-activity-failed"
                      data-bq-translation-failed=""
                      title={activity.failedTitle}
                    >
                      {activity.failedLabel}
                    </span>
                  )}
                </>
              )}
              {activity !== undefined
                && activity.retryLabel !== undefined
                && activity.onRetry !== undefined && (
                <button
                  type="button"
                  className="bq-reading-button bq-reading-retry"
                  disabled={activity.retryDisabled === true}
                  onClick={activity.onRetry}
                >
                  {activity.retryLabel}
                </button>
              )}
              {status !== undefined && !status.complete && translation.onTogglePause !== undefined && (
                <button type="button" className="bq-reading-button" onClick={translation.onTogglePause}>
                  {translation.paused ? t('translation.resume') : t('translation.pause')}
                </button>
              )}
            </span>
          )}
          {/* The standing is the translation's, not the layer's: an original layer already shows how far
              the translation it can switch to has got. On that layer the chip is also the way in — the
              reader who sees a failure there opens the layer it happened on with one gesture. */}
          {status !== undefined && (
            standing === undefined
              ? (
                <span
                  className="bq-reading-progress-chip"
                  data-bq-translation-progress=""
                  aria-label={status.complete
                    ? t('translation.progressComplete', { ready: status.ready, total: status.total })
                    : t('translation.progress', { ready: status.ready, total: status.total })}
                >
                  {t('translation.progressCompact', { ready: status.ready, total: status.total })}
                </span>
              )
              : (
                <button
                  type="button"
                  className="bq-reading-progress-chip bq-reading-progress-chip-switch"
                  data-bq-translation-progress=""
                  title={status.failureReason}
                  aria-label={standing}
                  onClick={() => { onLayerSwitch('translation') }}
                >
                  {standing}
                </button>
              )
          )}
        </div>
      )}
    </header>
  )
}

/**
 * The translation's standing as the original layer reports it.
 *
 * The layer is named, because beside it the document is not translated: the chip is the only place the
 * reader learns a translation exists. Progress, the paragraphs the queue gave up on, and a paused queue
 * are the same facts the translation layer's own tool row reports, so a reader on either layer reads one
 * standing rather than two.
 * @param status - the translation's standing.
 * @param t - dictionary of this domain.
 * @returns the summary, e.g. `译文 185/733·12失败·暂停中`.
 */
function standingLabel(status: ReadingTranslationStatus, t: ReadingHeaderProps['t']): string {
  const failed = status.failed ?? 0
  const parts = [failed > 0
    ? t('translation.standingFailed', { ready: status.ready, total: status.total, failed })
    : t('translation.standing', { ready: status.ready, total: status.total })]
  if (status.paused === true) parts.push(t('translation.activityPaused'))
  return parts.join('·')
}
