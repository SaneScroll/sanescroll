import { ownText, leafTexts, linkDomain, normalise, hrefKey } from '../kit/index.js'
// Not re-exported by the kit's index: only an extractor that walks a post
// itself needs them.
import { selfHidden, OURS } from '../kit/text.js'
import type { Site, PostFields } from '../kit/index.js'
import { present } from './presenter.js'

/**
 * X serves two clients. The long-running one marks everything with
 * `data-testid` (`article[data-testid="tweet"]`, `tweetText`, `User-Name`).
 * The rebuilt one (2026, Tailwind and Base UI) has no test ids: a post is an
 * `<article>` inside a `div[role="link"][data-href="/user/status/id"]`, its
 * body is `div[lang]`, a quoted post is a nested `<article>` inside
 * `[data-slot="embedded-tweet-frame"]`, and the action bar carries
 * `data-engagement-action`. Both are read here; whichever the page uses wins.
 *
 * The new client's markup was read from a logged-out public profile. The home
 * timeline needs a login and has not been captured, so ads and reposts are
 * matched by their visible labels, which both clients show.
 */

/** A post inside the post: X's quote frame, or the old client's quote card. */
const NESTED = '[data-slot="embedded-tweet-frame"], div[role="link"]'
const BODY = ['[data-testid="tweetText"]', 'div[lang]']
const IN_BODY = BODY.join(', ')
const STATUS = /\/[^/?#]+\/status\/\d+/

/** Alt text X fills in itself, which says nothing about the picture. */
const STOCK_ALT = /^(?:image|card image|embedded video|video|gif|photo|x|square profile picture|profile picture)$/i

export const twitter: Site = {
  id: 'twitter',
  label: 'X (Twitter)',
  hosts: ['https://x.com/*', 'https://twitter.com/*'],
  posts,
  text: (post) => ownText(post, BODY, NESTED),
  extract,
  key: (post) => {
    const href = post.parentElement?.closest('[role="link"][data-href]')?.getAttribute('data-href')
    return (href && STATUS.exec(href)?.[0]) || hrefKey(post, STATUS)
  },
  /** Old client: the cell is absolutely positioned and its height feeds X's
   *  own ResizeObserver, which recomputes every later cell's translateY, so
   *  the cell's first child is what collapses. New client: the list item. */
  target: (post) =>
    post.closest('[data-testid="cellInnerDiv"]')?.firstElementChild ??
    post.closest('li') ??
    post.parentElement?.closest('[role="link"][data-href]') ??
    post,
  present
}

/** Old client by test id; new client by the reply action, which every post
 *  has and a quoted post does not. */
function posts(root: ParentNode): Element[] {
  const old = root.querySelectorAll('article[data-testid="tweet"]')
  if (old.length) return [...old]
  const out = new Set<Element>()
  for (const action of root.querySelectorAll('[data-engagement-action="reply"]')) {
    const article = action.closest('article')
    if (article) out.add(article)
  }
  return [...out]
}

function extract(post: Element): PostFields {
  const out: PostFields = { kind: 'post' }
  const own = scan(post)
  const handle = handleOf(own)
  if (handle) {
    out.handle = handle
    const author = authorOf(own, handle)
    if (author) out.author = author
  }
  const quoted = quotedText(own)
  if (quoted) out.quotedText = quoted
  Object.assign(out, card(own))
  const alt = own.imgs
    .map((img) => normalise(img.getAttribute('alt') ?? ''))
    // Emoji are images with the emoji as alt; a description has words.
    .filter((a) => /\p{L}{2}/u.test(a) && !a.startsWith('@') && !STOCK_ALT.test(a))
  if (alt.length) out.mediaAlt = [...new Set(alt)]
  const context = socialContext(post)
  if (context && /\b(?:reposted|retweeted)\b/i.test(context.textContent ?? '')) out.isRepost = true
  else if (context?.querySelector('[data-icon*="repost" i], [data-icon*="retweet" i]')) out.isRepost = true
  if (own.ad) out.isPromoted = true
  if (own.replying) out.kind = 'comment'
  return out
}

/** What extract reads off a post, gathered in one walk of its elements. */
interface Own {
  /** `img[alt]`, in page order. */
  imgs: Element[]
  /** Spans outside the body, in page order, and whether each sits in the
   *  `User-Name` header. */
  spans: { el: Element; header: boolean }[]
  header: boolean
  anchors: Element[]
  /** Card links: inside `card.wrapper`, or to `t.co`; never in the body. */
  cards: Element[]
  /** Quoted posts, the outermost ones only. */
  frames: Element[]
  ad: boolean
  replying: boolean
}

/** Anything the walk does more than descend through. Most of a tweet is
 *  React Native Web's wrapper divs, which match none of it, so one native
 *  `matches` per element settles them. */
const NOTABLE = `${NESTED}, ${IN_BODY}, [data-testid="User-Name"], [data-testid="card.wrapper"], img[alt], span, a[href], div`

/**
 * The post's own elements, once: not those of a post it quotes (NESTED),
 * and not those the page has hidden. This used to be eight `querySelectorAll`
 * scans with a `getComputedStyle` per element found, `div, span` among them:
 * every wrapper in the tweet, three times over. Text is read only where a
 * test needs it, and "Replying to" only when the post says it at all.
 */
function scan(post: Element): Own {
  const own: Own = { imgs: [], spans: [], header: false, anchors: [], cards: [], frames: [], ad: false, replying: false }
  const replies = (post.textContent ?? '').includes('Replying to')
  const walk = (el: Element, body: boolean, header: boolean, wrapper: boolean, ours: boolean): void => {
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
      let inBody = body, inHeader = header, inWrapper = wrapper, inOurs = ours
      if (c.matches(NOTABLE)) {
        if (c.matches(NESTED)) {
          if (ours || !selfHidden(c)) own.frames.push(c)
          continue
        }
        if (!ours) {
          if (c.matches(OURS)) inOurs = true
          else if (selfHidden(c)) continue
        }
        if (!inBody && c.matches(IN_BODY)) inBody = true
        const tag = c.tagName
        if (tag === 'IMG') {
          if (c.hasAttribute('alt')) own.imgs.push(c)
        } else if (tag === 'A') {
          if (c.hasAttribute('href')) {
            own.anchors.push(c)
            if (!inBody && (wrapper || (c.getAttribute('href') ?? '').startsWith('https://t.co/'))) own.cards.push(c)
          }
        } else if (c.getAttribute('data-testid') === 'User-Name') {
          own.header = inHeader = true
        } else if (c.getAttribute('data-testid') === 'card.wrapper') {
          inWrapper = true
        }
        if (!inBody && (tag === 'SPAN' || tag === 'DIV')) {
          if (tag === 'SPAN') {
            own.spans.push({ el: c, header: inHeader })
            if (!own.ad && !c.childElementCount) {
              const t = c.textContent?.trim()
              if (t === 'Ad' || t === 'Promoted') own.ad = true
            }
          }
          if (replies && !own.replying && c.childElementCount < 3 && /^Replying to\b/.test(c.textContent?.trim() ?? '')) own.replying = true
        }
      } else if (!ours) {
        if (c.matches(OURS)) inOurs = true
        else if (selfHidden(c)) continue
      }
      if (c.firstElementChild) walk(c, inBody, inHeader, inWrapper, inOurs)
    }
  }
  // Inside our own hiding nothing counts as hidden; see isHidden in the kit.
  const ours = !!post.closest(OURS)
  if (ours || !selfHidden(post)) walk(post, !!post.closest(IN_BODY), false, false, ours)
  return own
}

/** The avatar's alt is the handle in the new client; the old one puts it in
 *  `User-Name`. Either way it is the first `@name` above the body. */
function handleOf(own: Own): string | null {
  for (const img of own.imgs) {
    const m = /^@(\w{1,15})$/.exec(img.getAttribute('alt') ?? '')
    if (m) return m[1]!
  }
  for (const { el, header } of own.spans) {
    if (own.header && !header) continue
    const m = /^@(\w{1,15})$/.exec(el.textContent?.trim() ?? '')
    if (m) return m[1]!
  }
  return null
}

/** The display name: the text of the first link to the author's profile that
 *  is not the avatar or the handle itself. */
function authorOf(own: Own, handle: string): string | null {
  const want = `/${handle.toLowerCase()}`
  for (const a of own.anchors) {
    if (a.getAttribute('href')?.toLowerCase() !== want) continue
    const t = normalise(a.textContent ?? '')
    if (t && !t.startsWith('@')) return t
  }
  return null
}

function quotedText(own: Own): string {
  const parts: string[] = []
  for (const frame of own.frames) {
    const t = ownText(frame, BODY)
    if (t) parts.push(t)
  }
  return normalise([...new Set(parts)].join('\n'))
}

/** A link card: the new client draws one or two `t.co` links around an
 *  image, with the title over it and "From example.com" under it, or the
 *  domain, title and description in a column beside it. The old client wraps
 *  the same lines in `card.wrapper`. */
function card(own: Own): PostFields {
  const links = own.cards
  if (!links.length) return {}
  const lines = [...new Set(links.flatMap(leafTexts))]
  const out: PostFields = {}
  for (const [i, line] of lines.entries()) {
    const from = /^From ([\w.-]+\.[a-z]{2,})$/i.exec(line)
    // A bare domain leads the column; anywhere else "Node.js" is a title.
    const bare = i === 0 && lines.length > 1 ? /^(?:www\.)?([\w-]+(?:\.[\w-]+)*\.[a-z]{2,})$/i.exec(line) : null
    const domain = from?.[1] ?? bare?.[1]
    if (domain) out.linkDomain ??= domain.toLowerCase().replace(/^www\./, '')
    else out.linkTitle ??= line
  }
  // A card that shows no domain still links somewhere outside X.
  if (!out.linkDomain) {
    for (const a of links) {
      const d = linkDomain(a.getAttribute('href'))
      if (d) { out.linkDomain = d; break }
    }
  }
  return out
}

/** The line above the author ("Pinned", "Someone reposted"). The old client
 *  marks it; in the new one it is the article's first row, before the avatar. */
function socialContext(post: Element): Element | null {
  const old = post.querySelector('[data-testid="socialContext"]')
  if (old) return old
  const first = post.firstElementChild
  return first && !first.querySelector('[data-post-avatar], img[alt^="@"]') ? first : null
}
