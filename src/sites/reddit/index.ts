import { ownText, normalise } from '../kit/index.js'
import type { Site, PostFields } from '../kit/index.js'
import { present, start } from './presenter.js'

/** Reddit's web client renders posts as the `shreddit-post` custom element,
 *  which carries the fullname in `id` and the rest of the post (title,
 *  subreddit, author, link domain) as attributes; an ad is a sibling element,
 *  `shreddit-ad-post`, with the same attributes. Two older layouts are still
 *  served: the 2020 redesign's testid cards, and old.reddit.com's `.thing`
 *  rows, which a large share of long-time readers still use. */
const POSTS = ['shreddit-post, shreddit-ad-post', '[data-testid="post-container"]', '.thing[data-fullname]']

/** The self text. A link post has none, and is read by its title alone. */
const BODY = ['[slot="text-body"]', '[data-post-click-location="text-body"]', ':scope > .entry .usertext-body']

export const reddit: Site = {
  id: 'reddit',
  label: 'Reddit',
  hosts: ['https://www.reddit.com/*', 'https://old.reddit.com/*'],
  posts: (root) => {
    for (const sel of POSTS) {
      const found = [...root.querySelectorAll(sel)]
      if (found.length) return found
    }
    return []
  },
  text: (post) => ownText(post, BODY),
  extract,
  key: (post) => post.getAttribute('id') ?? post.getAttribute('data-fullname'),
  /** `shreddit-post` carries margins that collapse out through the margin-less
   *  article, so hiding it alone leaves the gap behind. The article also holds
   *  the recommendation siblings that belong to this post. An ad has no
   *  article around it. */
  target: (post) => (post.classList.contains('thing') ? post : (post.closest('article') ?? post)),
  present,
  start
}

function extract(post: Element): PostFields {
  if (post.classList.contains('thing')) return oldReddit(post)
  const attr = (name: string) => normalise(post.getAttribute(name) ?? '') || undefined
  const out: PostFields = { kind: 'post' }
  const title = attr('post-title') ?? (normalise(post.querySelector('h3')?.textContent ?? '') || undefined)
  if (title) out.title = title
  const sub = attr('subreddit-name') ?? attr('subreddit-prefixed-name') ??
    normalise(post.querySelector('a[data-click-id="subreddit"]')?.textContent ?? '')
  const community = subreddit(sub)
  if (community) out.community = community
  const flair = post.querySelector('shreddit-post-flair')
  if (flair) {
    const label = normalise(flair.textContent ?? '')
    if (label) out.flair = label
  }
  const handle = user(attr('author'))
  if (handle) out.handle = handle
  const domain = outside(attr('domain'))
  if (domain) out.linkDomain = domain
  if (post.tagName === 'SHREDDIT-AD-POST' || post.hasAttribute('promoted')) out.isPromoted = true
  return out
}

/** old.reddit.com puts the same facts in data attributes on the row. */
function oldReddit(thing: Element): PostFields {
  const data = (name: string) => normalise(thing.getAttribute(`data-${name}`) ?? '') || undefined
  const comment = thing.classList.contains('comment') || data('type') === 'comment'
  const out: PostFields = { kind: comment ? 'comment' : 'post' }
  if (!comment) {
    // A link row has no rows inside it, so the first title is its own.
    const title = normalise(thing.querySelector('a.title')?.textContent ?? '')
    if (title) out.title = title
    const flair = thing.querySelector('.linkflairlabel')
    const label = normalise(flair?.getAttribute('title') || flair?.textContent || '')
    if (label) out.flair = label
  }
  const community = subreddit(data('subreddit'))
  if (community) out.community = community
  const handle = user(data('author'))
  if (handle) out.handle = handle
  const domain = outside(data('domain'))
  if (domain) out.linkDomain = domain
  if (data('promoted') === 'true' || thing.classList.contains('promoted')) out.isPromoted = true
  return out
}

/** "technology" from "technology" or "r/technology"; nothing for a user's
 *  profile ("u_apple"), where ads are posted. */
function subreddit(name: string | undefined): string | undefined {
  const n = name?.replace(/^\/?r\//i, '')
  return n && !/^u_|^\/?u\//i.test(n) ? n : undefined
}

function user(name: string | undefined): string | undefined {
  return name && name !== '[deleted]' ? name.replace(/^\/?u\//i, '') : undefined
}

/** Where a link post points, unless it points back at Reddit: self posts
 *  ("self.technology") and Reddit's own image and video hosts. */
function outside(domain: string | undefined): string | undefined {
  const d = domain?.toLowerCase().replace(/^www\./, '')
  if (!d || d.startsWith('self.') || /(?:^|\.)(?:reddit\.com|redd\.it|redditmedia\.com)$/.test(d)) return undefined
  return d
}
