import type { Presenter } from './types.js'
import { twitter as adapter } from '../../adapters/twitter.js'
import { ownClicks, setText, wrongButton, syncWrong } from './dom.js'
import type { Handlers } from './types.js'

const BOX = 'sift-x'
const handlers = new WeakMap<Element, Handlers>()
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
  card.append(label, wrongButton('sift-x__btn sift-x__wrong', () => handlers.get(box)?.wrong()), btn)
  box.append(card)
  ownClicks(btn, () => handlers.get(box)?.toggle())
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
    handlers.set(box, on)
    setText(box.querySelector('.sift-x__label'), `This post is hidden by Sift: ${h.label}`)
    const btn = box.querySelector('button:not(.sift-x__wrong)')!
    setText(btn, h.revealed ? 'Hide' : 'Show')
    btn.setAttribute('aria-expanded', String(h.revealed))
    syncWrong(box.querySelector<HTMLElement>('.sift-x__wrong'), h.label, h.revealed)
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
