import { ownAll, ownText, leafTexts, linkDomain, normalise, hrefKey } from '../kit/index.js'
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
  const handle = handleOf(post)
  if (handle) {
    out.handle = handle
    const author = authorOf(post, handle)
    if (author) out.author = author
  }
  const quoted = quotedText(post)
  if (quoted) out.quotedText = quoted
  Object.assign(out, card(post))
  const alt = ownAll(post, 'img[alt]', NESTED)
    .map((img) => normalise(img.getAttribute('alt') ?? ''))
    // Emoji are images with the emoji as alt; a description has words.
    .filter((a) => /\p{L}{2}/u.test(a) && !a.startsWith('@') && !STOCK_ALT.test(a))
  if (alt.length) out.mediaAlt = [...new Set(alt)]
  const context = socialContext(post)
  if (context && /\b(?:reposted|retweeted)\b/i.test(context.textContent ?? '')) out.isRepost = true
  else if (context?.querySelector('[data-icon*="repost" i], [data-icon*="retweet" i]')) out.isRepost = true
  if (isAd(post)) out.isPromoted = true
  if (ownAll(post, 'div, span', NESTED).some((el) => el.childElementCount < 3 && !el.closest(IN_BODY) && /^Replying to\b/.test(el.textContent?.trim() ?? ''))) {
    out.kind = 'comment'
  }
  return out
}

/** The avatar's alt is the handle in the new client; the old one puts it in
 *  `User-Name`. Either way it is the first `@name` above the body. */
function handleOf(post: Element): string | null {
  for (const img of ownAll(post, 'img[alt^="@"]', NESTED)) {
    const m = /^@(\w{1,15})$/.exec(img.getAttribute('alt') ?? '')
    if (m) return m[1]!
  }
  const header = ownAll(post, '[data-testid="User-Name"]', NESTED)[0]
  const scope = header ?? post
  for (const el of ownAll(scope, 'span', NESTED)) {
    if (el.closest(IN_BODY)) continue
    const m = /^@(\w{1,15})$/.exec(el.textContent?.trim() ?? '')
    if (m) return m[1]!
  }
  return null
}

/** The display name: the text of the first link to the author's profile that
 *  is not the avatar or the handle itself. */
function authorOf(post: Element, handle: string): string | null {
  const want = `/${handle.toLowerCase()}`
  for (const a of ownAll(post, 'a[href]', NESTED)) {
    if (a.getAttribute('href')?.toLowerCase() !== want) continue
    const t = normalise(a.textContent ?? '')
    if (t && !t.startsWith('@')) return t
  }
  return null
}

function quotedText(post: Element): string {
  const parts: string[] = []
  for (const frame of post.querySelectorAll(NESTED)) {
    if (frame === post || !post.contains(frame) || frame.parentElement?.closest(NESTED) !== post.parentElement?.closest(NESTED)) continue
    const t = ownText(frame, BODY)
    if (t) parts.push(t)
  }
  return normalise([...new Set(parts)].join('\n'))
}

/** A link card: the new client draws one or two `t.co` links around an
 *  image, with the title over it and "From example.com" under it, or the
 *  domain, title and description in a column beside it. The old client wraps
 *  the same lines in `card.wrapper`. */
function card(post: Element): PostFields {
  const links = ownAll(post, '[data-testid="card.wrapper"] a[href], a[href^="https://t.co/"]', NESTED)
    .filter((a) => !a.closest(IN_BODY))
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

/** X labels a promoted post "Ad" (once "Promoted") in its header row. */
function isAd(post: Element): boolean {
  return ownAll(post, 'span', NESTED).some((el) => {
    if (el.childElementCount || el.closest(IN_BODY)) return false
    const t = el.textContent?.trim()
    return t === 'Ad' || t === 'Promoted'
  })
}
