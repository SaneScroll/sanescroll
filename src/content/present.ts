import { hostTheme, applyTheme } from './theme.js'

/**
 * How a hidden post is presented. Every platform already ships a content
 * warning of its own -- Bluesky's label row, Mastodon's CW, X's sensitive
 * media scrim -- and readers recognise those, so the strip copies that idiom
 * instead of inventing a new one.
 */
export type Action = 'collapse' | 'blur'

const STRIP = 'sift-strip'
const EYE = 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z'

function icon(): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', 'sift-strip__icon')
  svg.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  p.setAttribute('d', EYE)
  const slash = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  slash.setAttribute('d', 'M3 3l18 18')
  for (const el of [p, slash]) {
    el.setAttribute('fill', 'none')
    el.setAttribute('stroke', 'currentColor')
    el.setAttribute('stroke-width', '1.8')
    el.setAttribute('stroke-linecap', 'round')
    svg.append(el)
  }
  return svg
}

function strip(label: string, onShow: () => void): HTMLElement {
  const el = document.createElement('div')
  el.className = STRIP
  el.setAttribute('role', 'group')
  el.setAttribute('aria-label', `Post hidden because it matched ${label}`)

  const text = document.createElement('span')
  text.className = 'sift-strip__text'
  text.append('Hidden · ')
  const cat = document.createElement('span')
  cat.className = 'sift-strip__cat'
  cat.textContent = label
  text.append(cat)

  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'sift-strip__btn'
  btn.textContent = 'Show'
  // Feeds put a navigation handler on the whole card, so a bare click here
  // opens the post the reader was trying to peek at.
  for (const ev of ['click', 'mousedown', 'pointerdown', 'touchstart'] as const) {
    btn.addEventListener(ev, (e) => {
      e.stopPropagation()
      e.preventDefault()
      if (ev === 'click') onShow()
    })
  }

  el.append(icon(), text, btn)
  return el
}

/** A table row cannot host a div: the parser hoists it out of the table. */
function hosted(target: Element, el: HTMLElement): Element {
  if (target.tagName !== 'TR') return el
  const td = document.createElement('td')
  td.colSpan = 99
  td.className = 'sift-strip__cell'
  td.append(el)
  return td
}

export function present(
  target: Element,
  label: string,
  action: Action,
  onShow: () => void
): void {
  if (target.querySelector(`.${STRIP}`)) return
  // A veil needs a box to cover; a table row has no usable one.
  if (target.tagName === 'TR') action = 'collapse'
  const el = strip(label, onShow)
  applyTheme(el, hostTheme(target))
  target.classList.add(action === 'blur' ? 'sift-veiled' : 'sift-collapsed')
  if (action === 'blur') {
    el.classList.add('sift-strip--veil')
    // An absolutely positioned strip needs the post to be its containing
    // block; taking over a host that already positions itself would move it.
    if (getComputedStyle(target).position === 'static') {
      target.classList.add('sift-anchor')
    }
  }
  target.prepend(hosted(target, el))
}

export function clear(target: Element): void {
  target.classList.remove('sift-collapsed', 'sift-veiled', 'sift-anchor')
  const el = target.querySelector(`.${STRIP}`)
  const cell = el?.closest('.sift-strip__cell')
  ;(cell ?? el)?.remove()
}
