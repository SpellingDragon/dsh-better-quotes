// @vitest-environment jsdom
/**
 * The reading location the language layers share: what the store keeps when a layer is left, and where
 * the translated flow opens for it. The point of the location is that a switch back and forth lands on
 * the same page and paragraph, so a position that names nothing in the flow has to move nothing.
 */
import { describe, expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { RootDocumentId } from '../src/lineage/types.ts'
import { createReadingStore } from '../src/client/reading/reading-store.ts'
import { scrollTranslationToLocation } from '../src/client/reading/translation-scroll.ts'

const PATH = '/papers/reading.pdf'
const address = { sessionId: SessionId('session-1'), address: { kind: 'document', path: PATH } as const, rootDocumentId: RootDocumentId(PATH) }

/** Give one element the box a browser would report for it; jsdom lays nothing out on its own. */
function box(element: HTMLElement, top: number): void {
  element.getBoundingClientRect = () => ({
    top, bottom: top + 100, left: 0, right: 0, width: 0, height: 100, x: 0, y: top, toJSON: () => ({}),
  } as DOMRect)
}

/**
 * A scrolling body holding a translated column: two translated paragraphs and a waiting one after them,
 * boxed 120 pixels apart as a laid-out column would be.
 * @returns the body and the elements it holds, in document order.
 */
function flowBody(): { readonly container: HTMLElement; readonly units: readonly HTMLElement[] } {
  const container = document.createElement('div')
  container.innerHTML = [
    '<div data-bq-translation-flow="">',
    '<p data-bq-unit="block-1">一</p>',
    '<p data-bq-unit="block-2">二</p>',
    '<p data-bq-pending-units="block-3">source</p>',
    '</div>',
  ].join('')
  document.body.append(container)
  const units = [...container.querySelectorAll<HTMLElement>('[data-bq-unit], [data-bq-pending-units]')]
  box(container, 0)
  units.forEach((unit, index) => { box(unit, (index + 1) * 120) })
  return { container, units }
}

describe('reading location', () => {
  it('store: records one location for both language layers and keeps it on the way back', () => {
    const store = createReadingStore().create()

    store.actions.setLocation({ page: 286 })
    expect(store.getSnapshot().location).toEqual({ page: 286 })

    // Opening a translation carries the place the reader is leaving the original layer at.
    store.actions.openTranslation({ translationId: 'tr-1' }, { page: 286, unitId: 'page-286-block-1' })
    expect(store.getSnapshot().location).toEqual({ page: 286, unitId: 'page-286-block-1' })

    // Returning keeps it: the translation was read there, and the original opens on that page.
    store.actions.openOriginal()
    expect(store.getSnapshot().variant).toBeUndefined()
    expect(store.getSnapshot().location).toEqual({ page: 286, unitId: 'page-286-block-1' })
  })

  it('store: opening a translation without a location keeps the recorded one', () => {
    const store = createReadingStore().create()
    store.actions.setLocation({ page: 286, unitId: 'page-286-block-1' })

    // A layer switch from the catalogue or the tree names no page of its own; the recorded place stands.
    store.actions.openTranslation({ translationId: 'tr-1' })
    expect(store.getSnapshot().location).toEqual({ page: 286, unitId: 'page-286-block-1' })
  })

  it('store: a new document drops the location measured in the previous one', () => {
    const store = createReadingStore().create()
    store.actions.setLocation({ page: 286 })

    store.actions.beginLoad(address)
    expect(store.getSnapshot().location).toBeUndefined()

    store.actions.setLocation({ page: 12 })
    store.actions.settleInterruptedLoad()
    expect(store.getSnapshot().location).toBeUndefined()
  })

  it('store: loading the same document again keeps where the reader was', () => {
    const store = createReadingStore().create()
    store.actions.beginLoad(address)
    store.actions.setLocation({ page: 286 })

    // Closing the document and opening it again is the same document: its page still addresses it.
    store.actions.beginLoad(address)
    expect(store.getSnapshot().location).toEqual({ page: 286 })

    store.actions.beginLoad({ ...address, rootDocumentId: RootDocumentId('/papers/other.pdf') })
    expect(store.getSnapshot().location).toBeUndefined()
  })

  it('switch: opens the flow at the recorded unit', () => {
    const byUnit = flowBody()
    expect(scrollTranslationToLocation(byUnit.container, { unitId: 'block-2' })).toBe(true)
    expect(byUnit.container.scrollTop).toBe(240)

    // A paragraph whose translation has not landed is still a place: it carries its unit id.
    const pending = flowBody()
    scrollTranslationToLocation(pending.container, { unitId: 'block-3' })
    expect(pending.container.scrollTop).toBe(360)
  })

  it('switch: a location naming nothing in the flow moves nothing', () => {
    // Absent, out-of-range, and unknown-unit positions are the same case for the flow: it keeps the
    // place it already shows instead of guessing one from the top of the document, and says so.
    for (const location of [undefined, { unitId: 'no-such-unit' }, {}]) {
      const { container } = flowBody()
      container.scrollTop = 60

      expect(scrollTranslationToLocation(container, location)).toBe(false)
      expect(container.scrollTop).toBe(60)
    }
  })
})
