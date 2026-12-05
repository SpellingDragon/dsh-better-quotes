/**
 * The reading view's chrome: a title row naming the document, and one tool row holding every control.
 *
 * The title row carries the back button, the document title, and the overflow menu; the tool row carries
 * the controls the document supplies (the PDF pager, zoom, and text layer).
 *
 * The address input lives inside that menu only, so a reader who is already reading sees a title instead
 * of a path field; the entries the two-row header used to show always — open, browse, back — stay one
 * gesture away, and an empty submit still opens the native picker rather than doing nothing.
 *
 * The component is chrome and nothing else: it renders no measured body, so the projection a fragment
 * anchor is captured over never contains a title, a page number, or menu copy. The menu's open state,
 * the address draft, and the copy report are its own; the document it names and the load it starts
 * arrive as callbacks, because those belong to the panel that owns the document.
 * @module src/client/reading/ReadingHeader
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { INTERACTION_NS } from '../locales.interaction.ts'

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
  /** Copy the document's full address; a rejection is reported, never claimed as a copy. */
  readonly onCopyPath: (address: string) => Promise<void>
}

/** What the last clipboard write reported, once one has finished since the menu opened. */
type CopyReport = 'copied' | 'failed'

/**
 * Render the reading header.
 * @param props - the document's title and address, the document's own controls, the entries' callbacks, a
 * pending address seed, and copy.
 * @returns the title row and, when a control belongs in it, the tool row; the address input exists only
 * while the overflow menu is open.
 */
export function ReadingHeader({
  title, addressText, pdfControls, seed, seedKey, onOpen, onBrowse, onBack, onCopyPath, t,
}: ReadingHeaderProps): ReactNode {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [report, setReport] = useState<CopyReport | undefined>(undefined)
  const overflowRef = useRef<HTMLDivElement | null>(null)
  const moreRef = useRef<HTMLButtonElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const consumedSeed = useRef<string | number | undefined>(undefined)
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

  // The tool row exists only when a control belongs in it; an empty row would push the body down for
  // nothing.
  const tools = pdfControls !== undefined

  return (
    <header
      className={[
        'bq-reading-header',
        pdfControls === undefined ? undefined : 'bq-reading-header-pdf',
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
        </div>
      )}
    </header>
  )
}
