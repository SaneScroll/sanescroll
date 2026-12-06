import css from './ui.css'
import { h, glyph, themeOf, applyVars } from './dom.js'
import { makePanel } from './panel.js'
import { makeMenu } from './menu.js'
import type { Page } from './page.js'

/** SaneScroll's control on a page. The content script calls `update` after each
 *  repaint, at most once a frame. */
export interface Ui {
  update(): void
  destroy(): void
}

const WIDTH = 352

/**
 * Mounts SaneScroll's control. It sits in the site's own chrome where the site says
 * (`dock`), as one of its links, so it reads as part of the page; anywhere
 * else it is a small pill in a corner. The popover, the post button and its
 * menu live in a shadow root, so no site's styles reach them and none of
 * theirs reach the site, and take the page's colours and type from a post.
 */
export function mountUi(page: Page): Ui {
  const site = page.site
  const host = h('div', { id: 'sanescroll-ui' })
  host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483646'
  const root = host.attachShadow({ mode: 'open' })
  const shell = h('div', { class: 'shell' })
  root.append(h('style', {}, css), shell)
  // Keys typed in SaneScroll are SaneScroll's. Out of the shadow root they would seem to
  // come from this div, not a field, and a site's shortcuts (j, k, s, n…)
  // would take them.
  for (const type of ['keydown', 'keypress', 'keyup']) host.addEventListener(type, (e) => e.stopPropagation())

  const count = h('span', { class: 'count' })
  const pill = h('button', {
    class: 'pill', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
    title: `SaneScroll on ${site.label}`, onclick: () => toggle(pill)
  }, glyph(), count)

  const panel = makePanel(page, () => close())
  shell.append(pill, panel.el)
  const menu = makeMenu(page, shell, host, () => {
    open(dock?.isConnected ? dock : pill, true)
  }, theme)
  document.documentElement.append(host)

  /** The page's colours, read off a post on screen, or the body. Read once
   *  and kept until the page's theme could have changed: a class, style or
   *  theme attribute on <html> or <body>, which is where every site we know
   *  switches it, or the system's light or dark. The menu asks on every post
   *  it opens over, and reading them costs a style recalc each time. */
  let themed = false
  function theme(from?: Element, fresh = false): void {
    if (themed && !fresh) return
    const post = from ?? site.posts(document).find((p) => p.getBoundingClientRect().height > 0)
    applyVars(shell, themeOf(post ?? document.body))
    themed = true
  }
  const retheme = () => { themed = false }
  const themeWatch = new MutationObserver(retheme)
  const THEME_ATTRS = ['class', 'style', 'data-theme', 'data-color-mode', 'data-color-scheme', 'theme', 'dark']
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: THEME_ATTRS })
  if (document.body) themeWatch.observe(document.body, { attributes: true, attributeFilter: THEME_ATTRS })
  const scheme = matchMedia('(prefers-color-scheme: dark)')
  scheme.addEventListener('change', retheme)

  // ---------------------------------------------------------------- dock

  let dock: HTMLAnchorElement | null = null
  let docked: Element | null = null
  const dockCount = h('span', { class: 'sanescroll-dock-count' })

  /** Puts the control in the site's chrome, and back there whenever the
   *  site's re-render drops it. Until that works, the pill stands in. */
  function placeDock(): void {
    if (!site.dock || docked?.isConnected) return
    let spot: ReturnType<NonNullable<typeof site.dock>> = null
    try {
      spot = site.dock(document)
    } catch {
      // The site's chrome moved: the pill stands in until a fix ships.
    }
    if (!spot) return
    if (!dock) {
      const icon = spot.icon ? glyph() : null
      icon?.setAttribute('class', `sanescroll-dock-icon ${spot.icon}`)
      dock = h('a', {
        href: '#', class: `sanescroll-dock ${spot.className ?? ''}`.trim(), role: 'button',
        'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: 'Filter this feed with SaneScroll',
        onclick: (e: Event) => { e.preventDefault(); toggle(dock!) }
      }, icon, h('span', { class: 'sanescroll-dock-label' }, 'SaneScroll'), dockCount)
    }
    // In a list of links, the control is one more item.
    docked = /^(UL|OL)$/.test(spot.parent.tagName) ? h('li', { class: 'sanescroll-dock-item' }, dock) : dock
    spot.parent.insertBefore(docked, spot.before)
  }

  // ---------------------------------------------------------------- popover

  let anchor: HTMLElement | null = null

  function position(): void {
    if (!anchor) return
    const r = anchor.getBoundingClientRect()
    const w = Math.min(WIDTH, innerWidth - 16)
    const s = panel.el.style
    s.width = `${w}px`
    s.left = `${Math.round(Math.min(Math.max(r.left, 8), innerWidth - w - 8))}px`
    const below = innerHeight - r.bottom - 14
    const above = r.top - 14
    if (below >= 360 || below >= above) {
      s.top = `${Math.round(Math.max(r.bottom + 6, 8))}px`
      s.bottom = ''
      s.maxHeight = `${Math.round(Math.min(below, innerHeight - 16))}px`
    } else {
      s.top = ''
      s.bottom = `${Math.round(innerHeight - r.top + 6)}px`
      s.maxHeight = `${Math.round(above)}px`
    }
  }

  function open(from: HTMLElement, focus = false): void {
    menu.close()
    if (anchor && anchor !== from) anchor.setAttribute('aria-expanded', 'false')
    anchor = from
    anchor.setAttribute('aria-expanded', 'true')
    // Opened on purpose: worth reading the page again.
    theme(undefined, true)
    panel.el.hidden = false
    panel.opened(focus)
    position()
    addEventListener('pointerdown', outside, true)
    addEventListener('keydown', escape, true)
    addEventListener('resize', position)
    addEventListener('scroll', position, { passive: true, capture: true })
  }

  function close(): void {
    if (!anchor) return
    anchor.setAttribute('aria-expanded', 'false')
    anchor = null
    panel.el.hidden = true
    panel.closed()
    removeEventListener('pointerdown', outside, true)
    removeEventListener('keydown', escape, true)
    removeEventListener('resize', position)
    removeEventListener('scroll', position, { capture: true })
  }

  function toggle(from: HTMLElement): void {
    if (anchor === from) close()
    else open(from)
  }

  function outside(e: Event): void {
    const path = e.composedPath()
    if (!path.includes(panel.el) && !(anchor && path.includes(anchor))) close()
  }

  function escape(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return
    const back = anchor
    close()
    back?.focus()
  }

  // ---------------------------------------------------------------- update

  let shown = -1
  function update(): void {
    if (!host.isConnected) document.documentElement.append(host)
    placeDock()
    const inDock = !!docked?.isConnected
    if (pill.hidden !== inDock) pill.hidden = inDock
    if (!inDock && anchor === dock) close()
    const n = page.count()
    // Only what changed is written: the content script asks after every
    // repaint that may have changed something, and a write to the control
    // is a style recalc on the page.
    if (n !== shown) {
      shown = n
      dockCount.textContent = n ? String(n) : ''
      count.textContent = n ? `${n} filtered` : ''
      pill.classList.toggle('idle', !n)
      pill.setAttribute('aria-label', n ? `SaneScroll: ${n} posts filtered on this page` : 'SaneScroll')
    }
    panel.update()
    menu.update()
  }

  theme()
  update()

  return {
    update,
    destroy() {
      close()
      themeWatch.disconnect()
      scheme.removeEventListener('change', retheme)
      menu.destroy()
      docked?.remove()
      host.remove()
    }
  }
}
