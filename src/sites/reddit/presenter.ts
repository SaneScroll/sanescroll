import { strip, ownClicks, setText, TOGGLE_ATTR, wrongButton, syncWrong, WRONG_ATTR, BY, filtered } from '../kit/index.js'
import type { Credit } from '../kit/index.js'
import type { Site, Presenter, Hidden, Handlers } from '../kit/index.js'

/** Old reddit's [+] runs an inline onclick; a capture listener on window runs
 *  before it, so the reveal goes through our state instead of around it. */
export function start(): void {
  window.addEventListener(
    'click',
    (e) => {
      const thing = (e.target as Element | null)?.closest?.('a.expand')?.closest('.thing.cleanscroll-old-coll')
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

/** Reddit's own "Post hidden" card with the topic added. Its colour tokens sit
 *  on <html>, so the card follows every theme without sampling. */
function shreddit(post: Element, h: Hidden, on: Handlers): void {
  const box = post.closest('article')
  const host = box ?? post
  const prev = post.previousElementSibling
  let card = box ? box.querySelector<HTMLElement>(':scope > .cleanscroll-rd') : prev?.classList.contains('cleanscroll-rd') ? (prev as HTMLElement) : null
  if (!card) {
    card = document.createElement('div')
    card.className = 'cleanscroll-rd'
    card.setAttribute('role', 'group')
    card.title = BY
    const text = document.createElement('p')
    text.className = 'cleanscroll-rd__text'
    const lead = document.createElement('span')
    lead.className = 'cleanscroll-rd__lead'
    const cat = document.createElement('span')
    cat.className = 'cleanscroll-rd__cat'
    text.append(lead, cat)
    const c = card
    card.append(text, wrongButton('cleanscroll-rd__btn cleanscroll-rd__wrong', () => wrongs.get(c)?.()), button('cleanscroll-rd__btn', () => toggles.get(c)?.()))
    if (box) box.prepend(card)
    else post.before(card)
  }
  toggles.set(card, on.toggle)
  wrongs.set(card, on.wrong)
  // Without the article there is no box for the veil to cover.
  const veil = !h.revealed && h.action === 'blur' && !!box
  const where = whence(h.from)
  setText(card.querySelector('.cleanscroll-rd__lead'), where ? `${where} · ` : '')
  setText(card.querySelector('.cleanscroll-rd__cat'), filtered(h.label))
  const btn = card.querySelector('button:not(.cleanscroll-rd__wrong)')!
  // Reddit's spoiler and NSFW overlays read "View spoiler".
  setText(btn, h.revealed ? 'Hide' : veil ? `View ${h.label} post` : 'Show')
  btn.setAttribute('aria-expanded', String(h.revealed))
  syncWrong(card.querySelector<HTMLElement>('.cleanscroll-rd__wrong'), h.label, h.revealed)
  card.setAttribute('aria-label', `${filtered(h.label)}, by CleanScroll`)
  card.classList.toggle('cleanscroll-rd--open', h.revealed)
  card.classList.toggle('cleanscroll-rd--veil', veil)
  host.classList.toggle('cleanscroll-rd-hid', !h.revealed && !veil)
  host.classList.toggle('cleanscroll-rd-blur', veil)
}

/** Old reddit's placeholder classes, which its stylesheet (and many subreddit
 *  themes) already style. */
function oldPost(thing: HTMLElement, h: Hidden, on: Handlers): void {
  toggles.set(thing, on.toggle)
  wrongs.set(thing, on.wrong)
  let ph = thing.previousElementSibling
  if (!ph?.classList.contains('cleanscroll-placeholder')) {
    ph = document.createElement('div')
    ph.className = 'hidden-post-placeholder cleanscroll-placeholder'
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
  ph.classList.toggle('cleanscroll-gone', h.revealed)
  thing.classList.toggle('cleanscroll-gone', !h.revealed)
  const buttons = thing.querySelector(':scope > .entry .buttons')
  let li = buttons?.querySelector(':scope > .cleanscroll-btn')
  if (buttons && !li) {
    li = document.createElement('li')
    li.className = 'cleanscroll-btn'
    const a = document.createElement('a')
    a.href = '#'
    a.textContent = 're-hide'
    ownClicks(a, () => toggles.get(thing)?.())
    li.append(a)
    buttons.append(li)
  }
  li?.setAttribute('title', `${BY}: ${h.label}`)
  li?.classList.toggle('cleanscroll-gone', !h.revealed)
  let no = buttons?.querySelector<HTMLElement>(':scope > .cleanscroll-btn-wrong')
  if (buttons && !no) {
    no = document.createElement('li')
    no.className = 'cleanscroll-btn-wrong'
    const a = document.createElement('a')
    a.href = '#'
    ownClicks(a, () => wrongs.get(thing)?.(), WRONG_ATTR)
    no.append(a)
    buttons.append(no)
  }
  if (no) setText(no.firstElementChild, `not about ${h.label}`)
  no?.classList.toggle('cleanscroll-gone', !h.revealed)
}

/** Old reddit's own collapsed comment, [+] and all, with the topic in the
 *  tagline. */
function oldComment(thing: HTMLElement, h: Hidden, on: Handlers): void {
  toggles.set(thing, on.toggle)
  const tagline = thing.querySelector(':scope > .entry .tagline')
  let reason = tagline?.querySelector(':scope > .cleanscroll-reason')
  if (tagline && !reason) {
    reason = document.createElement('span')
    reason.className = 'cleanscroll-reason'
    tagline.append(reason)
  }
  if (reason) setText(reason, h.revealed ? '' : filtered(h.label, true))
  if (thing.dataset.cleanscrollState === undefined && thing.classList.contains('collapsed')) thing.dataset.cleanscrollState = 'native'
  if (thing.dataset.cleanscrollState === 'native') return
  // Only on a change: a reader who collapses a shown comment keeps it so.
  const want = h.revealed ? 'shown' : 'hid'
  if (thing.dataset.cleanscrollState === want) return
  thing.dataset.cleanscrollState = want
  const hidden = want === 'hid'
  thing.classList.toggle('collapsed', hidden)
  thing.classList.toggle('noncollapsed', !hidden)
  thing.classList.toggle('cleanscroll-old-coll', hidden)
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
        ;(host === node ? (prev?.classList.contains('cleanscroll-rd') ? prev : null) : host.querySelector(':scope > .cleanscroll-rd'))?.remove()
        host.classList.remove('cleanscroll-rd-hid', 'cleanscroll-rd-blur')
        return
      }
      if (!node.classList.contains('thing')) return fallback.clear(node)
      const thing = node as HTMLElement
      const ph = thing.previousElementSibling
      if (ph?.classList.contains('cleanscroll-placeholder')) ph.remove()
      thing.classList.remove('cleanscroll-gone')
      thing.querySelector(':scope > .entry .cleanscroll-btn')?.remove()
      thing.querySelector(':scope > .entry .cleanscroll-btn-wrong')?.remove()
      thing.querySelector(':scope > .entry .cleanscroll-reason')?.remove()
      if (thing.dataset.cleanscrollState === 'hid') {
        thing.classList.remove('collapsed', 'cleanscroll-old-coll')
        thing.classList.add('noncollapsed')
        const expand = thing.querySelector(':scope > .entry a.expand')
        expand?.removeAttribute(TOGGLE_ATTR)
        if (expand) expand.textContent = '[–]'
      }
      delete thing.dataset.cleanscrollState
    },
    intact(node) {
      if (SHREDDIT.has(node.tagName)) {
        const box = node.closest('article')
        return !!(box ? box.querySelector(':scope > .cleanscroll-rd') : node.previousElementSibling?.classList.contains('cleanscroll-rd'))
      }
      if (!node.classList.contains('thing')) return fallback.intact?.(node) ?? false
      if (node.classList.contains('comment')) return (node as HTMLElement).dataset.cleanscrollState !== undefined
      return !!node.previousElementSibling?.classList.contains('cleanscroll-placeholder')
    }
  }
}
