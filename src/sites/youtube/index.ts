import { ownAll, ownText, normalise } from '../kit/index.js'
import type { Site, PostFields } from '../kit/index.js'
import { present } from './presenter.js'

/**
 * Video cards and comments. YouTube draws a card differently on every page,
 * and has been moving them all to one "lockup" element:
 *
 *   ytd-rich-item-renderer          home and channel grids; holds a lockup,
 *                                   a Short or an ad
 *   ytd-video-renderer              search results
 *   yt-lockup-view-model            the watch page's sidebar, and the inside
 *                                   of a grid item
 *   ytm-shorts-lockup-view-model    Shorts shelves (inside a grid item on
 *                                   home, on its own in search)
 *   ytd-compact-video-renderer, ytd-grid-video-renderer,
 *   ytd-reel-item-renderer          the layouts the lockup replaced, still
 *                                   served to some accounts
 *   ytd-ad-slot-renderer            an ad in the sidebar or search results
 *
 * A card inside another card (a lockup in a grid item) is the same video, so
 * only the outermost one is a post. Markup read from logged-out search, a
 * channel's videos tab and a watch page in December 2026.
 */
const CARD = [
  'ytd-rich-item-renderer', 'ytd-video-renderer', 'yt-lockup-view-model', 'ytd-compact-video-renderer',
  'ytd-grid-video-renderer', 'ytd-reel-item-renderer', 'ytm-shorts-lockup-view-model-v2',
  'ytm-shorts-lockup-view-model', 'ytd-ad-slot-renderer'
].join(', ')
const COMMENT = 'ytd-comment-thread-renderer'
const SHORT = 'ytm-shorts-lockup-view-model, ytd-reel-item-renderer, a[href^="/shorts/"]'
const AD = 'ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-promoted-sparkles-web-renderer, ytd-promoted-video-renderer, ytd-display-ad-renderer, feed-ad-metadata-view-model'
/** An ad's headline and description, whose class names carry a layout
 *  variant ("…TextsStyleCompactHeadline"); the advertiser sits on its own line. */
const AD_HEAD = '[class*="AdMetadataViewModelHostTextsStyle"][class*="Headline"]'
const AD_BODY = '[class*="AdMetadataViewModelHostTextsStyle"][class*="Description"]'
const ADVERTISER = 'ad-details-line-view-model'
/** The replies under a comment, which are not the comment. */
const REPLIES = 'ytd-comment-replies-renderer'

export const youtube: Site = {
  id: 'youtube',
  label: 'YouTube',
  hosts: ['https://www.youtube.com/*'],
  posts: (root) =>
    [...root.querySelectorAll(`${CARD}, ${COMMENT}`)].filter((el) => !el.parentElement?.closest(CARD)),
  /** A comment's words; a search result's description snippet; an ad's
   *  description. A card elsewhere is a title, which `extract` reads. */
  text: (post) =>
    isComment(post)
      ? ownText(post, ['#content-text'], REPLIES)
      : ownText(post, ['.metadata-snippet-text', '#description-text', AD_BODY]),
  extract: (post) => (isComment(post) ? comment(post) : video(post)),
  key: (post) => {
    if (isComment(post)) {
      const href = post.querySelector('a[href*="lc="]')?.getAttribute('href') ?? ''
      return /lc=([^&]+)/.exec(href)?.[1] ?? null
    }
    return videoKey(post)
  },
  present
}

function isComment(post: Element): boolean {
  return post.tagName === 'YTD-COMMENT-THREAD-RENDERER'
}

function isAd(card: Element): boolean {
  return card.matches(AD) || !!card.querySelector(AD)
}

/** The same video in two places (the grid and the sidebar) is one post. */
function videoKey(card: Element): string | null {
  for (const a of card.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') ?? ''
    const id = /[?&]v=([\w-]{6,})/.exec(href)?.[1] ?? /^\/shorts\/([\w-]{6,})/.exec(href)?.[1]
    if (id) return `v:${id}`
    const list = /\/playlist\?(?:.*&)?list=([\w-]+)/.exec(href)?.[1]
    if (list) return `list:${list}`
  }
  // An ad that links straight to its advertiser.
  const title = titleOf(card)
  return title && isAd(card) ? `ad:${title.slice(0, 80)}` : null
}

function video(card: Element): PostFields {
  const out: PostFields = { kind: card.matches(SHORT) || card.querySelector(SHORT) ? 'short' : 'video' }
  const title = titleOf(card)
  if (title) out.title = title
  Object.assign(out, channel(card))
  if (isAd(card)) out.isPromoted = true
  return out
}

/** A lockup's heading carries the clean title in `title`; its link's
 *  aria-label adds the duration. Search results put it on `#video-title`. */
function titleOf(card: Element): string {
  const el = card.querySelector(`h3[title], #video-title, .ytLockupMetadataViewModelTitle, h3 a[title], h3, ${AD_HEAD}`)
  return normalise(el?.getAttribute('title') || el?.textContent || '')
}

/** The channel: a link to its page where the card has one, or the avatar's
 *  "Go to channel …" label; for an ad, the advertiser. A channel's own grid
 *  names no channel. */
function channel(card: Element): PostFields {
  const out: PostFields = {}
  for (const a of card.querySelectorAll('a[href^="/@"], a[href^="/channel/"]')) {
    const name = normalise(a.textContent ?? '')
    if (!name) continue
    out.author = name.replace(/^@/, '')
    const handle = /^\/@([\w.-]+)/.exec(a.getAttribute('href') ?? '')?.[1]
    if (handle) out.handle = handle
    return out
  }
  const label = card.querySelector('[aria-label^="Go to channel "]')?.getAttribute('aria-label')
  const name = label ? label.slice('Go to channel '.length) : card.querySelector(ADVERTISER)?.textContent
  if (name && normalise(name)) out.author = normalise(name)
  return out
}

function comment(thread: Element): PostFields {
  const out: PostFields = { kind: 'comment' }
  const author = ownAll(thread, '#author-text', REPLIES)[0]
  const handle = /^\/@([\w.-]+)/.exec(author?.getAttribute('href') ?? '')?.[1] ??
    /^@([\w.-]+)$/.exec(normalise(author?.textContent ?? ''))?.[1]
  if (handle) out.handle = handle
  return out
}
