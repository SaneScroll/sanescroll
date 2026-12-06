import type { Site, Presenter, Handlers } from '../types.js'
import { hostTheme, applyTheme } from './theme.js'
import { ownClicks, icon, setText, EYE_SLASH, wrongButton, syncWrong } from './dom.js'

const STRIP = 'sift-strip'

function build(): HTMLElement {
  const el = document.createElement('div')
  el.className = STRIP
  el.setAttribute('role', 'group')
  const text = document.createElement('span')
  text.className = 'sift-strip__text'
  const lead = document.createElement('span')
  lead.className = 'sift-strip__lead'
  lead.textContent = 'Hidden: '
  text.append(lead)
  const cat = document.createElement('span')
  cat.className = 'sift-strip__cat'
  text.append(cat)
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'sift-strip__btn'
  el.append(icon(EYE_SLASH, 'sift-strip__icon'), text, btn)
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

/** A post drawn as a box, with a border or a background of its own, that
 *  leaves its content no room inside the edge. */
function crampedBox(target: Element): boolean {
  const cs = getComputedStyle(target)
  const edged = parseFloat(cs.borderLeftWidth) > 0 || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.backgroundColor)
  return edged && parseFloat(cs.paddingLeft) < 8
}

/** The fallback for a site whose own markup we have not matched: a strip that
 *  borrows the host's colours, font and radius off the post itself. A new site
 *  works with this from its first commit; a native presenter replaces it. */
export function strip(site: Site): Presenter {
  const targetOf = (node: Element) => site.target?.(node) ?? node
  const handlers = new WeakMap<Element, Handlers>()
  return {
    render(node, h, on) {
      const target = targetOf(node)
      // A veil needs a box to cover; a table row has no usable one.
      const action = target.tagName === 'TR' ? 'collapse' : h.action
      let el = target.querySelector<HTMLElement>(`.${STRIP}`)
      if (!el) {
        el = build()
        const strip = el
        el.querySelector('.sift-strip__btn')!.before(wrongButton('sift-strip__btn sift-strip__wrong', () => handlers.get(strip)?.wrong()))
        if (target.tagName !== 'TR' && !crampedBox(target)) el.classList.add('sift-strip--flush')
        target.prepend(hosted(target, el))
      }
      handlers.set(el, on)
      const btn = el.querySelector<HTMLButtonElement>('.sift-strip__btn:not(.sift-strip__wrong)')!
      if (!btn.dataset.wired) {
        btn.dataset.wired = '1'
        const strip = el
        ownClicks(btn, () => handlers.get(strip)?.toggle())
      }
      setText(el.querySelector('.sift-strip__cat'), h.label)
      setText(btn, h.revealed ? 'Hide' : 'Show')
      syncWrong(el.querySelector<HTMLElement>('.sift-strip__wrong'), h.label, h.revealed)
      btn.setAttribute('aria-expanded', String(h.revealed))
      el.setAttribute('aria-label', `Hidden by Sift: ${h.label}`)
      const veiled = !h.revealed && action === 'blur'
      // The veil is the one part painted rather than inherited. Its colour is
      // read when it is drawn, and once more after the page has loaded, as a
      // post seen early can compute before the page's stylesheets apply.
      if (veiled && el.dataset.themed !== 'complete') {
        applyTheme(el, hostTheme(target))
        el.dataset.themed = document.readyState
      }
      el.classList.toggle('sift-strip--veil', veiled)
      el.classList.toggle('sift-strip--open', h.revealed)
      target.classList.toggle('sift-collapsed', !h.revealed && action === 'collapse')
      target.classList.toggle('sift-veiled', veiled)
      // An absolutely positioned veil needs the post as its containing block;
      // taking over a host that already positions itself would move it.
      if (veiled && getComputedStyle(target).position === 'static') target.classList.add('sift-anchor')
      // In a row of flex children the strip would squeeze in beside the avatar.
      if (h.revealed && !target.classList.contains('sift-wraps')) {
        const cs = getComputedStyle(target)
        if (cs.display.endsWith('flex') && cs.flexDirection.startsWith('row')) target.classList.add('sift-wraps')
      }
      for (const c of site.companions?.(node) ?? []) c.classList.toggle('sift-gone', !h.revealed)
    },
    clear(node) {
      const target = targetOf(node)
      target.classList.remove('sift-collapsed', 'sift-veiled', 'sift-anchor', 'sift-wraps')
      const el = target.querySelector(`.${STRIP}`)
      ;(el?.closest('.sift-strip__cell') ?? el)?.remove()
      for (const c of site.companions?.(node) ?? []) c.classList.remove('sift-gone')
    }
  }
}
