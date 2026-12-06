import { ownClicks, setText, wrongButton, syncWrong } from '../kit/index.js'
import type { Presenter, Handlers, Hidden } from '../kit/index.js'

const ROW = 'cleanscroll-yt-row'
const CARD = 'cleanscroll-yt-card'

/** Cards that stand in a grid, where the stand-in keeps the thumbnail's
 *  shape so the row does not jump; everywhere else a card is a list row. */
const UPRIGHT = new Set(['YTD-RICH-ITEM-RENDERER', 'YTD-GRID-VIDEO-RENDERER', 'YTD-REEL-ITEM-RENDERER', 'YTM-SHORTS-LOCKUP-VIEW-MODEL-V2', 'YTM-SHORTS-LOCKUP-VIEW-MODEL'])

/** A comment has no hidden state of its own on YouTube, so it gets a line in
 *  the comment's metadata type: secondary text and a "Read more"-style
 *  control. A video gets YouTube's own "Video removed" card from "Not
 *  interested": the card's slot, a tonal box and a pill button. */
export function present(): Presenter {
  const handlers = new WeakMap<Element, Handlers>()

  function build(cls: string, pill: boolean): HTMLElement {
    const box = document.createElement('div')
    box.className = cls
    box.setAttribute('role', 'group')
    const text = document.createElement('span')
    text.className = `${cls}__text`
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `${cls}__btn`
    ownClicks(btn, () => handlers.get(box)?.toggle())
    const wrong = wrongButton(`${cls}__btn ${cls}__wrong`, () => handlers.get(box)?.wrong())
    if (pill) {
      const actions = document.createElement('div')
      actions.className = `${cls}__actions`
      actions.append(btn, wrong)
      box.append(text, actions)
    } else {
      box.append(text, btn, wrong)
    }
    return box
  }

  function draw(post: Element, cls: string, h: Hidden, on: Handlers, hidden: string): void {
    let box = post.querySelector<HTMLElement>(`:scope > .${cls}`)
    if (!box) {
      box = build(cls, cls === CARD)
      post.prepend(box)
    }
    handlers.set(box, on)
    const veil = !h.revealed && h.action === 'blur'
    setText(box.firstElementChild, `${h.revealed ? 'Filtered' : veil ? hidden.replace('hidden', 'blurred') : hidden} · ${h.label}`)
    const btn = box.querySelector(`button:not(.${cls}__wrong)`)!
    setText(btn, h.revealed ? 'Hide' : 'Show')
    btn.setAttribute('aria-expanded', String(h.revealed))
    syncWrong(box.querySelector<HTMLElement>(`.${cls}__wrong`), h.label, h.revealed)
    box.setAttribute('aria-label', `Hidden by CleanScroll: ${h.label}`)
    box.classList.toggle(`${cls}--open`, h.revealed)
    box.classList.toggle(`${cls}--veil`, veil)
    post.classList.toggle('cleanscroll-yt-hid', !h.revealed && !veil)
    post.classList.toggle('cleanscroll-yt-blur', veil)
  }

  return {
    render(post, h, on) {
      if (post.tagName === 'YTD-COMMENT-THREAD-RENDERER') return draw(post, ROW, h, on, 'Comment hidden')
      const short = !!post.querySelector('ytm-shorts-lockup-view-model, a[href^="/shorts/"]') || post.tagName.startsWith('YTM-SHORTS')
      post.classList.toggle('cleanscroll-yt-upright', UPRIGHT.has(post.tagName))
      post.classList.toggle('cleanscroll-yt-tall', short)
      draw(post, CARD, h, on, short ? 'Short hidden' : 'Video hidden')
    },
    clear(post) {
      post.querySelector(`:scope > .${ROW}, :scope > .${CARD}`)?.remove()
      post.classList.remove('cleanscroll-yt-hid', 'cleanscroll-yt-blur', 'cleanscroll-yt-upright', 'cleanscroll-yt-tall')
    }
  }
}
