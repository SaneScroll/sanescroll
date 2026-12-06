import { ownClicks, setText, wrongButton, syncWrong } from '../kit/index.js'
import type { Site, Presenter, Handlers } from '../kit/index.js'

const BOX = 'cleanscroll-x'

/**
 * X's tombstone ("This Post is from an account you muted. View"): a rounded,
 * tinted box in the secondary text colour with the action on the right. The
 * collapse lands on the cell's first child, the node X's virtual list
 * measures, the same one Control Panel for Twitter hides.
 */
export function present(site: Site): Presenter {
  const handlers = new WeakMap<Element, Handlers>()
  const targetOf = (post: Element) => site.target?.(post) ?? post

  function build(): HTMLElement {
    const box = document.createElement('div')
    box.className = BOX
    const card = document.createElement('div')
    card.className = 'cleanscroll-x__card'
    const label = document.createElement('span')
    label.className = 'cleanscroll-x__label'
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'cleanscroll-x__btn'
    card.append(label, wrongButton('cleanscroll-x__btn cleanscroll-x__wrong', () => handlers.get(box)?.wrong()), btn)
    box.append(card)
    ownClicks(btn, () => handlers.get(box)?.toggle())
    return box
  }

  return {
    render(post, h, on) {
      const target = targetOf(post)
      let box = target.querySelector<HTMLElement>(`:scope > .${BOX}`)
      if (!box) {
        box = build()
        target.prepend(box)
      }
      handlers.set(box, on)
      setText(box.querySelector('.cleanscroll-x__label'), `This post is hidden by CleanScroll: ${h.label}`)
      const btn = box.querySelector('button:not(.cleanscroll-x__wrong)')!
      setText(btn, h.revealed ? 'Hide' : 'Show')
      btn.setAttribute('aria-expanded', String(h.revealed))
      syncWrong(box.querySelector<HTMLElement>('.cleanscroll-x__wrong'), h.label, h.revealed)
      box.classList.toggle('cleanscroll-x--open', h.revealed)
      target.classList.toggle('cleanscroll-x-hid', !h.revealed && h.action === 'collapse')
      target.classList.toggle('cleanscroll-x-blur', !h.revealed && h.action === 'blur')
    },
    clear(post) {
      const target = targetOf(post)
      target.querySelector(`:scope > .${BOX}`)?.remove()
      target.classList.remove('cleanscroll-x-hid', 'cleanscroll-x-blur')
    }
  }
}
