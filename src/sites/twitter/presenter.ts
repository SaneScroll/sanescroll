import { ownClicks, setText, wrongButton, syncWrong, BY, filtered, credit } from '../kit/index.js'
import type { Site, Presenter, Handlers } from '../kit/index.js'
import type { NativeMenu } from '../types.js'

const BOX = 'sanescroll-x'
/** On the post while it is folded or veiled. */
const FOLD = 'sanescroll-x-fold'
const VEIL = 'sanescroll-x-veil'
/** Veiled with no header to keep: everything but the tombstone blurs. */
const VEIL_ALL = 'sanescroll-x-veil-all'
/** On the header row and every node above it: what stays in sight. Whatever
 *  follows one of these is what the post says, and is hidden. */
const KEEP = 'sanescroll-x-keep'

const HEAD = '[data-testid="User-Name"]'
const BODY = '[data-testid="tweetText"], [data-testid="tweetPhoto"], [role="group"], div[lang]'

/**
 * Keeps who posted and hides what they said. The avatar, name, @handle and
 * time stay where X put them; under them, in place of the text, media and
 * actions, sits X's own tinted tombstone ("This Post is from an account you
 * muted. View"), saying what it was filtered as. Where the header cannot be
 * told from the body, the tombstone takes the whole post and names the
 * author itself.
 */
export function present(site: Site): Presenter {
  const handlers = new WeakMap<Element, Handlers>()
  const targetOf = (post: Element) => site.target?.(post) ?? post

  function build(): HTMLElement {
    const box = document.createElement('div')
    box.className = BOX
    box.title = BY
    const card = document.createElement('div')
    card.className = 'sanescroll-x__card'
    const label = document.createElement('span')
    label.className = 'sanescroll-x__label'
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'sanescroll-x__btn'
    card.append(label, wrongButton('sanescroll-x__btn sanescroll-x__wrong', () => handlers.get(box)?.wrong()), btn)
    box.append(card)
    ownClicks(btn, () => handlers.get(box)?.toggle())
    return box
  }

  /** The row holding the author: the highest node over the name that holds
   *  none of the post's body. Null when the two cannot be told apart. */
  function headRow(post: Element, target: Element): Element | null {
    const head = post.querySelector(HEAD)
    const body = post.querySelector(BODY)
    if (!head || !body || head.contains(body)) return null
    let row = head
    while (row.parentElement && row.parentElement !== target && !row.parentElement.contains(body)) row = row.parentElement
    return row.parentElement?.contains(body) ? row : null
  }

  function unfold(target: Element): void {
    target.classList.remove(FOLD, VEIL, VEIL_ALL, 'sanescroll-x-hid')
    for (const el of target.querySelectorAll(`.${KEEP}`)) el.classList.remove(KEEP)
  }

  return {
    render(post, h, on) {
      const target = targetOf(post)
      const row = headRow(post, target)
      let box = target.querySelector<HTMLElement>(`.${BOX}`)
      if (box && (row ? box.previousElementSibling !== row : box.parentElement !== target)) {
        box.remove()
        box = null
      }
      if (!box) {
        box = build()
        if (row) row.after(box)
        else target.prepend(box)
      }
      handlers.set(box, on)

      unfold(target)
      const shut = !h.revealed
      if (row) {
        for (let el: Element | null = row; el && el !== target; el = el.parentElement) el.classList.add(KEEP)
        target.classList.toggle(FOLD, shut && h.action === 'collapse')
        target.classList.toggle(VEIL, shut && h.action === 'blur')
      } else {
        // No header to keep: the tombstone stands for the whole post.
        target.classList.toggle('sanescroll-x-hid', shut && h.action === 'collapse')
        target.classList.toggle(VEIL_ALL, shut && h.action === 'blur')
      }

      const who = row ? '' : credit(h.from, ['who'])
      setText(box.querySelector('.sanescroll-x__label'), who ? `${who} · ${filtered(h.label)}` : filtered(h.label))
      const btn = box.querySelector('button:not(.sanescroll-x__wrong)')!
      setText(btn, h.revealed ? 'Hide' : 'Show')
      btn.setAttribute('aria-expanded', String(h.revealed))
      syncWrong(box.querySelector<HTMLElement>('.sanescroll-x__wrong'), h.label, h.revealed)
      box.classList.toggle('sanescroll-x--open', h.revealed)
      box.classList.toggle('sanescroll-x--inline', !!row)
    },
    clear(post) {
      const target = targetOf(post)
      target.querySelector(`.${BOX}`)?.remove()
      unfold(target)
    },
    intact(post) {
      const target = targetOf(post)
      const box = target.querySelector(`.${BOX}`)
      return !!box && (box.parentElement === target || !!box.previousElementSibling?.classList.contains(KEEP))
    }
  }
}

/** X's "…" on each post: a role=menu in #layers, items drawn by class. */
export const menu: NativeMenu = {
  trigger: '[data-testid="caret"]',
  find: (doc) => doc.querySelector('#layers [role="menu"]'),
  model: (m) => { const items = m.querySelectorAll('[role="menuitem"]'); return items[items.length - 1] ?? null },
  after: (m) => m.querySelector('[role="menuitem"]')
}
