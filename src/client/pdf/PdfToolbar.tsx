/**
 * The PDF reader's controls: page navigation, zoom, and the selectable text layer.
 *
 * The toolbar renders outside the measured reading body, because its labels and page numbers are chrome
 * and the body's text is the projection a fragment anchor is captured over. It shares the reader state
 * with the pages through `use-pdf-reader`, so the page it shows is the page at the top of the viewport and
 * its zoom is the zoom the pages are laid out at.
 * @module src/client/pdf/PdfToolbar
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { Translate } from '@deepseek-ai/dsh-client-ui-slots'
import { PDF_ZOOM_STEPS, type PdfReader } from './use-pdf-reader.ts'

/** Copy the toolbar labels itself with. */
export type PdfToolbarLabelKey =
  | 'reading.pdfToolbar'
  | 'reading.pdfPrevPage'
  | 'reading.pdfNextPage'
  | 'reading.pageInput'
  | 'reading.zoom'
  | 'reading.pdfZoomOut'
  | 'reading.pdfZoomIn'
  | 'reading.pdfZoomFit'
  | 'reading.textLayer'

/** Props of the PDF toolbar. */
export interface PdfToolbarProps {
  readonly reader: PdfReader
  readonly t: Translate<PdfToolbarLabelKey>
}

/**
 * Render the reader controls.
 * @param props - the shared reader state and copy.
 * @returns the toolbar; navigation and zoom act on the pages immediately.
 */
export function PdfToolbar({ reader, t }: PdfToolbarProps): ReactNode {
  const { currentPage, pageCount, zoomIndex, zoom, textLayer } = reader
  const [draft, setDraft] = useState(String(currentPage))

  useEffect(() => { setDraft(String(currentPage)) }, [currentPage])

  const jump = (): void => {
    const parsed = Number.parseInt(draft, 10)
    if (!Number.isFinite(parsed)) {
      setDraft(String(currentPage))
      return
    }
    const target = Math.min(pageCount, Math.max(1, parsed))
    // A page input that never named another page is not a move: confirming it must not cancel a
    // put-back of the recorded page that is still waiting for its layout.
    if (target === currentPage) {
      setDraft(String(currentPage))
      return
    }
    reader.goToPage(target)
    setDraft(String(target))
  }

  return (
    <div className="bq-pdf-toolbar" role="toolbar" aria-label={t('reading.pdfToolbar')} data-bq-pdf-toolbar="">
      <div className="bq-pdf-toolbar-group">
        <button
          type="button"
          className="bq-pdf-tool"
          onClick={() => { reader.goToPage(currentPage - 1) }}
          disabled={currentPage <= 1}
          aria-label={t('reading.pdfPrevPage')}
          title={t('reading.pdfPrevPage')}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M10 3 5 8l5 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <form
          className="bq-pdf-pager"
          onSubmit={(event) => { event.preventDefault(); jump() }}
        >
          <input
            className="bq-pdf-page-input"
            type="text"
            inputMode="numeric"
            aria-label={t('reading.pageInput')}
            title={t('reading.pageInput')}
            value={draft}
            onChange={(event) => { setDraft(event.target.value) }}
            onBlur={jump}
          />
          <span className="bq-pdf-page-count">/ {pageCount}</span>
        </form>
        <button
          type="button"
          className="bq-pdf-tool"
          onClick={() => { reader.goToPage(currentPage + 1) }}
          disabled={currentPage >= pageCount}
          aria-label={t('reading.pdfNextPage')}
          title={t('reading.pdfNextPage')}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m6 3 5 5-5 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <div className="bq-pdf-toolbar-group" role="group" aria-label={t('reading.zoom')}>
        <button
          type="button"
          className="bq-pdf-tool"
          onClick={() => { reader.setZoomIndex(zoomIndex - 1) }}
          disabled={zoomIndex <= 0}
          aria-label={t('reading.pdfZoomOut')}
          title={t('reading.pdfZoomOut')}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
        <button
          type="button"
          className="bq-pdf-zoom"
          onClick={() => { reader.setZoomIndex(PDF_ZOOM_STEPS.indexOf(1)) }}
          aria-label={t('reading.pdfZoomFit')}
          title={t('reading.pdfZoomFit')}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          className="bq-pdf-tool"
          onClick={() => { reader.setZoomIndex(zoomIndex + 1) }}
          disabled={zoomIndex >= PDF_ZOOM_STEPS.length - 1}
          aria-label={t('reading.pdfZoomIn')}
          title={t('reading.pdfZoomIn')}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 3.5v9M3.5 8h9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <button
        type="button"
        className="bq-pdf-tool bq-pdf-text-toggle"
        onClick={() => { reader.setTextLayer(!textLayer) }}
        aria-pressed={textLayer}
        aria-label={t('reading.textLayer')}
        title={t('reading.textLayer')}
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M3 4.5V3h10v1.5M8 3v10M6 13h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="bq-pdf-text-toggle-label">{t('reading.textLayer')}</span>
      </button>
    </div>
  )
}