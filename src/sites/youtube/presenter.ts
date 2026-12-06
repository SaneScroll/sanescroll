import { ownClicks, setText, wrongButton, syncWrong, BY, filtered, credit } from '../kit/index.js'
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
    box.title = BY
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

  /** `at` is where the stand-in goes: the start of a card, or under a
   *  comment's author line. */
  function draw(post: Element, at: Element, cls: string, h: Hidden, on: Handlers, lead: string): HTMLElement {
    let box = post.querySelector<HTMLElement>(`.${cls}`)
    if (box && box.previousElementSibling !== (at === post ? null : at)) {
      box.remove()
      box = null
    }
    if (!box) {
      box = build(cls, cls === CARD)
      if (at === post) post.prepend(box)
      else at.after(box)
    }
    handlers.set(box, on)
    const veil = !h.revealed && h.action === 'blur'
    setText(box.firstElementChild, lead ? `${lead} · ${filtered(h.label)}` : filtered(h.label))
    const btn = box.querySelector(`button:not(.${cls}__wrong)`)!
    setText(btn, h.revealed ? 'Hide' : 'Show')
    btn.setAttribute('aria-expanded', String(h.revealed))
    syncWrong(box.querySelector<HTMLElement>(`.${cls}__wrong`), h.label, h.revealed)
    box.setAttribute('aria-label', `${filtered(h.label)}, by CleanScroll`)
    box.classList.toggle(`${cls}--open`, h.revealed)
    box.classList.toggle(`${cls}--veil`, veil)
    post.classList.toggle('cleanscroll-yt-blur', veil)
    return box
  }

  return {
    render(post, h, on) {
      if (post.tagName === 'YTD-COMMENT-THREAD-RENDERER') {
        // The commenter and the time stay; the words, actions and replies fold.
        const head = post.querySelector(':scope > #comment #header')
        draw(post, head ?? post, ROW, h, on, '')
        post.classList.toggle('cleanscroll-yt-fold', !!head && !h.revealed && h.action !== 'blur')
        post.classList.toggle('cleanscroll-yt-hid', !head && !h.revealed && h.action !== 'blur')
        return
      }
      const short = !!post.querySelector('ytm-shorts-lockup-view-model, a[href^="/shorts/"]') || post.tagName.startsWith('YTM-SHORTS')
      post.classList.toggle('cleanscroll-yt-upright', UPRIGHT.has(post.tagName))
      post.classList.toggle('cleanscroll-yt-tall', short)
      draw(post, post, CARD, h, on, credit(h.from, ['who']))
      post.classList.toggle('cleanscroll-yt-hid', !h.revealed && h.action !== 'blur')
    },
    clear(post) {
      post.querySelector(`.${ROW}, :scope > .${CARD}`)?.remove()
      post.classList.remove('cleanscroll-yt-hid', 'cleanscroll-yt-fold', 'cleanscroll-yt-blur', 'cleanscroll-yt-upright', 'cleanscroll-yt-tall')
    },
    intact(post) {
      return !!post.querySelector(`.${ROW}, :scope > .${CARD}`)
    }
  }
}
