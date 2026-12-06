import { leafTexts, linkDomain, normalise } from '../kit/index.js'
import type { Site, PostFields } from '../kit/index.js'

/**
 * Any other site, once the reader turns CleanScroll on for it: a forum, a news
 * front page, a blog's index, a link aggregator. Nothing here knows the page.
 * It finds the page's feed, the run of items built alike, and reads each as a
 * post; with no presenter, a hidden one gets the kit's strip in the page's own
 * colours, font and radius.
 *
 * The feed is the first of these the page has:
 *
 *   articles   two or more `<article>` or `[role=article]`, outermost only:
 *              the markup most feeds, blogs and forums already use
 *   cards      three or more siblings with the same tag and leading classes,
 *              each with a link and some words, outside the page's
 *              navigation; the largest such run wins
 *
 * A page with one article is a page about one thing, and is left alone.
 */
const ARTICLE = 'article, [role="article"]'
/** Where a run of links is the site's furniture, not its content. */
const CHROME = 'nav, header, footer, aside, menu, select, [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"], [role="menu"], [role="listbox"]'
const HEADING = 'h1, h2, h3, h4, h5, h6, [role="heading"], [itemprop="headline"]'
const AUTHOR = '[rel~="author"], [itemprop~="author"], .author, .byline'
/** Characters below which a card is a label or a button: "Home", "Next page". */
const MIN_CHARS = 24
const MIN_CARDS = 3

export const generic: Site = {
  id: 'generic',
  label: 'Other sites',
  hosts: [],
  // The last site asked: any page the reader turned CleanScroll on for is worth a look.
  detect: () => true,
  posts,
  // The heading and the byline are read as fields, not as what the card says.
  text: (post) => {
    const fields = new Set([titleOf(post), bylineOf(post)])
    return normalise(leafTexts(post).filter((line) => !fields.has(line)).join('\n'))
  },
  extract,
  key: (post) => {
    const href = mainLink(post)?.getAttribute('href')
    if (href) return `g:${href}`
    const text = normalise(post.textContent ?? '')
    return text ? `g#${hash(text)}` : null
  }
}

function posts(root: ParentNode): Element[] {
  const articles = outermost([...root.querySelectorAll(ARTICLE)].filter((el) => !el.closest(CHROME)))
  if (articles.length >= 2) return articles
  const sel = cards(root)
  return sel ? outermost([...root.querySelectorAll(sel)].filter(isCard)) : []
}

/** What the page's card run looks like, as a selector, so a feed that grows
 *  on scroll or loads its next page beside the first is read by the same
 *  query. Finding it walks the whole page, and the content script asks on
 *  every mutation, so the answer is kept for the page's address and looked
 *  for again only once it stops matching, and then at most once a second. */
let found: { sel: string | null; at: number; url: string } | null = null

function cards(root: ParentNode): string | null {
  const doc = root instanceof Document ? root : (root as Node).ownerDocument!
  const url = doc.location?.href ?? ''
  if (found?.url === url && found.sel && root.querySelectorAll(found.sel).length >= MIN_CARDS) return found.sel
  if (found?.url === url && performance.now() - found.at < 1000) return found.sel
  found = { sel: detect(root), at: performance.now(), url }
  return found.sel
}

function detect(root: ParentNode): string | null {
  let best: { sel: string; score: number } | null = null
  for (const parent of root.querySelectorAll('*')) {
    if (parent.childElementCount < MIN_CARDS || parent.closest(CHROME)) continue
    const runs = new Map<string, Element[]>()
    for (const child of parent.children) {
      const sig = signature(child)
      if (sig) runs.set(sig, [...(runs.get(sig) ?? []), child])
    }
    for (const [sig, run] of runs) {
      if (run.length < MIN_CARDS) continue
      const good = run.filter(isCard)
      if (good.length < MIN_CARDS) continue
      // More cards beats longer ones: a page of three long sections holds the
      // feed, it is not the feed.
      const length = good.reduce((n, el) => n + Math.min(chars(el), 300), 0) / good.length
      const score = good.length * length
      if (!best || score > best.score) best = { sel: `${signature(parent) ?? parent.tagName.toLowerCase()} > ${sig}`, score }
    }
  }
  return best?.sel ?? null
}

/** Tag and leading classes. Sites append state ("is-read", "active") after
 *  the classes that say what an element is, so two are enough to tell cards
 *  apart from the furniture between them without splitting the run. */
function signature(el: Element): string | null {
  const tag = el.tagName.toLowerCase()
  if (['script', 'style', 'template', 'link', 'meta', 'br', 'hr'].includes(tag)) return null
  const classes = [...el.classList].filter((c) => !c.startsWith('cleanscroll-')).slice(0, 2)
  return tag + classes.map((c) => `.${CSS.escape(c)}`).join('')
}

function isCard(el: Element): boolean {
  return !el.closest(CHROME) && !!el.querySelector('a[href]') && chars(el) >= MIN_CHARS
}

function chars(el: Element): number {
  return normalise(el.textContent ?? '').length
}

function outermost(els: Element[]): Element[] {
  const set = new Set(els)
  return els.filter((el) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) return false
    return true
  })
}

function titleOf(post: Element): string {
  return normalise(post.querySelector(HEADING)?.textContent ?? '')
}

function bylineOf(post: Element): string {
  return normalise(post.querySelector(AUTHOR)?.textContent ?? '')
}

/** The link the card is about: its heading's, or the first with words. */
function mainLink(post: Element): Element | null {
  const heading = post.querySelector(HEADING)
  const inHeading = heading?.querySelector('a[href]') ?? heading?.closest('a[href]')
  if (inHeading && post.contains(inHeading)) return inHeading
  return [...post.querySelectorAll('a[href]')].find((a) => normalise(a.textContent ?? '').length >= 12) ?? post.querySelector('a[href]')
}

function extract(post: Element): PostFields {
  const out: PostFields = { kind: 'post' }
  const title = titleOf(post)
  if (title) out.title = title
  const author = bylineOf(post).replace(/^by\s+/i, '')
  if (author) out.author = author
  // A link to another site says what the card is about; one within the page does not.
  const loc = post.ownerDocument.location
  const domain = linkDomain(mainLink(post)?.getAttribute('href'), loc?.href || undefined)
  if (domain && domain !== loc?.hostname.replace(/^www\./, '')) out.linkDomain = domain
  return out
}

/** FNV-1a: a key for a card with no link, stable across repaints. */
function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}
