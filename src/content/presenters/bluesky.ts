import type { Presenter } from './types.js'
import { generic } from './generic.js'
import { bluesky as adapter } from '../../adapters/bluesky.js'
import { ownClicks, icon, setText, EYE_SLASH } from './dom.js'

const ROW = 'sift-bsky'
const fallback = generic(adapter)
const toggles = new WeakMap<Element, () => void>()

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
  ownClicks(row, () => toggles.get(row)?.())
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
    toggles.set(row, on.toggle)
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
    region.classList.remove('sift-bsky-hid', 'sift-bsky-blur')
  }
}
