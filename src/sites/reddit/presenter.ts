import { strip, ownClicks, setText, TOGGLE_ATTR, wrongButton, syncWrong, WRONG_ATTR, BY, filtered } from '../kit/index.js'
import type { Credit } from '../kit/index.js'
import type { Site, Presenter, Hidden, Handlers } from '../kit/index.js'
import type { NativeMenu } from '../types.js'

/** Old reddit's [+] runs an inline onclick; a capture listener on window runs
 *  before it, so the reveal goes through our state instead of around it. */
export function start(): void {
  window.addEventListener(
    'click',
    (e) => {
      const thing = (e.target as Element | null)?.closest?.('a.expand')?.closest('.thing.sanescroll-old-coll')
      if (!thing) return
      e.stopImmediatePropagation()
      e.preventDefault()
      toggles.get(thing)?.()
    },
    true
  )
}

/** A post, or an ad drawn like one. */
const SHREDDIT = new Set(['SHREDDIT-POST', 'SHREDDIT-AD-POST'])

const toggles = new WeakMap<Element, () => void>()
const wrongs = new WeakMap<Element, () => void>()

function button(cls: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = cls
  ownClicks(b, onClick)
  return b
}

/** Where a post was and who wrote it, as Reddit writes them: "r/rust · u/ana". */
function whence(from: Credit | undefined): string {
  const out: string[] = []
  if (from?.community) out.push(`r/${from.community}`)
  if (from?.handle) out.push(`u/${from.handle}`)
  return out.join(' · ')
}

/** The post's header row in Reddit's markup: "r/rust • 3 hr. ago" (or the
 *  author, on a community's own feed), then the overflow "…" on the right. */
const CREDIT = ':scope > [slot="credit-bar"]'

const handlers = new WeakMap<Element, Handlers>()

/** "• Show  Filtered · football", in the type of the header row it sits in.
 *  The same mark goes in the post's own header and in the row that stands in
 *  for a folded post. The button comes first, so it sits at the same spot in
 *  both however much of the label fits. */
function mark(): HTMLElement {
  const m = document.createElement('span')
  m.className = 'sanescroll-rd__mark'
  m.setAttribute('role', 'group')
  m.title = BY
  const sep = document.createElement('span')
  sep.className = 'sanescroll-rd__sep'
  sep.setAttribute('aria-hidden', 'true')
  sep.textContent = '•'
  const label = document.createElement('span')
  label.className = 'sanescroll-rd__label'
  const lead = document.createElement('span')
  lead.className = 'sanescroll-rd__lead'
  lead.textContent = 'Filtered · '
  const topic = document.createElement('span')
  topic.className = 'sanescroll-rd__topic'
  label.append(lead, topic)
  m.append(sep, button('sanescroll-rd__btn', () => handlers.get(m)?.toggle()), label, wrongButton('sanescroll-rd__btn sanescroll-rd__wrong', () => handlers.get(m)?.wrong()))
  return m
}

function syncMark(m: HTMLElement, h: Hidden, on: Handlers): void {
  handlers.set(m, on)
  setText(m.querySelector('.sanescroll-rd__topic'), h.label)
  const btn = m.querySelector('button:not(.sanescroll-rd__wrong)')!
  setText(btn, h.revealed ? 'Hide' : 'Show')
  btn.setAttribute('aria-expanded', String(h.revealed))
  syncWrong(m.querySelector<HTMLElement>('.sanescroll-rd__wrong'), h.label, h.revealed)
  m.setAttribute('aria-label', `${filtered(h.label)}, by SaneScroll`)
}

/** A still copy of the header's left side (avatar, name, separator, time), in
 *  Reddit's own classes. Plain elements only: its hovercard and timer are
 *  custom elements that would start up again if cloned. */
function copyHead(left: Element | null | undefined, from: Credit | undefined): HTMLElement {
  const meta = document.createElement('span')
  meta.className = `${left?.className ?? ''} sanescroll-rd__meta`
  const a = left?.querySelector('a[href]')
  if (a) {
    const who = document.createElement('span')
    who.className = a.className
    who.classList.remove('cursor-pointer')
    for (const c of a.childNodes) who.append(c.cloneNode(true))
    for (const el of who.querySelectorAll('[id]')) el.removeAttribute('id')
    meta.append(who)
    // The time, or on an ad its "Ad" label.
    const sep = left?.querySelector('.created-separator')
    const when = left?.querySelector('faceplate-timeago, .promoted-label')
    const text = when?.textContent?.trim()
    if (sep && when && text) {
      const t = document.createElement('span')
      t.className = when.className
      t.textContent = text
      meta.append(sep.cloneNode(true), t)
    }
  } else {
    const where = whence(from)
    if (where) {
      const who = document.createElement('span')
      who.className = 'sanescroll-rd__who'
      who.textContent = where
      meta.append(who)
    }
  }
  return meta
}

/**
 * Keeps the post's header and nothing under it. Folded, the post gives way to
 * a row drawn like its header (avatar, community or author, time) with the
 * filter and Show after the time. Shown or blurred, the post is Reddit's own,
 * with the same mark at the end of its header: nothing is added above it, so
 * it keeps the height it has unfiltered, and Hide sits where Show was. Blurred
 * posts hide what they say the way Reddit's spoilers do, under a blur, with
 * the vote bar left as it is. Posts without that header (some ads, embeds)
 * keep a row above them in every state.
 */
function shreddit(post: Element, h: Hidden, on: Handlers): void {
  const box = post.closest('article')
  const host = box ?? post
  const credit = post.querySelector(CREDIT)
  const left = credit?.firstElementChild
  const prev = post.previousElementSibling
  let row = box ? box.querySelector<HTMLElement>(':scope > .sanescroll-rd') : prev?.classList.contains('sanescroll-rd') ? (prev as HTMLElement) : null
  if (row && left && !row.querySelector('.sanescroll-rd__meta > span:not(.sanescroll-rd__mark)')) {
    row.remove()
    row = null
  }
  if (!row) {
    row = document.createElement('div')
    row.className = 'sanescroll-rd'
    const meta = copyHead(left, h.from)
    meta.append(mark())
    row.append(meta)
    if (box) box.prepend(row)
    else post.before(row)
  }
  syncMark(row.querySelector<HTMLElement>('.sanescroll-rd__mark')!, h, on)

  let inline = left?.querySelector<HTMLElement>(':scope > .sanescroll-rd__mark') ?? null
  if (left && !inline) {
    inline = mark()
    // An ad's header ends in a link to the advertiser that fills the row.
    const filler = left.querySelector(':scope > delegated-link')
    if (filler) filler.before(inline)
    else left.append(inline)
  }
  if (inline) syncMark(inline, h, on)

  const shut = !h.revealed
  const blur = shut && h.action === 'blur'
  // Without the header there is nothing to keep in view but the row.
  row.classList.toggle('sanescroll-rd--gone', !!inline && !(shut && !blur))
  row.classList.toggle('sanescroll-rd--open', !inline && h.revealed)
  host.classList.toggle('sanescroll-rd-hid', shut && !blur)
  host.classList.toggle('sanescroll-rd-blur', blur && !inline)
  post.classList.toggle('sanescroll-rd-soft', blur && !!inline)
}

/** Old reddit's placeholder classes, which its stylesheet (and many subreddit
 *  themes) already style. */
function oldPost(thing: HTMLElement, h: Hidden, on: Handlers): void {
  toggles.set(thing, on.toggle)
  wrongs.set(thing, on.wrong)
  let ph = thing.previousElementSibling
  if (!ph?.classList.contains('sanescroll-placeholder')) {
    ph = document.createElement('div')
    ph.className = 'hidden-post-placeholder sanescroll-placeholder'
    const text = document.createElement('div')
    text.className = 'text'
    const a = document.createElement('a')
    a.href = '#'
    a.textContent = 'show'
    ownClicks(a, () => toggles.get(thing)?.())
    ph.append(text, a)
    thing.before(ph)
  }
  const where = whence(h.from)
  setText(ph.querySelector('.text'), where ? `${where} · ${filtered(h.label, true)}` : filtered(h.label, true))
  ph.setAttribute('title', BY)
  ph.classList.toggle('sanescroll-gone', h.revealed)
  thing.classList.toggle('sanescroll-gone', !h.revealed)
  const buttons = thing.querySelector(':scope > .entry .buttons')
  let li = buttons?.querySelector(':scope > .sanescroll-btn')
  if (buttons && !li) {
    li = document.createElement('li')
    li.className = 'sanescroll-btn'
    const a = document.createElement('a')
    a.href = '#'
    a.textContent = 're-hide'
    ownClicks(a, () => toggles.get(thing)?.())
    li.append(a)
    buttons.append(li)
  }
  li?.setAttribute('title', `${BY}: ${h.label}`)
  li?.classList.toggle('sanescroll-gone', !h.revealed)
  let no = buttons?.querySelector<HTMLElement>(':scope > .sanescroll-btn-wrong')
  if (buttons && !no) {
    no = document.createElement('li')
    no.className = 'sanescroll-btn-wrong'
    const a = document.createElement('a')
    a.href = '#'
    ownClicks(a, () => wrongs.get(thing)?.(), WRONG_ATTR)
    no.append(a)
    buttons.append(no)
  }
  if (no) setText(no.firstElementChild, `not about ${h.label}`)
  no?.classList.toggle('sanescroll-gone', !h.revealed)
}

/** Old reddit's own collapsed comment, [+] and all, with the topic in the
 *  tagline. */
function oldComment(thing: HTMLElement, h: Hidden, on: Handlers): void {
  toggles.set(thing, on.toggle)
  const tagline = thing.querySelector(':scope > .entry .tagline')
  let reason = tagline?.querySelector(':scope > .sanescroll-reason')
  if (tagline && !reason) {
    reason = document.createElement('span')
    reason.className = 'sanescroll-reason'
    tagline.append(reason)
  }
  if (reason) setText(reason, h.revealed ? '' : filtered(h.label, true))
  if (thing.dataset.sanescrollState === undefined && thing.classList.contains('collapsed')) thing.dataset.sanescrollState = 'native'
  if (thing.dataset.sanescrollState === 'native') return
  // Only on a change: a reader who collapses a shown comment keeps it so.
  const want = h.revealed ? 'shown' : 'hid'
  if (thing.dataset.sanescrollState === want) return
  thing.dataset.sanescrollState = want
  const hidden = want === 'hid'
  thing.classList.toggle('collapsed', hidden)
  thing.classList.toggle('noncollapsed', !hidden)
  thing.classList.toggle('sanescroll-old-coll', hidden)
  const expand = thing.querySelector(':scope > .entry a.expand')
  expand?.toggleAttribute(TOGGLE_ATTR, hidden)
  if (expand) expand.textContent = hidden ? '[+]' : '[–]'
}

export function present(site: Site): Presenter {
  const fallback = strip(site)
  return {
    render(node, h, on) {
      if (SHREDDIT.has(node.tagName)) return shreddit(node, h, on)
      if (!node.classList.contains('thing')) return fallback.render(node, h, on)
      if (node.classList.contains('comment')) oldComment(node as HTMLElement, h, on)
      // RES already put its own placeholder here; a second one would stack.
      else if (node.classList.contains('RESFiltered')) return
      else oldPost(node as HTMLElement, h, on)
    },
    clear(node) {
      if (SHREDDIT.has(node.tagName)) {
        const host = node.closest('article') ?? node
        const prev = node.previousElementSibling
        ;(host === node ? (prev?.classList.contains('sanescroll-rd') ? prev : null) : host.querySelector(':scope > .sanescroll-rd'))?.remove()
        node.querySelector(`${CREDIT} > * > .sanescroll-rd__mark`)?.remove()
        host.classList.remove('sanescroll-rd-hid', 'sanescroll-rd-blur')
        node.classList.remove('sanescroll-rd-soft')
        return
      }
      if (!node.classList.contains('thing')) return fallback.clear(node)
      const thing = node as HTMLElement
      const ph = thing.previousElementSibling
      if (ph?.classList.contains('sanescroll-placeholder')) ph.remove()
      thing.classList.remove('sanescroll-gone')
      thing.querySelector(':scope > .entry .sanescroll-btn')?.remove()
      thing.querySelector(':scope > .entry .sanescroll-btn-wrong')?.remove()
      thing.querySelector(':scope > .entry .sanescroll-reason')?.remove()
      if (thing.dataset.sanescrollState === 'hid') {
        thing.classList.remove('collapsed', 'sanescroll-old-coll')
        thing.classList.add('noncollapsed')
        const expand = thing.querySelector(':scope > .entry a.expand')
        expand?.removeAttribute(TOGGLE_ATTR)
        if (expand) expand.textContent = '[–]'
      }
      delete thing.dataset.sanescrollState
    },
    intact(node) {
      if (SHREDDIT.has(node.tagName)) {
        const box = node.closest('article')
        const row = box ? box.querySelector(':scope > .sanescroll-rd') : node.previousElementSibling?.classList.contains('sanescroll-rd')
        const left = node.querySelector(CREDIT)?.firstElementChild
        return !!row && (!left || !!left.querySelector(':scope > .sanescroll-rd__mark'))
      }
      if (!node.classList.contains('thing')) return fallback.intact?.(node) ?? false
      if (node.classList.contains('comment')) return (node as HTMLElement).dataset.sanescrollState !== undefined
      return !!node.previousElementSibling?.classList.contains('sanescroll-placeholder')
    }
  }
}

/** The "…" in each post's header: Reddit's menu, drawn inside the button's
 *  shadow root, with its items in trackers. */
export const menu: NativeMenu = {
  trigger: 'shreddit-post-overflow-menu',
  find: (_doc, trigger) => trigger.closest('shreddit-post-overflow-menu')?.shadowRoot?.querySelector('faceplate-menu') ?? null,
  model: last,
  after: last
}

function last(m: Element): Element | null {
  const items = m.querySelectorAll('li')
  return items[items.length - 1] ?? null
}
