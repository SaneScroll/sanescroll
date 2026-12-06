import type { Credit } from '../types.js'

/** Marks every control that shows or re-hides a post, whichever site drew it. */
export const TOGGLE_ATTR = 'data-cleanscroll-toggle'

/** Feeds put a navigation handler on the whole card, so a bare click on our
 *  control would also open the post the reader was trying to peek at. */
export function ownClicks(el: HTMLElement, onClick: () => void, mark = TOGGLE_ATTR): void {
  el.setAttribute(mark, '')
  for (const ev of ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart'] as const) {
    el.addEventListener(ev, (e) => {
      e.stopPropagation()
      if (ev === 'click') {
        e.preventDefault()
        onClick()
      }
    })
  }
  el.addEventListener('keydown', (e) => {
    if (el.tagName === 'BUTTON' || (e.key !== 'Enter' && e.key !== ' ')) return
    e.preventDefault()
    e.stopPropagation()
    onClick()
  })
}

/** Marks the "Not about <topic>" control, offered once a hidden post is open. */
export const WRONG_ATTR = 'data-cleanscroll-wrong'

export function wrongButton(cls: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = cls
  ownClicks(b, onClick, WRONG_ATTR)
  return b
}

/** Only an opened post offers the correction: the reader has to have seen it. */
export function syncWrong(el: HTMLElement | null | undefined, label: string, open: boolean): void {
  if (!el) return
  setText(el, `Not about ${label}`)
  el.hidden = !open
}

const SVG = 'http://www.w3.org/2000/svg'

export function icon(d: string, cls: string, size = 20): SVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('class', cls)
  svg.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS(SVG, 'path')
  p.setAttribute('d', d)
  p.setAttribute('fill-rule', 'evenodd')
  p.setAttribute('clip-rule', 'evenodd')
  svg.append(p)
  return svg
}

/** Bluesky's EyeSlash (MIT, bluesky-social/social-app). */
export const EYE_SLASH =
  'M2.293 2.293a1 1 0 0 1 1.414 0L7.335 5.92l.03.03 3.22 3.222 4.243 4.242 3.22 3.22.03.03 3.63 3.629a1 1 0 0 1-1.415 1.414l-3.09-3.09c-2.65 1.478-5.625 1.778-8.421.869-3.039-.987-5.779-3.37-7.67-7.027a1 1 0 0 1 0-.918c1.086-2.1 2.452-3.78 3.996-5.019L2.293 3.707a1 1 0 0 1 0-1.414Zm4.24 5.654 2.021 2.021a4 4 0 0 0 5.478 5.478l1.688 1.688c-2.042.982-4.246 1.124-6.32.45-2.34-.76-4.594-2.586-6.265-5.584.97-1.739 2.135-3.083 3.398-4.053Zm3.535 3.535 2.45 2.45a2 2 0 0 1-2.45-2.45Zm.81-5.405c3.573-.49 7.45 1.369 9.987 5.923a14.797 14.797 0 0 1-1.347 2.02 1 1 0 1 0 1.564 1.247 17.078 17.078 0 0 0 1.806-2.808 1 1 0 0 0 0-.918c-2.833-5.479-7.584-8.088-12.281-7.446a1 1 0 0 0 .271 1.982Z'

/** Finds our element under `parent`, creating it with `make` when the host's
 *  re-render has dropped it. */
export function ensure<T extends Element>(parent: Element, cls: string, make: () => T, place: (el: T) => void): T {
  let el = parent.querySelector<T>(`:scope > .${cls}`)
  if (!el) {
    el = make()
    place(el)
  }
  return el
}

export function setText(el: Element | null, text: string): void {
  if (el && el.textContent !== text) el.textContent = text
}

/** Where CleanScroll's name appears on a post: in a tooltip, never on the card. */
export const BY = 'Filtered by CleanScroll'

/** The words on a hidden post, the same on every site: quiet, and in the
 *  site's own casing where it has one. */
export function filtered(label: string, lower = false): string {
  return `${lower ? 'filtered' : 'Filtered'} · ${label}`
}

/** Who and where a post is from, as far as is known: "Ana (@ana)", "r/rust",
 *  "github.com". Joined with the site's separator; empty when nothing is. */
export function credit(from: Credit | undefined, parts: ('who' | 'community' | 'domain')[], sep = ' · '): string {
  if (!from) return ''
  const at = from.handle ? `@${from.handle.replace(/^@/, '')}` : ''
  const out: string[] = []
  for (const p of parts) {
    if (p === 'who') {
      const who = from.author && at && from.author !== at ? `${from.author} (${at})` : from.author || at
      if (who) out.push(who)
    }
    if (p === 'community' && from.community) out.push(from.community)
    if (p === 'domain' && from.domain) out.push(from.domain.replace(/^www\./, ''))
  }
  return out.join(sep)
}
