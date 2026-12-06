/** Visible text only: skip anything the page has hidden.
 *  `innerText` is not usable here -- it returns '' in a tab that is not being
 *  rendered (a background tab, or any headless run), which silently empties
 *  every post. Hidden-ness is therefore checked explicitly. */
export function visibleText(node: Element, selectors: string[]): string {
  const parts: string[] = []
  for (const sel of selectors) {
    for (const el of node.querySelectorAll(sel)) {
      if (isHidden(el)) continue
      const t = el.textContent ?? ''
      if (t.trim()) parts.push(t.trim())
    }
  }
  if (!parts.length && !isHidden(node)) {
    const t = node.textContent ?? ''
    if (t.trim()) parts.push(t.trim())
  }
  return normalise(parts.join('\n'))
}

/** Virtualised feeds keep recycled posts in the DOM but visually suppressed;
 *  classifying them wastes inference and caches a verdict under a stale key.
 *  Our own hiding is excluded: hide-first runs before extraction, so
 *  counting it here would empty every post we were about to judge. */
function isHidden(el: Element): boolean {
  const view = el.ownerDocument.defaultView
  if (!view) return false
  if (el.closest(OURS)) return false
  const s = view.getComputedStyle(el as HTMLElement)
  return s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0'
}

/** The content script marks every post it is holding back or hiding, whatever
 *  the site draws, so no site has to register its own classes here. */
const OURS = '[data-cleanscroll-pending], [data-cleanscroll-hidden], .cleanscroll-gone'

/** Collapse whitespace and cap length: feeds contain long posts and the
 *  models we run truncate anyway, so pay tokenisation cost only for what counts. */
export function normalise(s: string): string {
  return s.replace(/\s+/g, ' ').trim().slice(0, 1000)
}

/** First href on the node matching a pattern, as a stable post identity. */
export function hrefKey(node: Element, re: RegExp): string | null {
  for (const a of node.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') ?? ''
    const m = re.exec(href)
    if (m) return m[0]
  }
  return null
}

/** Elements under `node` matching `selector`, leaving out any that sit inside
 *  a nested post: a quoted tweet, a crossposted card, a reply preview. A
 *  nested post is anything matching `nested` that `node` contains, so the
 *  post's own wrapper may match it without hiding the post's own parts. */
export function ownAll(node: Element, selector: string, nested?: string): Element[] {
  return [...node.querySelectorAll(selector)].filter((el) => {
    if (isHidden(el)) return false
    if (!nested) return true
    const inner = el.closest(nested)
    return !inner || inner === node || !node.contains(inner)
  })
}

/** What the post itself says, without what it quotes: `visibleText` that
 *  skips nested posts and returns '' when nothing matches, rather than the
 *  whole card. A post with no text of its own (a photo, a bare link) is
 *  judged on what `extract` finds instead. */
export function ownText(node: Element, selectors: string[], nested?: string): string {
  // One query, so an element matching two selectors is read once, in page order.
  const parts = ownAll(node, selectors.join(', '), nested).map((el) => el.textContent?.trim() ?? '')
  return normalise(parts.filter(Boolean).join('\n'))
}

/** Every distinct run of text under `node`, in reading order: what a card
 *  shows as separate lines (a domain, a title, a description), without the
 *  site's markup between them. */
export function leafTexts(node: Element): string[] {
  const out: string[] = []
  const walker = node.ownerDocument.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  let line = ''
  let block: Element | null = null
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = n.parentElement
    if (!parent || isHidden(parent)) continue
    // Inline runs (a link inside a sentence) join their line; a new block starts one.
    const owner = blockOf(parent, node)
    if (owner !== block && line.trim()) {
      out.push(normalise(line))
      line = ''
    }
    block = owner
    line += n.textContent ?? ''
  }
  if (line.trim()) out.push(normalise(line))
  return [...new Set(out)]
}

const INLINE = new Set(['A', 'SPAN', 'B', 'I', 'EM', 'STRONG', 'CODE', 'SMALL', 'BDI', 'TIME', 'ABBR', 'MARK', 'S', 'U', 'SUB', 'SUP'])

function blockOf(el: Element, root: Element): Element {
  let cur = el
  while (cur !== root && INLINE.has(cur.tagName) && cur.parentElement) cur = cur.parentElement
  return cur
}

/** The domain a link points at, without `www.`. Null for links within the
 *  page, and for shorteners, whose domain says nothing about the story. */
export function linkDomain(href: string | null | undefined, base?: string): string | null {
  if (!href) return null
  try {
    const url = new URL(href, base ?? 'https://invalid.invalid/')
    if (url.hostname === 'invalid.invalid' || !/^https?:$/.test(url.protocol)) return null
    const host = url.hostname.replace(/^www\./, '').toLowerCase()
    return SHORTENERS.has(host) ? null : host
  } catch {
    return null
  }
}

const SHORTENERS = new Set(['t.co', 'bit.ly', 'buff.ly', 'ow.ly', 'tinyurl.com', 'lnkd.in', 'dlvr.it', 'goo.gl', 'trib.al', 'youtu.be'])
