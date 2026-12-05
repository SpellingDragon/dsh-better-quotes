/**
 * Native file dialog entry: one hidden file input, and the Desktop bridge that maps a picked file to
 * its host path.
 *
 * The browser exposes no file-picking service, so the operating system's dialog is reached the way the
 * composer reaches it: a hidden `<input type="file">` is clicked, and the Desktop shell resolves the
 * chosen file to its absolute host path through `globalThis.__DSH_HOST_PATHS__`. A browser without that
 * bridge cannot name the file it was handed, so nothing is opened and the reader is pointed at the path
 * input instead of receiving a fabricated path. The input is created on the first pick and removed by
 * `dispose`, so a client that never asks for a dialog carries no stray element.
 * @module src/client/reading/document-picker
 */

/** The Desktop shell's host-path bridge: the absolute path a picked file lives at. */
export interface HostPathBridge {
  /**
   * Resolve one picked file to its host path.
   * @param file - the file the operating system dialog returned.
   * @returns the absolute host path, or `''` when the shell cannot name this file.
   */
  pathFor(file: File): string
}

/**
 * The host-path bridge of the shell this document runs in.
 * @returns the bridge, or undefined in a browser that exposes none (the Web application).
 */
export function hostPathBridge(): HostPathBridge | undefined {
  return (globalThis as typeof globalThis & { readonly __DSH_HOST_PATHS__?: HostPathBridge }).__DSH_HOST_PATHS__
}

/** What a pick reports. Exactly one of the two callbacks runs per chosen file. */
export interface DocumentPickerOptions {
  /**
   * A file was picked and its absolute host path is known.
   * @param path - absolute path the shell reported.
   */
  openPath(path: string): void
  /** A file was picked but the shell reported no path for it; nothing can be opened. */
  reportUnpickable(): void
}

/** The one dialog this plugin opens. */
export interface DocumentPicker {
  /** Ask the operating system for one file. */
  pick(): void
  /** Remove the input this picker created; a later `pick` creates a new one. */
  dispose(): void
}

/**
 * Create the plugin's native file dialog entry.
 * @param options - where a resolved path goes and what an unpickable file reports.
 * @returns the picker, whose input exists only between the first pick and disposal.
 */
export function createDocumentPicker(options: DocumentPickerOptions): DocumentPicker {
  let input: HTMLInputElement | undefined

  const reset = (element: HTMLInputElement): void => { element.value = '' }

  const report = (element: HTMLInputElement): void => {
    const file = element.files?.[0]
    const path = file === undefined ? '' : hostPathBridge()?.pathFor(file) ?? ''
    // Reset before dispatching so picking the same file twice reports twice.
    reset(element)
    if (path === '') options.reportUnpickable()
    else options.openPath(path)
  }

  const element = (): HTMLInputElement => {
    if (input !== undefined) return input
    const created = document.createElement('input')
    created.type = 'file'
    created.hidden = true
    created.setAttribute('data-bq-document-input', '')
    created.addEventListener('change', () => { report(created) })
    document.body.append(created)
    input = created
    return created
  }

  return {
    pick: () => { element().click() },
    dispose: () => {
      input?.remove()
      input = undefined
    },
  }
}
