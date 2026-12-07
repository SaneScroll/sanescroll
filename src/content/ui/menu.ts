import { labelOf } from '../../shared/modes.js'
import type { Category } from '../../shared/types.js'
import { h, glyph } from './dom.js'
import { MENUS } from '../../sites/menus.js'
import type { NativeMenu } from '../../sites/types.js'
import type { At, Page } from './page.js'

/**
 * The control on each post: a site's own text link where its posts carry a
 * row of them (`more`), and otherwise a small button beside the post while
 * the pointer is over it. Either opens the same short menu: show or correct
 * what SaneScroll hid, teach one of the reader's filters, or write a rule for who
 * or what the post is from.
 */
export interface PostMenu {
  /** Puts the site's text links on posts that do not have one yet. */
  update(): void
  close(): void
  destroy(): void
}

const SIZE = 26
const GAP = 6

/** Where the hover button goes: beside the post, in space the page leaves
 *  empty. Never inside it, where it would sit on the site's own controls. */
type Side = 'right' | 'left' | 'none'

export function makeMenu(page: Page, shell: HTMLElement, host: Element, newFilter: () => void, themeFrom: (el: Element) => void): PostMenu {
  const site = page.site
  const menu = h('div', { class: 'menu', role: 'menu', hidden: true })
  const button = h('button', {
    class: 'hover', type: 'button', hidden: true, title: 'Filter posts like this',
    'aria-label': 'Filter posts like this', 'aria-haspopup': 'menu'
  }, glyph())
  shell.append(button, menu)

  let open: { anchor: Element; key: string } | null = null

  // ---------------------------------------------------------------- menu

  function item(label: string, run: () => void, cls = ''): HTMLButtonElement {
    return h('button', {
      type: 'button', role: 'menuitem', class: cls, tabindex: -1,
      onclick: () => { close(); run() }
    }, label)
  }

  /** One-click rules for who or what a post is from, unless already a filter. */
  function rules(key: string): [string, string][] {
    const post = page.post(key)
    const have = new Set(page.settings()?.categories.map((c) => c.text.trim().toLowerCase()))
    const out: [string, string][] = []
    if (post?.handle) {
      const name = post.handle.replace(/^@/, '')
      // The rule is @name everywhere; the label names them as the site does.
      out.push([`Hide posts from ${site.id === 'reddit' ? `u/${name.replace(/^u\//, '')}` : `@${name}`}`, `@${name}`])
    }
    if (post?.linkDomain) {
      const d = post.linkDomain.replace(/^www\./, '')
      out.push([`Hide links to ${d}`, `site:${d}`])
    }
    if (site.id === 'reddit' && post?.community) {
      const sub = `r/${post.community.replace(/^\/?r\//, '')}`
      out.push([`Hide posts in ${sub}`, sub])
    }
    return out.filter(([, text]) => !have.has(text.toLowerCase()))
  }

  function itemsFor(key: string): HTMLElement[] {
    const by = page.hiddenBy(key)
    const out: HTMLElement[] = []
    if (by) {
      const revealed = page.entries().find((e) => e.key === key)?.revealed ?? false
      out.push(
        item(revealed ? 'Hide again' : 'Show', () => page.reveal(key, !revealed)),
        item(`Not about ${labelOf(by)}`, () => page.wrong(key)),
        h('hr'))
    }
    const own = page.post(key) ? page.categories().filter((c: Category) => page.isOwn(c.id) && c.id !== by?.id) : []
    if (own.length) {
      out.push(h('div', { class: 'heading' }, 'Less like this'))
      for (const c of own) out.push(item(labelOf(c), () => page.lessLike(key, c.id), 'sub'))
      out.push(h('hr'))
    }
    for (const [label, text] of rules(key)) {
      out.push(item(label, () => page.add({ id: crypto.randomUUID(), text, enabled: true, sensitivity: 50, action: 'collapse' })))
    }
    out.push(item('New filter…', newFilter))
    return out
  }

  function place(): void {
    if (!open) return
    const r = open.anchor.getBoundingClientRect()
    const w = menu.offsetWidth
    const ht = menu.offsetHeight
    const left = Math.min(Math.max(r.right - w, 8), innerWidth - w - 8)
    const below = r.bottom + 4
    const top = below + ht <= innerHeight - 8 ? below : Math.max(8, r.top - ht - 4)
    menu.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
  }

  function show(anchor: Element, key: string): void {
    themeFrom(page.locate(key) ?? anchor)
    open = { anchor, key }
    menu.replaceChildren(...itemsFor(key))
    menu.hidden = false
    anchor.setAttribute('aria-expanded', 'true')
    place()
    menu.querySelector<HTMLElement>('[role=menuitem]')?.focus()
    addEventListener('pointerdown', outside, true)
    addEventListener('keydown', keys, true)
  }

  function close(): void {
    if (!open) return
    open.anchor.setAttribute('aria-expanded', 'false')
    open = null
    menu.hidden = true
    removeEventListener('pointerdown', outside, true)
    removeEventListener('keydown', keys, true)
  }

  function toggle(anchor: Element, key: string): void {
    if (open?.anchor === anchor && open.key === key) close()
    else { close(); show(anchor, key) }
  }

  function outside(e: Event): void {
    const path = e.composedPath()
    if (!path.includes(menu) && !(open && path.includes(open.anchor))) close()
  }

  function keys(e: KeyboardEvent): void {
    if (!open) return
    if (e.key === 'Escape') {
      e.stopPropagation()
      const anchor = open.anchor
      close()
      if (anchor instanceof HTMLElement) anchor.focus()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...menu.querySelectorAll<HTMLElement>('[role=menuitem]')]
    const at = items.indexOf((shell.getRootNode() as ShadowRoot).activeElement as HTMLElement)
    const next = items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]
    next?.focus()
  }

  // ---------------------------------------------------------------- text links

  /** Sites with a row of text links on every post get one more, in their own
   *  style, instead of a button that appears on hover. */
  function update(): void {
    if (!site.more) return
    for (const node of site.posts(document)) {
      let spot: ReturnType<NonNullable<typeof site.more>>
      try {
        spot = site.more(node)
      } catch {
        continue
      }
      if (!spot || spot.parent.querySelector(':scope > .sanescroll-more')) continue
      const link = h('a', {
        href: '#', class: 'sanescroll-more', role: 'button', title: 'Filter posts like this with SaneScroll', 'aria-haspopup': 'menu'
      }, 'filter')
      link.addEventListener('click', (e) => {
        e.preventDefault()
        const at = page.at(node)
        if (at) toggle(link, at.key)
      })
      spot.parent.insertBefore(link, spot.before)
    }
  }

  // ---------------------------------------------------------------- the site's own menu

  const native: NativeMenu | undefined = MENUS[site.id]
  /** How long after its button is clicked the site's menu may take to appear. */
  const WAIT = 1500
  let polling = 0

  /** A click on a post's own menu button: wait for the menu it opens, then
   *  put SaneScroll's item in it. */
  function opened(e: Event): void {
    if (!native || !(e.target instanceof Element)) return
    // A site that reuses one popup for every menu (YouTube) would otherwise
    // keep the item in menus that are not a post's.
    const path = e.composedPath()
    if (!path.some((n) => n instanceof Element && copies.has(n))) drop()
    const trigger = e.target.closest(native.trigger)
    const at = trigger && page.at(trigger)
    if (!trigger || !at) return
    // A menu drawn in the button's shadow root (Reddit) is part of the button
    // to the page: a click on one of its items is not the menu opening.
    const shown = native.find(document, trigger)
    if (shown && path.includes(shown)) return
    cancelAnimationFrame(polling)
    const until = performance.now() + WAIT
    const look = () => {
      const m = native.find(document, trigger)
      if (m && inject(native, m, trigger, at.key)) return
      if (performance.now() < until) polling = requestAnimationFrame(look)
    }
    polling = requestAnimationFrame(look)
  }

  /** A copy of a menu item in plain elements, each styled inline as the one
   *  it copies is drawn now. A transparent background is left to the class,
   *  so the site's own hover still shows. */
  function still(el: Element): Element | null {
    if (!(el instanceof HTMLElement)) return el.cloneNode(true) as Element
    if (el instanceof HTMLTemplateElement) return null
    const cs = getComputedStyle(el)
    if (cs.display === 'none') return null
    const out = document.createElement(cs.display.startsWith('inline') ? 'span' : 'div')
    const cls = el.getAttribute('class')
    if (cls) out.setAttribute('class', cls)
    // Elements holding the label size to our text, not to the model's.
    const text = !!el.textContent?.trim()
    for (const k of cs) {
      const v = cs.getPropertyValue(k)
      if (k === 'background-color' && v === 'rgba(0, 0, 0, 0)') continue
      if (text && /^(width|inline-size|max-width|max-inline-size)$/.test(k)) continue
      out.style.setProperty(k, v)
    }
    for (const c of el.childNodes) {
      if (c.nodeType === Node.TEXT_NODE) out.append(c.cloneNode())
      else if (c instanceof Element) {
        const s = still(c)
        if (s) out.append(s)
      }
    }
    return out
  }

  /** The items put in the site's menus, which may sit in shadow roots that a
   *  document query cannot see. */
  const copies = new Set<Element>()
  const widened = new Map<HTMLElement, string>()
  function drop(): void {
    for (const c of copies) c.remove()
    copies.clear()
    for (const [e, w] of widened) e.style.maxWidth = w
    widened.clear()
  }

  /** A menu sized to its items when it opened would cut a longer label off:
   *  widen whatever pinned that width, by as much as the label needs. */
  function widen(copy: HTMLElement): void {
    const now = copy.getBoundingClientRect().width
    copy.style.width = 'max-content'
    const extra = Math.ceil(copy.getBoundingClientRect().width - now)
    copy.style.width = ''
    if (extra <= 0) return
    for (let e = copy.parentElement; e && e !== document.body; e = e.parentElement) {
      const px = /^([\d.]+)px$/.exec(e.style.maxWidth)
      if (!px) continue
      widened.set(e, e.style.maxWidth)
      e.style.maxWidth = `${Number(px[1]) + extra}px`
    }
  }

  /** One of the menu's own items, cloned and retitled. The clone carries none
   *  of the site's handlers, so picking it runs only SaneScroll's. */
  function inject(spec: NativeMenu, m: Element, trigger: Element, key: string): boolean {
    drop()
    const model = spec.model(m)
    if (!model) return false
    const copy = (spec.still ? still(model) : model.cloneNode(true)) as HTMLElement | null
    if (!copy) return false
    if (spec.still) {
      copy.setAttribute('role', 'menuitem')
      copy.tabIndex = -1
    }
    for (const el of [copy, ...copy.querySelectorAll('*')]) {
      for (const a of ['id', 'data-testid', 'href', 'aria-checked', 'aria-selected', 'data-highlighted']) el.removeAttribute(a)
    }
    copy.classList.add('sanescroll-native')
    copy.title = 'SaneScroll'
    const art = copy.querySelector('svg')
    if (art) {
      const g = glyph()
      g.setAttribute('class', `${art.getAttribute('class') ?? ''} sanescroll-native__glyph`.trim())
      for (const a of ['width', 'height', 'style']) {
        const v = art.getAttribute(a)
        if (v) g.setAttribute(a, v)
      }
      // Inline, for menus in a shadow root, where the site sheet's rule for
      // the glyph does not reach.
      g.setAttribute('fill', 'none')
      art.replaceWith(g)
    }
    const walk = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT)
    let first = true
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      if (!t.nodeValue?.trim()) continue
      t.nodeValue = first ? 'Filter posts like this' : ''
      first = false
    }
    if (first) copy.append('Filter posts like this')
    const run = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
      // Close the site's menu the way its own keyboard users do, then open ours
      // at the button that opened it.
      const esc = { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true, composed: true }
      copy.dispatchEvent(new KeyboardEvent('keydown', esc))
      spec.close?.(m, trigger)
      drop()
      if (trigger.isConnected) toggle(trigger, key)
    }
    copy.addEventListener('click', run)
    copy.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') run(e) })
    const after = spec.after?.(m) ?? m.firstElementChild
    if (after) after.after(copy)
    else m.prepend(copy)
    copies.add(copy)
    if (spec.still) widen(copy)
    return true
  }

  // ---------------------------------------------------------------- hover button

  let current: At | null = null
  let side: Side = 'none'
  let hiding: ReturnType<typeof setTimeout> | undefined
  let frame = 0

  const box = (node: Element) => (site.target?.(node) ?? node).getBoundingClientRect()
  const xFor = (r: DOMRect, s: 'right' | 'left') => (s === 'right' ? r.right + GAP : r.left - GAP - SIZE)
  const yFor = (r: DOMRect) => Math.min(Math.max(r.top + 8, 8), r.bottom - SIZE - 4)

  /** Which side suits each column of posts, by its left and right edges.
   *  Posts in one column share a side, so the page is probed once per column,
   *  when it is idle, never while the pointer moves. */
  const sides = new Map<string, Side>()
  const idle = (run: () => void) =>
    typeof requestIdleCallback === 'function' ? requestIdleCallback(run, { timeout: 500 }) : setTimeout(run, 50)

  /** Beside the post where the page has nothing there, or nowhere: the
   *  right-click menu's "Hide posts like this" still works on that page. A
   *  spot is empty when what the page draws there, at the top of the post and
   *  across the button's height, is something the post sits in. Nothing shows
   *  until the column has been probed. */
  function pick(node: Element, r: DOMRect): Side {
    const column = `${Math.round(r.left)}:${Math.round(r.right)}:${innerWidth}`
    const known = sides.get(column)
    if (known) return known
    sides.set(column, 'none')
    idle(() => {
      if (!node.isConnected) return sides.delete(column)
      const now = box(node)
      const was = button.hidden
      button.hidden = true
      let found: Side = 'none'
      for (const s of ['right', 'left'] as const) {
        const x = xFor(now, s)
        if (x < 4 || x + SIZE > innerWidth - 4) continue
        const y = yFor(now)
        const clear = [[x + SIZE / 2, y + 2], [x + 2, y + SIZE / 2], [x + SIZE - 2, y + SIZE / 2], [x + SIZE / 2, y + SIZE - 2]]
          .every(([px, py]) => { const hit = document.elementFromPoint(px!, py!); return !hit || hit.contains(node) })
        if (clear) { found = s; break }
      }
      button.hidden = was
      sides.set(column, found)
      if (current?.node === node && side !== found) { side = found; placeButton() }
    })
    return 'none'
  }

  function placeButton(): void {
    if (!current?.node.isConnected) return hide(true)
    const s = side
    if (s === 'none') return hide(true)
    const r = box(current.node)
    if (r.bottom < 0 || r.top > innerHeight) return hide(true)
    button.style.transform = `translate(${Math.round(xFor(r, s))}px, ${Math.round(yFor(r))}px)`
    button.hidden = false
  }

  function hide(now = false): void {
    clearTimeout(hiding)
    const go = () => {
      if (open?.anchor === button) return
      button.hidden = true
      current = null
    }
    if (now) go()
    else hiding = setTimeout(go, 350)
  }

  function over(e: PointerEvent): void {
    if (e.pointerType === 'touch') return
    if (e.composedPath().includes(host)) return clearTimeout(hiding)
    if (open?.anchor === button) return
    const at = e.target instanceof Element ? page.at(e.target) : null
    if (!at || at.hidden) return hide()
    clearTimeout(hiding)
    if (current?.node !== at.node) {
      current = at
      themeFrom(at.node)
      side = pick(at.node, box(at.node))
    }
    placeButton()
  }

  function scrolled(): void {
    if ((!current && !open) || frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (current) placeButton()
      place()
    })
  }

  const left = () => hide()

  button.addEventListener('click', () => {
    if (current) toggle(button, current.key)
  })

  addEventListener('scroll', scrolled, { passive: true, capture: true })
  if (native) document.addEventListener('click', opened, true)
  else if (!site.more) {
    document.addEventListener('pointerover', over, { passive: true })
    document.documentElement.addEventListener('pointerleave', left)
  }

  return {
    update,
    close,
    destroy() {
      close()
      cancelAnimationFrame(polling)
      document.removeEventListener('click', opened, true)
      drop()
      document.removeEventListener('pointerover', over)
      document.documentElement.removeEventListener('pointerleave', left)
      removeEventListener('scroll', scrolled, { capture: true })
      for (const link of document.querySelectorAll('.sanescroll-more')) link.remove()
    }
  }
}
