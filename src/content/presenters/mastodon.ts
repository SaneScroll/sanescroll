import type { Presenter, Handlers } from './types.js'
import { generic } from './generic.js'
import { mastodon as adapter } from '../../adapters/mastodon.js'
import { ownClicks, setText, wrongButton, syncWrong } from './dom.js'

const BANNER = 'sift-masto'
const fallback = generic(adapter)
const handlers = new WeakMap<Element, Handlers>()

/** Mastodon's own filter banner markup. Reusing its classes lets the instance
 *  stylesheet theme it: every colour scheme, high contrast, and most forks. */
function build(): HTMLElement {
  const box = document.createElement('div')
  box.className = `content-warning content-warning--filter ${BANNER}`
  const p = document.createElement('p')
  p.append('Hidden by Sift: “')
  const name = document.createElement('span')
  name.className = 'filter-name'
  p.append(name, '”')
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'link-button'
  box.append(p, btn, wrongButton('link-button sift-masto__wrong', () => handlers.get(box)?.wrong()))
  // Mastodon forwards a click anywhere on the banner to its button.
  ownClicks(box, () => handlers.get(box)?.toggle())
  return box
}

export const mastodonPresenter: Presenter = {
  render(node, h, on) {
    const status = node.querySelector('.status')
    const info = status?.querySelector(':scope > .status__info')
    if (!status || !info) {
      // Off-screen posts are placeholders (a bare wrapper at opacity 0) until
      // scrolled to; the real status replaces them and gets the banner then.
      if (node.querySelector('.status__wrapper')) return
      return fallback.render(node, h, on)
    }
    fallback.clear(node)
    let box = status.querySelector<HTMLElement>(`:scope > .${BANNER}`)
    if (!box) {
      box = build()
      info.after(box)
    }
    handlers.set(box, on)
    setText(box.querySelector('.filter-name'), h.label)
    const btn = box.querySelector('button:not(.sift-masto__wrong)')!
    setText(btn, h.revealed ? 'Hide post' : 'Show anyway')
    btn.setAttribute('aria-expanded', String(h.revealed))
    syncWrong(box.querySelector<HTMLElement>('.sift-masto__wrong'), h.label, h.revealed)
    // j/k focus `.status__wrapper`; hiding it, or the article, strands the
    // keyboard. Only the parts between header and action bar go.
    status.classList.toggle('sift-masto-hid', !h.revealed && h.action === 'collapse')
    status.classList.toggle('sift-masto-blur', !h.revealed && h.action === 'blur')
  },
  clear(node) {
    const status = node.querySelector('.status')
    if (!status) return fallback.clear(node)
    status.querySelector(`:scope > .${BANNER}`)?.remove()
    status.classList.remove('sift-masto-hid', 'sift-masto-blur')
  }
}
