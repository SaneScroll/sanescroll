import type { Presenter, Handlers } from './types.js'
import { generic } from './generic.js'
import { bluesky as adapter } from '../../adapters/bluesky.js'
import { ownClicks, icon, setText, EYE_SLASH, wrongButton, syncWrong } from './dom.js'

const ROW = 'sift-bsky'
const fallback = generic(adapter)
const handlers = new WeakMap<Element, Handlers>()

function build(): HTMLElement {
  const row = document.createElement('div')
  row.className = ROW
  row.setAttribute('role', 'button')
  row.tabIndex = 0
  const label = document.createElement('span')
  label.className = 'sift-bsky__label'
  const toggle = document.createElement('span')
  toggle.className = 'sift-bsky__toggle'
  row.append(icon(EYE_SLASH, 'sift-bsky__icon'), label, toggle)
  ownClicks(row, () => handlers.get(row)?.toggle())
  return row
}

/**
 * Bluesky's ContentHider: header and action bar stay, and only the body is
 * swapped for a tinted row. `contentHider-post` wraps the body on every feed
 * post, moderated or not, so the row goes where Bluesky's own would.
 */
export const blueskyPresenter: Presenter = {
  render(node, h, on) {
    const region = node.querySelector('[data-testid="contentHider-post"]')
    if (!region) return fallback.render(node, h, on)
    let row = region.querySelector<HTMLElement>(`:scope > .${ROW}`)
    if (!row) {
      row = build()
      region.prepend(row)
    }
    handlers.set(row, on)
    // A sibling, not a child: the row is itself a button.
    let wrong = region.querySelector<HTMLElement>(':scope > .sift-bsky__wrong')
    if (!wrong) {
      const r = row
      wrong = wrongButton('sift-bsky__wrong', () => handlers.get(r)?.wrong())
      row.after(wrong)
    }
    syncWrong(wrong, h.label, h.revealed)
    setText(row.querySelector('.sift-bsky__label'), `Hidden: ${h.label}`)
    setText(row.querySelector('.sift-bsky__toggle'), h.revealed ? 'Hide' : 'Show')
    row.setAttribute('aria-expanded', String(h.revealed))
    row.setAttribute('aria-label', `${h.revealed ? 'Hide' : 'Show'} post hidden by Sift: ${h.label}`)
    region.classList.toggle('sift-bsky-hid', !h.revealed && h.action === 'collapse')
    region.classList.toggle('sift-bsky-blur', !h.revealed && h.action === 'blur')
  },
  clear(node) {
    const region = node.querySelector('[data-testid="contentHider-post"]')
    if (!region) return fallback.clear(node)
    region.querySelector(`:scope > .${ROW}`)?.remove()
    region.querySelector(':scope > .sift-bsky__wrong')?.remove()
    region.classList.remove('sift-bsky-hid', 'sift-bsky-blur')
  }
}
