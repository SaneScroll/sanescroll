import { strip, ownClicks, setText, wrongButton, syncWrong, WRONG_ATTR, BY, filtered } from '../kit/index.js'
import type { Site, Presenter, Handlers, Hidden } from '../kit/index.js'
import type { NativeMenu } from '../types.js'

/** 4.x: the client's own filter banner. */
const BANNER = 'sanescroll-masto'
/** 5.0: the callout the client draws for a content warning. */
const CALLOUT = 'sanescroll-masto5'

/**
 * A hidden post looks like one Mastodon hid itself, in whichever client the
 * instance runs. Both reuse the client's own classes, so the instance's theme
 * reaches them: every colour scheme, high contrast, and most forks.
 *
 *   5.0   the content-warning callout above the post's body, which is hidden
 *         the way the client hides a filtered post, or veiled the way it
 *         veils a content warning
 *   4.x   the "Filtered" banner under the header
 *
 * The header and the action bar stay: j/k focus moves through posts, and
 * hiding a whole post strands the keyboard.
 */
export function present(site: Site): Presenter {
  const fallback = strip(site)
  const handlers = new WeakMap<Element, Handlers>()

  function banner(): HTMLElement {
    const box = document.createElement('div')
    box.className = `content-warning content-warning--filter ${BANNER}`
    const p = document.createElement('p')
    p.title = BY
    p.append('Filtered · ')
    const name = document.createElement('span')
    name.className = 'filter-name'
    p.append(name)
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'link-button'
    box.append(p, btn, wrongButton('link-button sanescroll-masto__wrong', () => handlers.get(box)?.wrong()))
    // Mastodon forwards a click anywhere on the banner to its button.
    ownClicks(box, () => handlers.get(box)?.toggle())
    return box
  }

  function button(look: 'tonal' | 'ghost'): HTMLButtonElement {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = `_comp_button__base _comp_button__sm _comp_button__neutral _comp_button__${look}`
    const label = document.createElement('span')
    label.className = '_comp_button__label'
    b.append(label)
    return b
  }

  function callout(): HTMLElement {
    const box = document.createElement('div')
    box.className = `${CALLOUT} _comp_callout_redesign__rootLarge`
    box.setAttribute('role', 'group')
    // The client leaves clicks on these to the control rather than opening the post.
    box.setAttribute('data-interactive-post-content', 'true')
    const content = document.createElement('div')
    content.className = '_comp_callout_redesign__content'
    const text = document.createElement('div')
    text.className = '_comp_callout_redesign__textWrapper'
    text.append(document.createElement('div'))
    content.append(text)
    const actions = document.createElement('div')
    actions.className = '_comp_callout_redesign__actions'
    const show = button('tonal')
    ownClicks(show, () => handlers.get(box)?.toggle())
    const wrong = button('ghost')
    wrong.classList.add(`${CALLOUT}__wrong`)
    ownClicks(wrong, () => handlers.get(box)?.wrong(), WRONG_ATTR)
    // The toggle stays last, so it is where it was after a click.
    actions.append(wrong, show)
    box.append(content, actions)
    return box
  }

  /** 5.0. The classes go on the feed's article, which the client does not
   *  re-render; its own nodes inside are put back on every repaint. */
  function drawCallout(post: Element, main: Element, h: Hidden, on: Handlers): void {
    let box = main.querySelector<HTMLElement>(`:scope > .${CALLOUT}`)
    if (!box) {
      box = callout()
      main.prepend(box)
    }
    handlers.set(box, on)
    const veil = !h.revealed && h.action === 'blur'
    setText(box.querySelector('._comp_callout_redesign__textWrapper > div'), filtered(h.label))
    const wrong = box.querySelector<HTMLElement>(`.${CALLOUT}__wrong`)
    const show = box.querySelector<HTMLElement>(`._comp_callout_redesign__actions > button:not(.${CALLOUT}__wrong)`)
    setText(show!.firstElementChild, h.revealed ? 'Hide post' : 'Show post')
    show!.setAttribute('aria-expanded', String(h.revealed))
    setText(wrong!.firstElementChild, `Not about ${h.label}`)
    wrong!.hidden = !h.revealed
    post.classList.toggle(`${CALLOUT}-hid`, !h.revealed && !veil)
    post.classList.toggle(`${CALLOUT}-blur`, veil)
  }

  function drawBanner(status: Element, info: Element, h: Hidden, on: Handlers): void {
    let box = status.querySelector<HTMLElement>(`:scope > .${BANNER}`)
    if (!box) {
      box = banner()
      info.after(box)
    }
    handlers.set(box, on)
    setText(box.querySelector('.filter-name'), h.label)
    const btn = box.querySelector('button:not(.sanescroll-masto__wrong)')!
    setText(btn, h.revealed ? 'Hide post' : 'Show anyway')
    btn.setAttribute('aria-expanded', String(h.revealed))
    syncWrong(box.querySelector<HTMLElement>('.sanescroll-masto__wrong'), h.label, h.revealed)
    status.classList.toggle(`${BANNER}-hid`, !h.revealed && h.action === 'collapse')
    status.classList.toggle(`${BANNER}-blur`, !h.revealed && h.action === 'blur')
  }

  return {
    render(post, h, on) {
      const main = post.querySelector('._comp_status__root > ._comp_status__mainWrapper')
      if (main) {
        fallback.clear(post)
        return drawCallout(post, main, h, on)
      }
      const status = post.querySelector('.status')
      const info = status?.querySelector(':scope > .status__info')
      if (status && info) {
        fallback.clear(post)
        return drawBanner(status, info, h, on)
      }
      // A placeholder for a post scrolled away: the real one replaces it, and
      // is drawn then.
      if (post.querySelector('article[data-id], .status__wrapper')) return
      fallback.render(post, h, on)
    },
    clear(post) {
      post.querySelector(`._comp_status__mainWrapper > .${CALLOUT}`)?.remove()
      post.classList.remove(`${CALLOUT}-hid`, `${CALLOUT}-blur`)
      const status = post.querySelector('.status')
      status?.querySelector(`:scope > .${BANNER}`)?.remove()
      status?.classList.remove(`${BANNER}-hid`, `${BANNER}-blur`)
      fallback.clear(post)
    }
  }
}

/** Mastodon's "…" on each post: a dropdown list of plain text items. */
export const menu: NativeMenu = {
  trigger: '.status__action-bar__dropdown button, .detailed-status__action-bar__dropdown button',
  find: (doc) => doc.querySelector('.dropdown-menu ul'),
  model: (m) => { const items = m.querySelectorAll(':scope > li.dropdown-menu__item'); return items[items.length - 1] ?? null },
  after: (m) => m.querySelector(':scope > li.dropdown-menu__item')
}
