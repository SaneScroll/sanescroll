import { ownAll, ownText, linkDomain, normalise } from '../kit/index.js'
import type { Site, PostFields } from '../kit/index.js'
import { present } from './presenter.js'

/**
 * Mastodon, on mastodon.social and on any other instance the reader turns
 * CleanScroll on for. Every instance serves the same web client, and two markups of
 * it are live at once:
 *
 *   5.0 (December 2026)   CSS-module classes, `_comp_status__root` and the
 *                         like, on an article inside the feed's article
 *   4.x                   `.status` inside `.status__wrapper`, the markup
 *                         most instances still run, and most forks
 *
 * In both, the feed's own `article[data-id]` is the post: it outlives the
 * client's re-renders, and the 5.0 article inside it carries the same id. A
 * pinned post's id is prefixed `f-`. Off screen, either client swaps the post
 * for a placeholder holding its raw HTML as text, which `text` reads as empty
 * so it is judged once it is back.
 *
 * Markup read from mastodon.social (5.0) and hachyderm.io (4.x) in December
 * 2026.
 */
const POST = 'article[data-id]'
/** What a post quotes, and its link card, which are not the post's words. */
const NESTED = '._comp_card__root, ._comp_status__isQuote, .status__quote'
const BODY = ['._comp_status_content__text', '.status__content__text']
/** The author's name link: 5.0's header, 4.x's info row. A boost's prepend
 *  links the booster with the same 4.x class, outside `.status__info`. */
const AUTHOR = '._comp_status_header__nameLink, .status__info a.status__display-name'
/** A content warning: 5.0's callout, 4.x's banner. A filter's banner,
 *  the client's or CleanScroll's, is not one. */
const CW = '._comp_status__spoiler ._comp_callout_redesign__textWrapper, .content-warning:not(.content-warning--filter) p, .spoiler-text'
const BOOST = '._comp_status_prepend__reblogIcon, .status__prepend .icon-retweet'
/** 5.0 heads a quoted reply with a "Continued thread" line; its words are in
 *  the `[lang]` block after it. */
const QUOTE = ['._comp_status_quote__body > [lang]', '._comp_status_quote__body', '.status__quote .status__content__text']

export const mastodon: Site = {
  id: 'mastodon',
  label: 'Mastodon',
  hosts: ['https://mastodon.social/*'],
  /** The web client mounts on `#mastodon` and boots from `initial-state`, on
   *  every instance and on the forks that keep its client (glitch-soc,
   *  Hometown). */
  detect: (doc) => !!doc.querySelector('#mastodon[data-props]') && !!doc.querySelector('script#initial-state'),
  posts: (root) => [...root.querySelectorAll(POST)].filter((el) => !el.parentElement?.closest(POST)),
  text: (post) => ownText(post, BODY, NESTED),
  extract,
  key: (post) => post.getAttribute('data-id')?.replace(/^f-/, '') || null,
  present,
  /** One more link in the navigation panel, after the timelines and before
   *  the legal links, drawn as the client draws its own. */
  dock: (doc) => {
    const parent = doc.querySelector('.navigation-panel__menu')
    if (!parent) return null
    const before = parent.querySelector(':scope > .navigation-panel__legal, :scope > .navigation-panel__sign-in-banner')
    return { parent, before, className: 'column-link column-link--transparent', icon: 'icon column-link__icon' }
  }
}

function extract(post: Element): PostFields {
  const out: PostFields = { kind: 'post' }
  const own = (sel: string) => ownAll(post, sel, NESTED)
  const author = own(AUTHOR)[0]
  if (author) {
    const handle = handleOf(author)
    if (handle) out.handle = handle
    const name = normalise(author.querySelector('.display-name__html')?.textContent ?? '')
    if (name) out.author = name
  }
  const cw = normalise(own(CW)[0]?.textContent ?? '')
  if (cw) out.title = cw
  if (own(BOOST).length) out.isRepost = true
  // The quote is everything NESTED leaves out, so it is looked up whole.
  const quote = normalise(QUOTE.map((sel) => post.querySelector(sel)).find(Boolean)?.textContent ?? '')
  if (quote) out.quotedText = quote
  const card = own('a.status-card')[0]
  if (card) {
    const title = normalise(card.querySelector('.status-card__title')?.textContent ?? '')
    if (title) out.linkTitle = title
    const domain = linkDomain(card.getAttribute('href'))
    if (domain) out.linkDomain = domain
  }
  const alt = own('.media-gallery__item img[alt], video[aria-label]')
    .map((el) => normalise(el.getAttribute('alt') || el.getAttribute('aria-label') || ''))
    .filter(Boolean)
  if (alt.length) out.mediaAlt = [...new Set(alt)]
  return out
}

/** "alice@one.example" for everyone, including this instance's own people,
 *  whom the page names without a domain: a rule for `@alice@one.example`
 *  then holds on every instance, and `@alice` still matches her anywhere. */
function handleOf(link: Element): string | null {
  const raw = link.getAttribute('title') || link.getAttribute('href')?.replace(/^.*\/@/, '@') || ''
  const m = /^@?([\w.-]+)(?:@([\w.-]+))?$/.exec(raw.trim())
  if (!m) return null
  const host = m[2] ?? link.ownerDocument.location?.hostname
  return host ? `${m[1]}@${host}` : m[1]!
}
