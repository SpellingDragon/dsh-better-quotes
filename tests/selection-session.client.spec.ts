// @vitest-environment jsdom
/** Fragment selection inside a rendered transcript message. */
import { afterEach, describe, expect, it } from 'vitest'
import { captureSessionAnchor } from '../src/lineage/anchor.ts'
import { measureSessionSelection } from '../src/client/selection/session-selection.ts'
import { snapshotOf, userNode } from './fixtures.client.ts'

const MESSAGE = 'alpha beta gamma'

/** Message text that carries the same fragment twice, so only the selection tells the occurrences apart. */
const REPEATED = 'beta then beta'

/** Offset of the second `beta` in {@link REPEATED}; the first one sits at 0. */
const SECOND_BETA = 10

/** Chrome a row renders beside the message text, outside the message's own run. */
const CHROME = 'copied: '

afterEach(() => {
  document.body.innerHTML = ''
})

function selectText(element: Element, from: number, to: number): void {
  const node = element.firstChild as Text
  const range = document.createRange()
  range.setStart(node, from)
  range.setEnd(node, to)
  const selection = document.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

function renderMessage(text: string = MESSAGE): HTMLElement {
  const row = document.createElement('div')
  row.dataset.chatNodeKey = 'message-row'
  row.append(document.createTextNode(text))
  document.body.append(row)
  return row
}

/**
 * Render a row that carries the message text whole inside chrome of its own.
 * @param text - model-facing text the row renders inside its body span.
 * @returns the row, whose body span is its last child.
 */
function renderChromeRow(text: string): HTMLElement {
  const row = document.createElement('div')
  row.dataset.chatNodeKey = 'message-row'
  const label = document.createElement('span')
  label.append(document.createTextNode(CHROME))
  const body = document.createElement('span')
  body.append(document.createTextNode(text))
  row.append(label, body)
  document.body.append(row)
  return row
}

function chatOf(text: string) {
  return snapshotOf([
    userNode({ key: 'message-row', seq: 3, time: 1, messageId: 'message-3', content: [{ type: 'text', text }] }),
  ])
}

const chat = chatOf(MESSAGE)

describe('session selection', () => {
  it('captures a session anchor from a selection inside a rendered message', () => {
    const row = renderMessage()
    selectText(row, 6, 10)

    const fragment = measureSessionSelection(chat, document.getSelection())

    expect(fragment?.text).toBe('beta')
    expect(fragment?.anchor).toEqual(captureSessionAnchor({ messageId: 'message-3', seq: 3, text: MESSAGE }, 6, 10))
  })

  it('uses the selected occurrence when a message repeats a fragment', () => {
    const row = renderMessage(REPEATED)
    selectText(row, SECOND_BETA, SECOND_BETA + 'beta'.length)

    const fragment = measureSessionSelection(chatOf(REPEATED), document.getSelection())

    expect(fragment?.text).toBe('beta')
    expect(fragment?.anchor.offsetHint).toBe(SECOND_BETA)
    expect(fragment?.anchor).toEqual(
      captureSessionAnchor({ messageId: 'message-3', seq: 3, text: REPEATED }, SECOND_BETA, SECOND_BETA + 'beta'.length),
    )
  })

  it('maps the selected occurrence through chrome the row renders beside the message', () => {
    // The row carries the message text whole, so its own offsets stay in step with the message even
    // though the row starts earlier; the selection keeps the occurrence it was drawn on.
    const row = renderChromeRow(REPEATED)
    const body = row.lastElementChild
    if (body === null) throw new Error('the row rendered no message body')
    selectText(body, SECOND_BETA, SECOND_BETA + 'beta'.length)

    const fragment = measureSessionSelection(chatOf(REPEATED), document.getSelection())

    expect(fragment?.anchor.offsetHint).toBe(SECOND_BETA)
    expect(fragment?.anchor.exact).toBe('beta')
  })

  it('anchors the selected occurrence when a reformatted message repeats the fragment', () => {
    // The row dropped the markdown markers, so its text indexes no message positions; the selection is
    // the second visible `beta`, which is the second `beta` in the source, not the first.
    const row = renderMessage('beta or beta')
    selectText(row, 8, 12)

    const fragment = measureSessionSelection(chatOf('**beta** or beta'), document.getSelection())

    expect(fragment?.text).toBe('beta')
    expect(fragment?.anchor.offsetHint).toBe(12)
  })

  it('anchors a quote-fork readable quote whose envelope repeats it in the source', () => {
    // A quote-fork child's first message shows the quote as readable text and again in its source card,
    // while the model-facing text also carries it inside the envelope. Selecting the readable quote must
    // still produce an anchor (the nested-fork entry), not fail closed.
    const quote = 'beta'
    const source = `preamble\n\n${quote}\n\n<quote_fork_source>{"quote":"${quote}","anchor":{"exact":"${quote}"}}</quote_fork_source>`
    const row = renderMessage(`preamble\n\n${quote}\n\ncard ${quote}`)
    selectText(row, row.textContent!.indexOf(quote), row.textContent!.indexOf(quote) + quote.length)

    const fragment = measureSessionSelection(chatOf(source), document.getSelection())

    expect(fragment?.text).toBe(quote)
    expect(fragment?.anchor.offsetHint).toBe(source.indexOf(quote))
  })

  it('fails closed when the selection is outside any rendered message', () => {
    renderMessage()
    const outside = document.createElement('p')
    outside.append(document.createTextNode(MESSAGE))
    document.body.append(outside)
    selectText(outside, 6, 10)

    expect(measureSessionSelection(chat, document.getSelection())).toBeNull()
  })
})
