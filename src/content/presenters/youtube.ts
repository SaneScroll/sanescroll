import type { Presenter } from './types.js'
import { ownClicks, setText } from './dom.js'

const ROW = 'sift-yt-row'
const toggles = new WeakMap<Element, () => void>()

/** YouTube has no hidden-comment state of its own, so this is drawn in the
 *  comment's own metadata type: secondary text, and a "Read more"-style
 *  control. */
function build(): HTMLElement {
  const row = document.createElement('div')
  row.className = ROW
  row.setAttribute('role', 'group')
  const text = document.createElement('span')
  text.className = `${ROW}__text`
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = `${ROW}__btn`
  ownClicks(btn, () => toggles.get(row)?.())
  row.append(text, btn)
  return row
}

export const youtubePresenter: Presenter = {
  render(node, h, on) {
    let row = node.querySelector<HTMLElement>(`:scope > .${ROW}`)
    if (!row) {
      row = build()
      node.prepend(row)
    }
    toggles.set(row, on.toggle)
    const veil = !h.revealed && h.action === 'blur'
    setText(row.firstElementChild, `${h.revealed ? 'Filtered' : veil ? 'Comment blurred' : 'Comment hidden'} · ${h.label}`)
    const btn = row.querySelector('button')!
    setText(btn, h.revealed ? 'Hide' : 'Show')
    btn.setAttribute('aria-expanded', String(h.revealed))
    row.setAttribute('aria-label', `Hidden by Sift: ${h.label}`)
    row.classList.toggle(`${ROW}--open`, h.revealed)
    node.classList.toggle('sift-yt-hid', !h.revealed && !veil)
    node.classList.toggle('sift-yt-blur', veil)
  },
  clear(node) {
    node.querySelector(`:scope > .${ROW}`)?.remove()
    node.classList.remove('sift-yt-hid', 'sift-yt-blur')
  }
}
