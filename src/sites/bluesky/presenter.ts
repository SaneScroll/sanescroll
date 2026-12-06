import { strip, ownClicks, icon, setText, EYE_SLASH, wrongButton, syncWrong, BY, filtered } from '../kit/index.js'
import type { Site, Presenter, Handlers } from '../kit/index.js'

const ROW = 'cleanscroll-bsky'

/**
 * Bluesky's ContentHider: header and action bar stay, and only the body is
 * swapped for a tinted row. `contentHider-post` wraps the body on every feed
 * post, moderated or not, so the row goes where Bluesky's own would.
 */
export function present(site: Site): Presenter {
  const fallback = strip(site)
  const handlers = new WeakMap<Element, Handlers>()

  function build(): HTMLElement {
    const row = document.createElement('div')
    row.className = ROW
    row.setAttribute('role', 'button')
    row.tabIndex = 0
    const label = document.createElement('span')
    label.className = 'cleanscroll-bsky__label'
    const toggle = document.createElement('span')
    toggle.className = 'cleanscroll-bsky__toggle'
    row.append(icon(EYE_SLASH, 'cleanscroll-bsky__icon'), label, toggle)
    ownClicks(row, () => handlers.get(row)?.toggle())
    return row
  }

  return {
    render(post, h, on) {
      const region = post.querySelector('[data-testid="contentHider-post"]')
      if (!region) return fallback.render(post, h, on)
      let row = region.querySelector<HTMLElement>(`:scope > .${ROW}`)
      if (!row) {
        row = build()
        region.prepend(row)
      }
      handlers.set(row, on)
      // A sibling, not a child: the row is itself a button.
      let wrong = region.querySelector<HTMLElement>(':scope > .cleanscroll-bsky__wrong')
      if (!wrong) {
        const r = row
        wrong = wrongButton('cleanscroll-bsky__wrong', () => handlers.get(r)?.wrong())
        row.after(wrong)
      }
      syncWrong(wrong, h.label, h.revealed)
      setText(row.querySelector('.cleanscroll-bsky__label'), filtered(h.label))
      row.title = BY
      setText(row.querySelector('.cleanscroll-bsky__toggle'), h.revealed ? 'Hide' : 'Show')
      row.setAttribute('aria-expanded', String(h.revealed))
      row.setAttribute('aria-label', `${h.revealed ? 'Hide' : 'Show'} post, ${filtered(h.label)} by CleanScroll`)
      region.classList.toggle('cleanscroll-bsky-hid', !h.revealed && h.action === 'collapse')
      region.classList.toggle('cleanscroll-bsky-blur', !h.revealed && h.action === 'blur')
    },
    clear(post) {
      const region = post.querySelector('[data-testid="contentHider-post"]')
      if (!region) return fallback.clear(post)
      region.querySelector(`:scope > .${ROW}`)?.remove()
      region.querySelector(':scope > .cleanscroll-bsky__wrong')?.remove()
      region.classList.remove('cleanscroll-bsky-hid', 'cleanscroll-bsky-blur')
    }
  }
}
