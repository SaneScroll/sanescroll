import type { Site, Presenter, Handlers } from '../types.js'
import { hostTheme, applyTheme } from './theme.js'
import { ownClicks, icon, setText, EYE_SLASH, wrongButton, syncWrong, BY, credit } from './dom.js'

const STRIP = 'sanescroll-strip'

function build(): HTMLElement {
  const el = document.createElement('div')
  el.className = STRIP
  el.setAttribute('role', 'group')
  el.title = BY
  const text = document.createElement('span')
  text.className = 'sanescroll-strip__text'
  const lead = document.createElement('span')
  lead.className = 'sanescroll-strip__lead'
  const from = document.createElement('span')
  from.className = 'sanescroll-strip__from'
  lead.textContent = 'Filtered · '
  text.append(from, lead)
  const cat = document.createElement('span')
  cat.className = 'sanescroll-strip__cat'
  text.append(cat)
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'sanescroll-strip__btn'
  el.append(icon(EYE_SLASH, 'sanescroll-strip__icon'), text, btn)
  return el
}

/** A table row cannot host a div: the parser hoists it out of the table. */
function hosted(target: Element, el: HTMLElement): Element {
  if (target.tagName !== 'TR') return el
  const td = document.createElement('td')
  td.colSpan = 99
  td.className = 'sanescroll-strip__cell'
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
        el.querySelector('.sanescroll-strip__btn')!.before(wrongButton('sanescroll-strip__btn sanescroll-strip__wrong', () => handlers.get(strip)?.wrong()))
        if (target.tagName !== 'TR' && !crampedBox(target)) el.classList.add('sanescroll-strip--flush')
        target.prepend(hosted(target, el))
      }
      handlers.set(el, on)
      const btn = el.querySelector<HTMLButtonElement>('.sanescroll-strip__btn:not(.sanescroll-strip__wrong)')!
      if (!btn.dataset.wired) {
        btn.dataset.wired = '1'
        const strip = el
        ownClicks(btn, () => handlers.get(strip)?.toggle())
      }
      const who = credit(h.from, ['who', 'community', 'domain'])
      setText(el.querySelector('.sanescroll-strip__from'), who ? `${who} · ` : '')
      setText(el.querySelector('.sanescroll-strip__cat'), h.label)
      setText(btn, h.revealed ? 'Hide' : 'Show')
      syncWrong(el.querySelector<HTMLElement>('.sanescroll-strip__wrong'), h.label, h.revealed)
      btn.setAttribute('aria-expanded', String(h.revealed))
      el.setAttribute('aria-label', `Filtered · ${h.label}, by SaneScroll`)
      const veiled = !h.revealed && action === 'blur'
      // The veil is the one part painted rather than inherited. Its colour is
      // read when it is drawn, and once more after the page has loaded, as a
      // post seen early can compute before the page's stylesheets apply.
      if (veiled && el.dataset.themed !== 'complete') {
        applyTheme(el, hostTheme(target))
        el.dataset.themed = document.readyState
      }
      el.classList.toggle('sanescroll-strip--veil', veiled)
      el.classList.toggle('sanescroll-strip--open', h.revealed)
      target.classList.toggle('sanescroll-collapsed', !h.revealed && action === 'collapse')
      target.classList.toggle('sanescroll-veiled', veiled)
      // An absolutely positioned veil needs the post as its containing block;
      // taking over a host that already positions itself would move it.
      if (veiled && getComputedStyle(target).position === 'static') target.classList.add('sanescroll-anchor')
      // In a row of flex children the strip would squeeze in beside the avatar.
      if (h.revealed && !target.classList.contains('sanescroll-wraps')) {
        const cs = getComputedStyle(target)
        if (cs.display.endsWith('flex') && cs.flexDirection.startsWith('row')) target.classList.add('sanescroll-wraps')
      }
      for (const c of site.companions?.(node) ?? []) c.classList.toggle('sanescroll-gone', !h.revealed)
    },
    clear(node) {
      const target = targetOf(node)
      target.classList.remove('sanescroll-collapsed', 'sanescroll-veiled', 'sanescroll-anchor', 'sanescroll-wraps')
      const el = target.querySelector(`.${STRIP}`)
      ;(el?.closest('.sanescroll-strip__cell') ?? el)?.remove()
      for (const c of site.companions?.(node) ?? []) c.classList.remove('sanescroll-gone')
    },
    intact(node) {
      return !!targetOf(node).querySelector(`.${STRIP}`)
    }
  }
}
