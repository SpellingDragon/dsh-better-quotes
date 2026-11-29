// @vitest-environment jsdom
/**
 * The reading view's chrome: a title row naming the document and switching its language layer, one tool
 * row carrying the document's own controls beside the translation's, and the overflow menu that holds
 * every acquisition entry — the address input, the native picker, back to the conversation, and copying
 * the address.
 */
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { interactionZh } from '../src/client/locales.interaction.ts'
import { ReadingHeader, type ReadingHeaderProps } from '../src/client/reading/ReadingHeader.tsx'
import { PdfToolbar } from '../src/client/pdf/PdfToolbar.tsx'
import { PDF_ZOOM_STEPS, type PdfReader } from '../src/client/pdf/use-pdf-reader.ts'
import { installInteractionStyles } from '../src/client/styles.interaction.ts'
import { translate } from './interaction-fixture.client.ts'

afterEach(() => { cleanup() })

const TITLE = 'notes.md'
const ADDRESS = '/docs/notes.md'

/** What the address input is called; the menu holds the only one the chrome renders. */
const PATH_LABEL = interactionZh['reading.pathLabel']

/** A reader double holding one four-page document at a known page, so the toolbar renders real controls. */
const READER: PdfReader = {
  mode: 'static',
  document: undefined,
  pageCount: 4,
  currentPage: 2,
  zoomIndex: PDF_ZOOM_STEPS.indexOf(1),
  zoom: 1,
  textLayer: false,
  fitWidth: 0,
  quality: 1,
  renderScale: 1,
  selectionActive: false,
  setZoomIndex: () => undefined,
  setTextLayer: () => undefined,
  goToPage: () => undefined,
  pageSize: undefined,
  reportPageSize: () => undefined,
  observePage: () => () => undefined,
}

/** The document's own controls, as the reading view hands them to the header. */
function pdfControls(): ReactNode {
  return <PdfToolbar reader={READER} t={translate} />
}

/** Copy of the header's own dictionary seat, as the framework injects it. */
function headerProps(overrides: Partial<ReadingHeaderProps> = {}): ReadingHeaderProps {
  return {
    title: TITLE,
    addressText: ADDRESS,
    onOpen: vi.fn(),
    onBrowse: vi.fn(),
    onBack: vi.fn(),
    onCopyPath: vi.fn(async (_address: string): Promise<void> => undefined),
    layer: 'original',
    onLayerSwitch: vi.fn(),
    translationExists: false,
    t: translate,
    ...overrides,
  } as ReadingHeaderProps
}

/**
 * Mount the header and return the queries next to the callbacks to assert on.
 * @param overrides - props a case replaces, such as the document's own controls or a rejecting copy.
 * @returns the render result and the props the header was rendered with.
 */
function mount(overrides: Partial<ReadingHeaderProps> = {}) {
  const props = headerProps(overrides)
  return { ...render(<ReadingHeader {...props} />), props }
}

/** The layer switch's two halves, by the copy they carry. */
const ORIGINAL = interactionZh['reading.layerOriginal']
const TRANSLATION = interactionZh['reading.layerTranslation']

describe('ReadingHeader', () => {
  it('renders the title row with the document title, the layer switch, and one overflow menu', () => {
    const ui = mount({ pdfControls: pdfControls() })
    const headers = ui.container.querySelectorAll('.bq-reading-header')

    expect(headers.length).toBe(1)
    // The address entry is a menu item now, not chrome a reader sees while reading.
    expect(ui.queryByLabelText(PATH_LABEL)).toBeNull()
    expect(ui.getByText(TITLE)).toBeTruthy()
    expect(ui.getByRole('button', { name: interactionZh['reading.more'] }).textContent).toBe('⋯')
    expect(headers[0]?.contains(ui.container.querySelector('[data-bq-pdf-toolbar]'))).toBe(true)

    // The title keeps its own row: the switch and the menu sit in it, not among the tools.
    const titleRow = ui.container.querySelector('[data-bq-reading-title-row]')
    expect(titleRow).not.toBeNull()
    expect(titleRow?.querySelector('[data-bq-layer-switch]')).not.toBeNull()
    expect(titleRow?.querySelector('[data-bq-reading-overflow]')).not.toBeNull()
    expect(titleRow?.contains(ui.container.querySelector('[data-bq-pdf-toolbar]'))).toBe(false)
  })

  it('switches the language layer from the segmented control and marks the layer on screen', () => {
    const ui = mount()
    const group = ui.getByRole('group', { name: interactionZh['reading.layer'] })
    const original = ui.getByRole('button', { name: ORIGINAL })
    const translation = ui.getByRole('button', { name: TRANSLATION })

    expect(group.contains(original)).toBe(true)
    expect(original.getAttribute('aria-pressed')).toBe('true')
    expect(translation.getAttribute('aria-pressed')).toBe('false')
    // Each half reports the layer it names; what the layer means is the view's to decide.
    fireEvent.click(original)
    expect(ui.props.onLayerSwitch).toHaveBeenCalledWith('original')

    fireEvent.click(translation)
    expect(ui.props.onLayerSwitch).toHaveBeenCalledWith('translation')

    // The pressed half is the layer the body shows, whichever way the reader got there.
    ui.rerender(<ReadingHeader {...headerProps({ layer: 'translation', onLayerSwitch: ui.props.onLayerSwitch })} />)
    expect(ui.getByRole('button', { name: ORIGINAL }).getAttribute('aria-pressed')).toBe('false')
    expect(ui.getByRole('button', { name: TRANSLATION }).getAttribute('aria-pressed')).toBe('true')
  })

  it('still fires the translation switch without a translation and names what it will do', () => {
    const without = mount({ translationExists: false })
    // A document with no translation asks for one; the switch is the entry, so it is never disabled.
    expect(without.getByRole('button', { name: TRANSLATION }).getAttribute('title'))
      .toBe(interactionZh['translation.action'])
    fireEvent.click(without.getByRole('button', { name: TRANSLATION }))
    expect(without.props.onLayerSwitch).toHaveBeenCalledWith('translation')
    without.unmount()

    const with_ = mount({ translationExists: true })
    expect(with_.getByRole('button', { name: TRANSLATION }).getAttribute('title'))
      .toBe(interactionZh['translation.openNode'])
  })

  it('keeps the layer switch out of the chrome before a document is named', () => {
    const ui = mount({ title: '' })
    // There is no projection to switch between, so the control is not offered.
    expect(ui.queryByRole('group', { name: interactionZh['reading.layer'] })).toBeNull()
    expect(ui.getByText(interactionZh['reading.title'])).toBeTruthy()

    // A named document brings the switch with it.
    ui.rerender(<ReadingHeader {...headerProps({ title: TITLE })} />)
    expect(ui.getByRole('group', { name: interactionZh['reading.layer'] })).toBeTruthy()
  })

  it('moves between the layers with the arrow keys', () => {
    const onLayerSwitch = vi.fn()
    const ui = mount({ onLayerSwitch })
    const original = ui.getByRole('button', { name: ORIGINAL })
    const translation = ui.getByRole('button', { name: TRANSLATION })

    fireEvent.keyDown(original, { key: 'ArrowRight' })
    expect(onLayerSwitch).toHaveBeenCalledWith('translation')
    expect(document.activeElement).toBe(translation)

    fireEvent.keyDown(translation, { key: 'ArrowLeft' })
    expect(onLayerSwitch).toHaveBeenLastCalledWith('original')
    expect(document.activeElement).toBe(original)

    // Other keys are the browser's: typing in the switch must not move the layer.
    onLayerSwitch.mockClear()
    fireEvent.keyDown(original, { key: 'Tab' })
    expect(onLayerSwitch).not.toHaveBeenCalled()
  })

  it('keeps the PDF controls and the translation tools in one tool row with a single overflow', () => {
    const status = { ready: 1, total: 2, complete: false }
    const translation = {
      languageLabel: interactionZh['translation.language.zh'],
      paused: false,
      onTogglePause: vi.fn(),
      models: [{ key: '["zai","glm-5.3"]', label: 'GLM-5.3' }],
      modelKey: '["zai","glm-5.3"]',
      modelLabel: interactionZh['translation.model'],
      activity: { label: '在译 1 批', failedLabel: '1 失败', retryLabel: interactionZh['translation.retry'], onRetry: vi.fn() },
    }
    const original = mount({ pdfControls: pdfControls(), status })
    const originalRow = original.container.querySelector('[data-bq-reading-tools]')
    expect(originalRow?.querySelector('[data-bq-pdf-toolbar]')).not.toBeNull()
    expect(originalRow?.querySelector('[data-bq-translation-progress]')).not.toBeNull()
    // Nothing of the translation layer's own controls is on the original layer.
    expect(original.queryByLabelText(interactionZh['translation.model'])).toBeNull()

    original.rerender(<ReadingHeader {...headerProps({
      pdfControls: pdfControls(), status, layer: 'translation', translationExists: true, translation,
    })} />)
    const translationRow = original.container.querySelector('[data-bq-reading-tools]')
    // Same row, same document controls: the translation adds to it instead of opening a second header.
    expect(original.container.querySelectorAll('[data-bq-reading-tools]').length).toBe(1)
    expect(original.container.querySelectorAll('[data-bq-reading-title-row]').length).toBe(1)
    expect(translationRow?.querySelector('[data-bq-pdf-toolbar]')).not.toBeNull()
    expect(translationRow?.querySelector('[data-bq-translation-progress]')).not.toBeNull()
    expect(translationRow?.querySelector('[data-bq-translation-activity]')).not.toBeNull()
    expect(translationRow?.querySelector('[data-bq-translation-failed]')).not.toBeNull()
    expect(translationRow?.contains(original.getByLabelText(interactionZh['translation.model']))).toBe(true)
    expect(translationRow?.contains(original.getByRole('button', { name: interactionZh['translation.pause'] }))).toBe(true)
    expect(translationRow?.contains(original.getByRole('button', { name: interactionZh['translation.retry'] }))).toBe(true)

    // One overflow for the whole head面: the PDF toolbar brings none of its own.
    expect(original.container.querySelectorAll('[data-bq-reading-overflow]').length).toBe(1)
    expect(original.container.querySelectorAll('[data-bq-reading-header]').length).toBe(1)
    expect(original.getAllByRole('button', { name: interactionZh['reading.more'] }).length).toBe(1)
  })

  it('labels the text layer, the page input, and the zoom controls for a reader who cannot see them', () => {
    const ui = mount({ pdfControls: pdfControls() })

    const pager = ui.getByLabelText(interactionZh['reading.pageInput']) as HTMLInputElement
    expect(pager.value).toBe('2')

    const zoom = ui.getByRole('group', { name: interactionZh['reading.zoom'] })
    expect(zoom.contains(ui.getByRole('button', { name: interactionZh['reading.pdfZoomOut'] }))).toBe(true)
    expect(zoom.contains(ui.getByRole('button', { name: interactionZh['reading.pdfZoomIn'] }))).toBe(true)

    // The T toggle carries one name for the tooltip, the accessibility tree, and its visible label.
    const textLayer = ui.getByRole('button', { name: interactionZh['reading.textLayer'] })
    expect(textLayer.getAttribute('title')).toBe(interactionZh['reading.textLayer'])
    expect(textLayer.textContent).toBe(interactionZh['reading.textLayer'])
    expect(textLayer.getAttribute('aria-pressed')).toBe('false')
  })

  it('opens the address input from the overflow menu and submits a path', () => {
    const ui = mount()

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.more'] }))
    const input = ui.getByLabelText(PATH_LABEL) as HTMLInputElement
    expect(document.activeElement).toBe(input)

    fireEvent.change(input, { target: { value: '  /docs/other.md  ' } })
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.open'] }))

    expect(ui.props.onOpen).toHaveBeenCalledWith('/docs/other.md')
    expect(ui.props.onBrowse).not.toHaveBeenCalled()
    expect(ui.queryByLabelText(PATH_LABEL)).toBeNull()
  })

  it('closes the overflow menu with Escape without opening anything', () => {
    const ui = mount()
    const more = ui.getByRole('button', { name: interactionZh['reading.more'] })

    fireEvent.click(more)
    expect(ui.queryByLabelText(PATH_LABEL)).not.toBeNull()

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(ui.queryByLabelText(PATH_LABEL)).toBeNull()
    expect(document.activeElement).toBe(more)
    expect(ui.props.onOpen).not.toHaveBeenCalled()
    expect(ui.props.onBrowse).not.toHaveBeenCalled()
    expect(ui.props.onBack).not.toHaveBeenCalled()
  })

  it('opens the picker for an empty address instead of doing nothing', () => {
    const ui = mount()

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.more'] }))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.open'] }))

    expect(ui.props.onBrowse).toHaveBeenCalledOnce()
    expect(ui.props.onOpen).not.toHaveBeenCalled()
  })

  it('opens the native picker from the menu', () => {
    const ui = mount()

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.more'] }))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.browse'] }))

    expect(ui.props.onBrowse).toHaveBeenCalledOnce()
    expect(ui.queryByLabelText(PATH_LABEL)).toBeNull()
  })

  it('does not claim a path was copied when the clipboard rejects', async () => {
    const ui = mount({
      onCopyPath: vi.fn(async (_address: string): Promise<void> => {
        throw new Error('clipboard-denied')
      }),
    })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.more'] }))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.copyPath'] }))

    await waitFor(() => {
      expect(ui.getByText(interactionZh['reading.copyFailed'])).toBeTruthy()
    })
    expect(ui.queryByText(interactionZh['reading.copiedPath'])).toBeNull()
    expect(ui.props.onCopyPath).toHaveBeenCalledWith(ADDRESS)
  })

  it('keeps the PDF pager and zoom inside the header', () => {
    const ui = mount({ pdfControls: pdfControls() })
    const header = ui.container.querySelector('.bq-reading-header')
    const controls = ui.container.querySelector('[data-bq-pdf-toolbar]')

    expect(header).not.toBeNull()
    expect(controls).not.toBeNull()
    expect(header?.contains(controls)).toBe(true)
    expect(ui.container.querySelectorAll('.bq-reading-header').length).toBe(1)
    // The document's controls get the tool row under the title, so the title is never squeezed by them.
    expect(header?.classList.contains('bq-reading-header-pdf')).toBe(true)
    expect(ui.container.querySelector('.bq-reading-title-row [data-bq-pdf-toolbar]')).toBeNull()
  })

  it('wraps the PDF controls inside the one header instead of adding a second toolbar', () => {
    const ui = mount({ pdfControls: pdfControls() })

    expect(ui.container.querySelectorAll('[data-bq-pdf-toolbar]').length).toBe(1)
    expect(ui.container.children.length).toBe(1)
    const header = ui.container.firstElementChild
    expect(header?.classList.contains('bq-reading-header')).toBe(true)
    expect(header?.classList.contains('bq-reading-header-pdf')).toBe(true)
    expect(header?.querySelector('.bq-reading-pdf-controls')).not.toBeNull()
  })

  it('reports the path copied when the clipboard resolves', async () => {
    const onCopyPath = vi.fn(async (_address: string): Promise<void> => undefined)
    const ui = mount({ onCopyPath })

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.more'] }))
    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.copyPath'] }))

    await waitFor(() => {
      expect(ui.getByText(interactionZh['reading.copiedPath'])).toBeTruthy()
    })
    expect(ui.queryByText(interactionZh['reading.copyFailed'])).toBeNull()
    expect(onCopyPath).toHaveBeenCalledWith(ADDRESS)
  })

  it('opens the menu from a seed address and only reopens it for a new request identity', () => {
    const ui = render(<ReadingHeader {...headerProps({ seed: ADDRESS, seedKey: 1 })} />)
    expect((ui.getByLabelText(PATH_LABEL) as HTMLInputElement).value).toBe(ADDRESS)

    // The reader dismisses it; the same seed identity does not reopen the entry on a later render.
    fireEvent.keyDown(document, { key: 'Escape' })
    ui.rerender(<ReadingHeader {...headerProps({ seed: ADDRESS, seedKey: 1 })} />)
    expect(ui.queryByLabelText(PATH_LABEL)).toBeNull()

    // A new ask with the same text is a new request, so the menu opens again.
    ui.rerender(<ReadingHeader {...headerProps({ seed: ADDRESS, seedKey: 2 })} />)
    expect((ui.getByLabelText(PATH_LABEL) as HTMLInputElement).value).toBe(ADDRESS)
  })

  it('opens the address entry for an empty seed from the url command', () => {
    const ui = render(<ReadingHeader {...headerProps({ seed: '', seedKey: 7 })} />)

    // An empty seed is still a request: the URL command opens the view so the reader can paste a URL.
    expect((ui.getByLabelText(PATH_LABEL) as HTMLInputElement).value).toBe('')
    expect(ui.getByRole('dialog', { name: interactionZh['reading.more'] })).toBeTruthy()
  })

  it('closes the overflow menu when the reader clicks outside it', () => {
    const ui = mount()

    fireEvent.click(ui.getByRole('button', { name: interactionZh['reading.more'] }))
    expect(ui.queryByLabelText(PATH_LABEL)).not.toBeNull()

    fireEvent.mouseDown(document.body)

    expect(ui.queryByLabelText(PATH_LABEL)).toBeNull()
  })

  it('keeps the translation status whole and wraps the tool row instead of shortening it', () => {
    const dispose = installInteractionStyles()
    const css = document.getElementById('dsh-better-quotes-interaction-styles')?.textContent ?? ''
    dispose()
    const ruleOf = (selector: string): string => new RegExp(`${selector.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ''

    // The status names the batches out and the wait since the last answer; the reader decides on it.
    expect(ruleOf('.bq-reading-activity')).toMatch(/white-space: nowrap/)
    expect(ruleOf('.bq-reading-activity')).not.toMatch(/max-width|ellipsis|overflow/)
    expect(ruleOf('.bq-reading-tools')).toMatch(/flex-wrap: wrap/)
    // The page keeps only the book's own printed folio: the synthetic per-page badge is retired.
    expect(ruleOf('.bq-pdf-badge')).toBe('')
    // The first-translation dialog is a card over the page, not a dark centered dialog.
    expect(ruleOf('.bq-translation-backdrop')).toMatch(/background: transparent/)
    expect(ruleOf('.bq-translation-dialog')).toMatch(/width: 100%/)
    // A failure is a banner in the warning tone.
    expect(ruleOf('.bq-reading-alert')).toMatch(/state-warn/)
  })
})
