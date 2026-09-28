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

const OURS =
  '[data-sift-pending], .sift-collapsed, .sift-veiled, .sift-gone, .sift-bsky-hid, .sift-bsky-blur, .sift-masto-hid, .sift-masto-blur, .sift-x-hid, .sift-x-blur, .sift-rd-hid, .sift-rd-blur, .sift-yt-hid, .sift-yt-blur'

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
