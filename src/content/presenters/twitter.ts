import type { Presenter } from './types.js'
import { twitter as adapter } from '../../adapters/twitter.js'
import { ownClicks, setText } from './dom.js'

const BOX = 'sift-x'
const toggles = new WeakMap<Element, () => void>()
const targetOf = (node: Element) => adapter.target?.(node) ?? node

function build(): HTMLElement {
  const box = document.createElement('div')
  box.className = BOX
  const card = document.createElement('div')
  card.className = 'sift-x__card'
  const label = document.createElement('span')
  label.className = 'sift-x__label'
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'sift-x__btn'
  card.append(label, btn)
  box.append(card)
  ownClicks(btn, () => toggles.get(box)?.())
  return box
}

/**
 * X's tombstone ("This Post is from an account you muted. View"): a rounded,
 * tinted box in the secondary text colour with the action on the right. The
 * collapse lands on the cell's first child, the node X's virtual list
 * measures, the same one Control Panel for Twitter hides.
 */
export const twitterPresenter: Presenter = {
  render(node, h, on) {
    const target = targetOf(node)
    let box = target.querySelector<HTMLElement>(`:scope > .${BOX}`)
    if (!box) {
      box = build()
      target.prepend(box)
    }
    toggles.set(box, on.toggle)
    setText(box.querySelector('.sift-x__label'), `This post is hidden by Sift: ${h.label}`)
    const btn = box.querySelector('button')!
    setText(btn, h.revealed ? 'Hide' : 'Show')
    btn.setAttribute('aria-expanded', String(h.revealed))
    box.classList.toggle('sift-x--open', h.revealed)
    target.classList.toggle('sift-x-hid', !h.revealed && h.action === 'collapse')
    target.classList.toggle('sift-x-blur', !h.revealed && h.action === 'blur')
  },
  clear(node) {
    const target = targetOf(node)
    target.querySelector(`:scope > .${BOX}`)?.remove()
    target.classList.remove('sift-x-hid', 'sift-x-blur')
  }
}
