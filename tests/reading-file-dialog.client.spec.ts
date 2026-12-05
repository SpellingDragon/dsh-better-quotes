// @vitest-environment jsdom
/**
 * The native file dialog entry: a picked file's host path, an unpickable file, and the element the
 * picker leaves behind.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocumentPicker, hostPathBridge } from '../src/client/reading/document-picker.ts'

const HOST_PATH = '/Users/reader/Documents/notes.md'

/** The Desktop shell's bridge, answering every file with one absolute path. */
interface Bridge {
  pathFor(file: File): string
}

const bridges: Bridge[] = []

/** Install the Desktop host-path bridge for one case. */
function installBridge(pathFor: Bridge['pathFor']): void {
  const bridge = { pathFor }
  bridges.push(bridge)
  Object.assign(globalThis, { __DSH_HOST_PATHS__: bridge })
}

afterEach(() => {
  for (const bridge of bridges.splice(0)) {
    if (hostPathBridge() === bridge) Object.assign(globalThis, { __DSH_HOST_PATHS__: undefined })
  }
  for (const input of document.querySelectorAll('[data-bq-document-input]')) input.remove()
  vi.restoreAllMocks()
})

/** The hidden input the picker creates, once a pick asked for one. */
function pickerInput(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('[data-bq-document-input]')
  if (input === null) throw new Error('the picker created no file input')
  return input
}

/** Choose a file in the dialog the way the operating system reports one. */
function choose(input: HTMLInputElement, name: string): void {
  const file = new File(['body'], name, { type: 'text/markdown' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  input.dispatchEvent(new Event('change'))
}

describe('document picker', () => {
  it('opens the arbitrary host file picked through the native dialog in the reading view', () => {
    const pathFor = vi.fn(() => HOST_PATH)
    installBridge(pathFor)
    const openPath = vi.fn()
    const reportUnpickable = vi.fn()
    const picker = createDocumentPicker({ openPath, reportUnpickable })

    picker.pick()

    // The dialog is the operating system's own: a hidden file input, clicked on the reader's behalf.
    const input = pickerInput()
    expect(input.type).toBe('file')
    expect(input.hidden).toBe(true)
    expect(document.body.contains(input)).toBe(true)

    choose(input, 'notes.md')

    expect(pathFor).toHaveBeenCalledOnce()
    expect(openPath).toHaveBeenCalledWith(HOST_PATH)
    expect(reportUnpickable).not.toHaveBeenCalled()
    // The input keeps no chosen file, so picking the same document again reports again.
    expect(input.value).toBe('')
    choose(input, 'notes.md')
    expect(openPath).toHaveBeenCalledTimes(2)
    picker.dispose()
  })

  it('reports an unpickable file instead of opening a fabricated path', () => {
    // A browser without the Desktop bridge cannot name the file it was handed.
    const openPath = vi.fn()
    const reportUnpickable = vi.fn()
    const picker = createDocumentPicker({ openPath, reportUnpickable })

    picker.pick()
    choose(pickerInput(), 'notes.md')

    expect(reportUnpickable).toHaveBeenCalledOnce()
    expect(openPath).not.toHaveBeenCalled()
    picker.dispose()

    installBridge(() => '')
    const unnamed = createDocumentPicker({ openPath, reportUnpickable })
    unnamed.pick()
    choose(pickerInput(), 'notes.md')

    expect(reportUnpickable).toHaveBeenCalledTimes(2)
    expect(openPath).not.toHaveBeenCalled()
    unnamed.dispose()
  })

  it('removes the hidden file input on disposal and creates a fresh one for a later pick', () => {
    installBridge(() => HOST_PATH)
    const picker = createDocumentPicker({ openPath: vi.fn(), reportUnpickable: vi.fn() })

    picker.pick()
    const first = pickerInput()
    picker.dispose()

    expect(document.querySelector('[data-bq-document-input]')).toBeNull()

    picker.pick()
    const second = pickerInput()
    expect(second).not.toBe(first)
    expect(document.querySelectorAll('[data-bq-document-input]')).toHaveLength(1)
    picker.dispose()
  })

  it('creates no file input until a pick asks for the dialog', () => {
    const picker = createDocumentPicker({ openPath: vi.fn(), reportUnpickable: vi.fn() })

    expect(document.querySelector('[data-bq-document-input]')).toBeNull()

    picker.dispose()
    expect(document.querySelector('[data-bq-document-input]')).toBeNull()
  })
})
